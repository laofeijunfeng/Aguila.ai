import { HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { ApiException } from "../common/api.exception.js";
import { DbService } from "../db/db.service.js";
import type { Pk } from "../db/public-id.js";
import { EnvService } from "../config/env.service.js";
import { MAILER, type Mailer } from "../mailer/mailer.js";
import { AuthRepository } from "./auth.repository.js";
import { SessionService } from "./session.service.js";
import type { SendCodeResult, SessionInfo, VerifyFailure } from "./auth.types.js";
import {
  CODE_TTL_SECONDS,
  EMAIL_HOURLY_LIMIT,
  IP_HOURLY_LIMIT,
  MAX_ATTEMPTS,
  RATE_WINDOW_MS,
  RESEND_COOLDOWN_SECONDS,
  codeMatches,
  generateCode,
  hashCode,
} from "./otp.js";

export const VERIFICATION_EMAIL_SUBJECT = "Aguila 登录验证码";

/** 邮件正文只在发送时拼一次；任何日志都不得输出它。 */
function verificationEmailText(code: string): string {
  return `你的验证码是 ${code}，10 分钟内有效。如非本人操作，请忽略此邮件。`;
}

/** Q15=A 个人组织默认名：<邮箱 @ 前的部分> 的组织（AGI-2 提供改名）。 */
export function personalOrganizationName(email: string): string {
  return `${email.slice(0, email.indexOf("@"))} 的组织`;
}

const FAILURE_MESSAGE: Record<VerifyFailure, string> = {
  OTP_INCORRECT: "验证码不正确",
  OTP_LOCKED: "验证码已失效，请重新获取",
  OTP_EXPIRED: "验证码已过期，请重新获取",
};

type VerifyOutcome =
  | { ok: true; token: string; info: SessionInfo }
  | { ok: false; code: VerifyFailure; attemptsRemaining: number | null };

/** 发码 / 验证的编排：规则判断在这里，数据访问在 AuthRepository，会话在 SessionService。 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly db: DbService,
    private readonly repository: AuthRepository,
    private readonly sessions: SessionService,
    @Inject(MAILER) private readonly mailer: Mailer,
    private readonly env: EnvService,
  ) {}

  /**
   * 发码。整段在一个事务里并持有该邮箱的 advisory lock：
   * 冷却判断 → 限流 → 发信 → 写哈希。发信失败直接抛 503 并回滚，所以失败不会触发 60 秒冷却，可以立刻重试。
   * 未注册与已注册邮箱走完全相同的路径，响应字节级一致。
   */
  async sendCode(email: string, ip: string): Promise<SendCodeResult> {
    const now = Date.now();
    const retryAfterSeconds = await this.db.db.transaction(async (tx) => {
      await this.repository.lockEmail(tx, email);

      const current = await this.repository.getVerificationCode(tx, email);
      if (current) {
        const elapsedMs = now - current.createdAt.getTime();
        const cooldownMs = RESEND_COOLDOWN_SECONDS * 1000;
        if (elapsedMs < cooldownMs) {
          return Math.ceil((cooldownMs - elapsedMs) / 1000);
        }
      }

      const since = new Date(now - RATE_WINDOW_MS);
      const byEmail = await this.repository.sendStatsByEmail(tx, email, since);
      const byIp = await this.repository.sendStatsByIp(tx, ip, since);
      const capped =
        byEmail.count >= EMAIL_HOURLY_LIMIT
          ? byEmail
          : byIp.count >= IP_HOURLY_LIMIT
            ? byIp
            : undefined;
      if (capped?.oldest) {
        return Math.max(1, Math.ceil((capped.oldest.getTime() + RATE_WINDOW_MS - now) / 1000));
      }

      const code = generateCode();
      try {
        await this.mailer.send({
          to: email,
          subject: VERIFICATION_EMAIL_SUBJECT,
          text: verificationEmailText(code),
        });
      } catch (error) {
        this.logger.error(
          `验证码邮件发送失败：${error instanceof Error ? error.message : String(error)}`,
        );
        throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "EMAIL_SEND_FAILED",
          "验证码发送失败，请稍后重试",
        );
      }

      await this.repository.upsertVerificationCode(tx, {
        email,
        codeHash: hashCode(this.env.authSecret, email, code),
        expiresAt: new Date(now + CODE_TTL_SECONDS * 1000),
      });
      await this.repository.insertSendEvent(tx, { email, ip });

      // 懒清理：计数窗口与有效期都远小于 24 小时，不需要定时任务
      const dayAgo = new Date(now - 24 * 60 * 60 * 1000);
      await this.repository.deleteSendEventsBefore(tx, dayAgo);
      await this.repository.deleteExpiredCodes(tx, dayAgo);
      return null;
    });

    if (retryAfterSeconds !== null) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", "请稍后再试", {
        retryAfterSeconds,
      });
    }
    return { expiresInSeconds: CODE_TTL_SECONDS, resendAfterSeconds: RESEND_COOLDOWN_SECONDS };
  }

  /**
   * 验证。连错计数必须落库，所以不能在事务里抛错（会回滚）；事务只返回结果，错误在事务外抛。
   * 通过后：验证码一次性作废、未注册则建账号、无组织则建个人组织 + 默认空间、签发会话。
   */
  async verify(email: string, code: string): Promise<{ token: string; info: SessionInfo }> {
    const outcome = await this.db.db.transaction(async (tx): Promise<VerifyOutcome> => {
      await this.repository.lockEmail(tx, email);
      const row = await this.repository.getVerificationCode(tx, email);
      if (!row) {
        return { ok: false, code: "OTP_EXPIRED", attemptsRemaining: null };
      }
      if (row.attempts >= MAX_ATTEMPTS) {
        return { ok: false, code: "OTP_LOCKED", attemptsRemaining: null };
      }
      if (row.expiresAt.getTime() <= Date.now()) {
        return { ok: false, code: "OTP_EXPIRED", attemptsRemaining: null };
      }
      if (!codeMatches(this.env.authSecret, email, code, row.codeHash)) {
        const attempts = await this.repository.incrementAttempts(tx, email);
        return {
          ok: false,
          code: attempts >= MAX_ATTEMPTS ? "OTP_LOCKED" : "OTP_INCORRECT",
          attemptsRemaining: MAX_ATTEMPTS - attempts,
        };
      }

      await this.repository.deleteVerificationCode(tx, email);
      let user = await this.repository.findUserByEmail(tx, email);
      if (!user) {
        user = await this.repository.insertUser(tx, email);
      }
      let membership = await this.repository.findMembership(tx, user.id);
      if (!membership) {
        membership = await this.repository.createPersonalOrganization(
          tx,
          user.id,
          personalOrganizationName(email),
        );
      }
      const token = await this.sessions.create(tx, {
        userId: user.id,
        organizationId: membership.organization.id,
        spaceId: membership.space.id,
      });
      await this.repository.deleteExpiredSessions(tx, new Date());
      return {
        ok: true,
        token,
        info: {
          user: { id: user.publicId, email: user.email },
          organization: {
            id: membership.organization.publicId,
            name: membership.organization.name,
          },
          space: { id: membership.space.publicId, name: membership.space.name },
          tips: { renameHintSeen: user.renameHintSeen },
        },
      };
    });

    if (!outcome.ok) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        outcome.code,
        FAILURE_MESSAGE[outcome.code],
        outcome.attemptsRemaining === null
          ? null
          : { attemptsRemaining: outcome.attemptsRemaining },
      );
    }
    return { token: outcome.token, info: outcome.info };
  }

  /** AGI-2 Q1=A：首次进入提示被关掉后调用；幂等，前端失败不重试（下次登录会再出现）。 */
  markRenameHintSeen(userId: Pk): Promise<void> {
    return this.repository.markRenameHintSeen(this.db.db, userId);
  }
}

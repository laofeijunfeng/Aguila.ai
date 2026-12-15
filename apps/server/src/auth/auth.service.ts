import { HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { ApiException } from "../common/api.exception.js";
import { DbService } from "../db/db.service.js";
import type { Pk, PublicId } from "../db/public-id.js";
import { EnvService } from "../config/env.service.js";
import { MAILER, type Mailer } from "../mailer/mailer.js";
import { AuthRepository } from "./auth.repository.js";
import { SessionService, sessionInfoOf } from "./session.service.js";
import type {
  AuthContext,
  OrgSessionInfo,
  SendCodeResult,
  SessionInfo,
  VerifyFailure,
} from "./auth.types.js";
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
  | { ok: true; result: VerifyResult }
  | { ok: false; code: VerifyFailure; attemptsRemaining: number | null };

/** POST /api/auth/verify 的响应体：会话信息平铺 + 被移出组织的提示（AGI-3 Q3=A；没有要提示的就 null）。 */
export type VerifyResponseBody = SessionInfo & { removedFromOrganizationName: string | null };

/** 登录结果：会话 token（只进 Cookie）+ 响应体。 */
export interface VerifyResult {
  token: string;
  body: VerifyResponseBody;
}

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
   * 通过后：验证码一次性作废 → 建账号（未注册）→ 待加入记录转成成员（AGI-3 Q1=A）→ 定落点（Q3=A）→ 签发会话。
   * 落点：上次使用的空间还在就进它；否则进最早添加他的组织；都没有就进最近加入的组织。
   * 全新用户且没被任何组织预添加 → 建个人组织 + 默认空间（Q15=A）；老用户一个组织都不剩 → 无组织会话（Q2=A）。
   */
  async verify(email: string, code: string): Promise<VerifyResult> {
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
      const isNewUser = user === undefined;
      if (!user) {
        user = await this.repository.insertUser(tx, email);
      }

      // 同一邮箱可能被多个组织预添加：全部转成正式成员，落点取最早添加的那个
      const joined = await this.repository.acceptPendingMembers(tx, {
        userId: user.id,
        email,
      });
      let memberships = await this.repository.listMemberships(tx, user.id);
      if (memberships.length === 0 && isNewUser) {
        await this.repository.createPersonalOrganization(
          tx,
          user.id,
          personalOrganizationName(email),
        );
        memberships = await this.repository.listMemberships(tx, user.id);
      }

      // 上次使用的空间已不在成员列表里 = 被移出了那个组织，提示一次
      let landing =
        user.lastSpaceId === null
          ? undefined
          : memberships.find((membership) => membership.space.id === user.lastSpaceId);
      let removedFromOrganizationName: string | null = null;
      if (user.lastSpaceId !== null && !landing) {
        const previous = await this.repository.findSpaceWithOrganization(tx, user.lastSpaceId);
        removedFromOrganizationName = previous?.organization.name ?? null;
      }
      landing ??=
        (joined.length > 0
          ? memberships.find((membership) => membership.organization.id === joined[0])
          : undefined) ?? memberships.at(-1);

      // 记下这次落点；没有落点（无组织会话）就清掉，下次登录不再重复提示
      await this.repository.updateLastSpace(tx, user.id, landing?.space.id ?? null);
      const token = await this.sessions.create(tx, {
        userId: user.id,
        organizationId: landing?.organization.id ?? null,
        spaceId: landing?.space.id ?? null,
      });
      await this.repository.deleteExpiredSessions(tx, new Date());
      return {
        ok: true,
        result: {
          token,
          body: {
            ...sessionInfoOf(
              {
                id: user.publicId,
                email: user.email,
                renameHintSeen: user.renameHintSeen,
              },
              landing?.organization ?? null,
              landing?.space ?? null,
            ),
            removedFromOrganizationName,
          },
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
    return outcome.result;
  }

  /**
   * AGI-3 Q6=A：把当前会话切换到另一个空间。空间必须属于本人是成员的组织；
   * 不是成员 → 403 并带上组织名（前端整页「你已不在「X」」）。无组织会话也能切（被重新添加后凭网址进入）。
   */
  async switchSpace(auth: AuthContext, spacePublicId: PublicId<"spc">): Promise<OrgSessionInfo> {
    const space = await this.repository.findSpaceByPublicId(this.db.db, spacePublicId);
    if (!space) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "请求的资源不存在");
    }
    const [organization, role] = await Promise.all([
      this.repository.findOrganization(this.db.db, space.organizationId),
      this.repository.findRole(this.db.db, {
        organizationId: space.organizationId,
        userId: auth.userId,
      }),
    ]);
    if (!organization) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "请求的资源不存在");
    }
    if (!role) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        "NOT_A_MEMBER",
        `你已不在「${organization.name}」`,
        { organizationName: organization.name },
      );
    }
    await this.db.db.transaction(async (tx) => {
      await this.sessions.retarget(tx, auth.sessionId, {
        organizationId: space.organizationId,
        spaceId: space.id,
      });
      await this.repository.updateLastSpace(tx, auth.userId, space.id);
    });
    return sessionInfoOf(
      {
        id: auth.info.user.id,
        email: auth.info.user.email,
        renameHintSeen: auth.info.tips.renameHintSeen,
      },
      organization,
      space,
    ) as OrgSessionInfo;
  }

  /** AGI-2 Q1=A：首次进入提示被关掉后调用；幂等，前端失败不重试（下次登录会再出现）。 */
  markRenameHintSeen(userId: Pk): Promise<void> {
    return this.repository.markRenameHintSeen(this.db.db, userId);
  }
}

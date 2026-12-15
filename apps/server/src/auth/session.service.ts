import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { DbService, type AppExecutor } from "../db/db.service.js";
import type { Pk, PublicId } from "../db/public-id.js";
import { AuthRepository } from "./auth.repository.js";
import type { AuthContext, OrgSessionInfo, SessionInfo } from "./auth.types.js";
import { SESSION_TTL_MS } from "./otp.js";

/** 会话可以挂的组织 / 空间；AGI-3 Q2=A：登录了但一个组织都不剩时两者都是 null。 */
export interface SessionTarget {
  userId: Pk;
  organizationId: Pk | null;
  spaceId: Pk | null;
}

interface SessionUser {
  id: PublicId<"usr">;
  email: string;
  renameHintSeen: boolean;
}

/**
 * 组装对外的会话信息（三个 id 都是对外 id，主键不出接口）。
 * 登录、解析会话、切换空间、创建组织四处必须给出同一形状，所以只在这里拼。
 * 组织与空间都给值时得到有组织的会话信息（组织路由的返回值）；可以给 null 的是登录与解析会话。
 */
export function sessionInfoOf(
  user: SessionUser,
  organization: { publicId: PublicId<"org">; name: string },
  space: { publicId: PublicId<"spc">; name: string },
): OrgSessionInfo;
export function sessionInfoOf(
  user: SessionUser,
  organization: { publicId: PublicId<"org">; name: string } | null,
  space: { publicId: PublicId<"spc">; name: string } | null,
): SessionInfo;
export function sessionInfoOf(
  user: SessionUser,
  organization: { publicId: PublicId<"org">; name: string } | null,
  space: { publicId: PublicId<"spc">; name: string } | null,
): SessionInfo {
  return {
    user: { id: user.id, email: user.email },
    organization: organization && { id: organization.publicId, name: organization.name },
    space: space && { id: space.publicId, name: space.name },
    tips: { renameHintSeen: user.renameHintSeen },
  };
}

/** 会话：Cookie 里放 32 字节随机 token，库里只存它的 SHA-256；退出即删行，可被服务端吊销（Q1=A）。 */
@Injectable()
export class SessionService {
  constructor(
    private readonly db: DbService,
    private readonly repository: AuthRepository,
  ) {}

  /** 签发会话：在调用方的事务里写入；token 只在这里返回一次，库里只存哈希。 */
  async create(db: AppExecutor, ids: SessionTarget): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.repository.insertSession(db, {
      tokenHash: SessionService.hashToken(token),
      userId: ids.userId,
      organizationId: ids.organizationId,
      spaceId: ids.spaceId,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });
    return token;
  }

  /** 解析 Cookie 里的 token；无效或过期返回 undefined。 */
  async resolve(token: string): Promise<AuthContext | undefined> {
    const found = await this.repository.findSessionByTokenHash(
      this.db.db,
      SessionService.hashToken(token),
      new Date(),
    );
    if (!found) {
      return undefined;
    }
    return {
      sessionId: found.session.id,
      userId: found.user.id,
      organizationId: found.session.organizationId,
      spaceId: found.session.spaceId,
      token,
      info: sessionInfoOf(
        {
          id: found.user.publicId,
          email: found.user.email,
          renameHintSeen: found.user.renameHintSeen,
        },
        found.organization,
        found.space,
      ),
    };
  }

  /** AGI-3：把一张会话挪到另一个空间（切换空间、创建组织后绑定）。调用方负责事务与成员校验。 */
  retarget(
    db: AppExecutor,
    sessionId: Pk,
    ids: { organizationId: Pk; spaceId: Pk },
  ): Promise<void> {
    return this.repository.updateSessionTarget(db, sessionId, ids);
  }

  async revoke(token: string): Promise<void> {
    await this.repository.deleteSessionByTokenHash(this.db.db, SessionService.hashToken(token));
  }

  static hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}

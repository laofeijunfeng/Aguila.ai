import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { DbService, type AppExecutor } from "../db/db.service.js";
import type { Pk } from "../db/public-id.js";
import { AuthRepository } from "./auth.repository.js";
import type { AuthContext } from "./auth.types.js";
import { SESSION_TTL_MS } from "./otp.js";

/** 会话：Cookie 里放 32 字节随机 token，库里只存它的 SHA-256；退出即删行，可被服务端吊销（Q1=A）。 */
@Injectable()
export class SessionService {
  constructor(
    private readonly db: DbService,
    private readonly repository: AuthRepository,
  ) {}

  /** 签发会话：在调用方的事务里写入；token 只在这里返回一次，库里只存哈希。 */
  async create(
    db: AppExecutor,
    ids: { userId: Pk; organizationId: Pk; spaceId: Pk },
  ): Promise<string> {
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
      organizationId: found.organization.id,
      spaceId: found.space.id,
      token,
      info: {
        user: { id: found.user.publicId, email: found.user.email },
        organization: { id: found.organization.publicId, name: found.organization.name },
        space: { id: found.space.publicId, name: found.space.name },
        tips: { renameHintSeen: found.user.renameHintSeen },
      },
    };
  }

  async revoke(token: string): Promise<void> {
    await this.repository.deleteSessionByTokenHash(this.db.db, SessionService.hashToken(token));
  }

  static hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}

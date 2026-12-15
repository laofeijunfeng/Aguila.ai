import { Injectable, NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { RequestContextService } from "../context/request-context.service.js";
import { SESSION_COOKIE } from "./auth.cookies.js";
import { SessionService } from "./session.service.js";

/** 只读一个 Cookie；Express 5 不再自带 cookie-parser，token 是 base64url，无需解码。 */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name && rest.length > 0) {
      return rest.join("=");
    }
  }
  return undefined;
}

/**
 * 会话解析：Cookie 里的 token → req.auth（主键 + 对外 id）→ 请求上下文（AsyncLocalStorage）。
 * 没有 Cookie 或会话无效时不拒绝，拒绝交给 AuthGuard（公开路由不需要会话）。
 */
@Injectable()
export class AuthMiddleware implements NestMiddleware {
  constructor(
    private readonly sessions: SessionService,
    private readonly context: RequestContextService,
  ) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      const auth = token ? await this.sessions.resolve(token) : undefined;
      req.auth = auth;
      this.context.run(
        {
          userId: auth?.userId ?? null,
          organizationId: auth?.organizationId ?? null,
          spaceId: auth?.spaceId ?? null,
        },
        next,
      );
    } catch (error) {
      next(error);
    }
  }
}

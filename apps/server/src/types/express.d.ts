import type { AuthContext } from "../auth/auth.types.js";

declare global {
  namespace Express {
    interface Request {
      /** 已认证的会话（AuthMiddleware 写入）；没有 Cookie 或会话无效时为 undefined */
      auth?: AuthContext;
    }
  }
}

export {};

import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { AuthContext } from "../auth/auth.types.js";

/** 取当前请求的空间主键（库内使用）；未登录或无会话时为 null。对外只暴露 SessionInfo 里的对外 id。 */
export const CurrentSpaceId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext["spaceId"] | null => {
    const request = ctx.switchToHttp().getRequest<{ auth?: AuthContext }>();
    return request.auth?.spaceId ?? null;
  },
);

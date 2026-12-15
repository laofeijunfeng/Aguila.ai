import { CanActivate, ExecutionContext, HttpStatus, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ApiException } from "../common/api.exception.js";
import { ALLOW_WITHOUT_ORGANIZATION } from "./allow-without-organization.decorator.js";
import { NO_ORGANIZATION_MESSAGE } from "./auth.types.js";
import { IS_PUBLIC } from "./public.decorator.js";

/**
 * 全局守卫：没有 @Public() 的路由必须有已认证的会话（AuthMiddleware 已把会话写进 req.auth）。
 * AGI-3 Q2=A：会话可以没有组织；这种会话只能进标了 @AllowWithoutOrganization 的路由，其余 403 NO_ORGANIZATION。
 * 挂在 Nest 路由上的守卫不会经过 Swagger 的 express 路由与静态资源，它们天然公开。
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    if (isPublic) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<{ auth?: { organizationId: unknown; spaceId: unknown } }>();
    if (!request.auth) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    const allowWithoutOrganization = this.reflector.getAllAndOverride<boolean>(
      ALLOW_WITHOUT_ORGANIZATION,
      targets,
    );
    if (
      !allowWithoutOrganization &&
      (request.auth.organizationId === null || request.auth.spaceId === null)
    ) {
      throw new ApiException(HttpStatus.FORBIDDEN, "NO_ORGANIZATION", NO_ORGANIZATION_MESSAGE);
    }
    return true;
  }
}

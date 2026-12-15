import { CanActivate, ExecutionContext, HttpStatus, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ApiException } from "../common/api.exception.js";
import { IS_PUBLIC } from "./public.decorator.js";

/**
 * 全局守卫：没有 @Public() 的路由必须有已认证的会话（AuthMiddleware 已把会话写进 req.auth）。
 * 挂在 Nest 路由上的守卫不会经过 Swagger 的 express 路由与静态资源，它们天然公开。
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    const request = context.switchToHttp().getRequest<{ auth?: unknown }>();
    if (!request.auth) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    return true;
  }
}

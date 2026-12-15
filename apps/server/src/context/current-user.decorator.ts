import { createParamDecorator, ExecutionContext, HttpStatus } from "@nestjs/common";
import { ApiException } from "../common/api.exception.js";
import { requireOrganization, type OrgAuthContext } from "../auth/auth.types.js";

/**
 * 取当前已认证且有组织的会话上下文（主键 + 对外 id）。非 @Public 路由上 AuthGuard 已保证有会话且组织非空；
 * 这里保留 401 / 403 分支只为类型完整，也便于将来被公开或无组织路由误用时失败关闭而不是静默放行。
 * 需要处理无组织会话的路由（/auth/me 等）直接读 request.auth，不用这个装饰器。
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): OrgAuthContext => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ auth?: Parameters<typeof requireOrganization>[0] }>();
    if (!request.auth) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    return requireOrganization(request.auth);
  },
);

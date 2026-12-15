import { SetMetadata } from "@nestjs/common";

export const ALLOW_WITHOUT_ORGANIZATION = "allowWithoutOrganization";

/**
 * 无组织会话（AGI-3 Q2=A：登录了但一个组织都不剩）也可访问的路由：
 * /auth/me、/auth/logout、/auth/me/space（被重新添加后凭网址进入）、POST /organizations（创建组织）。
 * 其余非 @Public 路由遇到无组织会话一律 403 NO_ORGANIZATION。
 */
export const AllowWithoutOrganization = () => SetMetadata(ALLOW_WITHOUT_ORGANIZATION, true);

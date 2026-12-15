import { HttpStatus } from "@nestjs/common";
import { ApiException } from "../common/api.exception.js";
import type { Pk, PublicId } from "../db/public-id.js";

/** 组织角色（Q18=A）：组织管理员 / 成员；空间不设单独角色。 */
export type OrgRole = "admin" | "member";

export interface OrganizationSummary {
  id: PublicId<"org">;
  name: string;
}

export interface SpaceSummary {
  id: PublicId<"spc">;
  name: string;
}

/** 对外暴露的会话信息：三个 id 都是对外 id，主键不出接口（docs/adr/0001-public-ids.md）。 */
export interface SessionInfo {
  user: { id: PublicId<"usr">; email: string };
  /**
   * AGI-3 Q2=A：登录了但一个组织都不剩时 organization / space 为 null；
   * 这种会话只能访问标了 @AllowWithoutOrganization 的路由（AuthGuard 拒绝其余）。
   */
  organization: OrganizationSummary | null;
  space: SpaceSummary | null;
  /** 一次性提示的已看过状态（AGI-2 Q1=A 服务端记录）。 */
  tips: { renameHintSeen: boolean };
}

/** 有组织的会话信息：组织路由的返回值。 */
export type OrgSessionInfo = Omit<SessionInfo, "organization" | "space"> & {
  organization: OrganizationSummary;
  space: SpaceSummary;
};

/** 已通过会话认证的请求上下文；主键只在服务端使用，随请求上下文传给 repository 层。 */
export interface AuthContext {
  sessionId: Pk;
  userId: Pk;
  /** 无组织会话为 null（AGI-3 Q2=A）；组织路由上 AuthGuard 已拒绝，@CurrentUser() 把它收窄成 OrgAuthContext。 */
  organizationId: Pk | null;
  spaceId: Pk | null;
  /** 原始会话 token（只在退出登录时用来吊销），不得写日志。 */
  token: string;
  info: SessionInfo;
}

/** 有组织的会话上下文：组织模块的 Actor 从这里取主键。 */
export type OrgAuthContext = Omit<AuthContext, "organizationId" | "spaceId" | "info"> & {
  organizationId: Pk;
  spaceId: Pk;
  info: OrgSessionInfo;
};

export const NO_ORGANIZATION_MESSAGE = "你已不在任何组织";

/**
 * 把会话上下文收窄成有组织的。无组织会话在组织路由上失败关闭：
 * AuthGuard 已先拦一道（除非路由标了 @AllowWithoutOrganization），这里是兜底，不让 null 流进 service。
 */
export function requireOrganization(auth: AuthContext): OrgAuthContext {
  if (
    auth.organizationId === null ||
    auth.spaceId === null ||
    auth.info.organization === null ||
    auth.info.space === null
  ) {
    throw new ApiException(HttpStatus.FORBIDDEN, "NO_ORGANIZATION", NO_ORGANIZATION_MESSAGE);
  }
  return auth as OrgAuthContext;
}

export interface SendCodeResult {
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export type VerifyFailure = "OTP_INCORRECT" | "OTP_LOCKED" | "OTP_EXPIRED";

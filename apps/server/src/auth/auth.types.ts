import type { Pk, PublicId } from "../db/public-id.js";

/** 对外暴露的会话信息：三个 id 都是对外 id，主键不出接口（docs/adr/0001-public-ids.md）。 */
export interface SessionInfo {
  user: { id: PublicId<"usr">; email: string };
  organization: { id: PublicId<"org">; name: string };
  space: { id: PublicId<"spc">; name: string };
  /** 一次性提示的已看过状态（AGI-2 Q1=A 服务端记录）。 */
  tips: { renameHintSeen: boolean };
}

/** 已通过会话认证的请求上下文；主键只在服务端使用，随请求上下文传给 repository 层。 */
export interface AuthContext {
  sessionId: Pk;
  userId: Pk;
  organizationId: Pk;
  spaceId: Pk;
  /** 原始会话 token（只在退出登录时用来吊销），不得写日志。 */
  token: string;
  info: SessionInfo;
}

export interface SendCodeResult {
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export type VerifyFailure = "OTP_INCORRECT" | "OTP_LOCKED" | "OTP_EXPIRED";

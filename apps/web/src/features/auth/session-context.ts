import { createContext } from "react";
import type { SessionInfo } from "./schema";

export type SessionState =
  | { status: "loading" }
  | { status: "authenticated"; info: SessionInfo }
  /** expired：刚才是登录状态，被任意接口的 401 打回来的（登录页要给一句说明） */
  | { status: "anonymous"; expired: boolean };

/** 有组织、有空间的会话：应用壳内一定有（RequireSession 把无组织会话挡在壳外）。 */
export type SpaceSession = SessionInfo & {
  organization: NonNullable<SessionInfo["organization"]>;
  space: NonNullable<SessionInfo["space"]>;
};

export function hasSpace(info: SessionInfo): info is SpaceSession {
  return info.organization !== null && info.space !== null;
}

export interface SessionContextValue {
  state: SessionState;
  refresh: () => Promise<SessionInfo | null>;
  logout: () => Promise<void>;
  clearExpired: () => void;
}

export const SessionContext = createContext<SessionContextValue | null>(null);

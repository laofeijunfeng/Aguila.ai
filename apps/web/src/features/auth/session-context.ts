import { createContext } from "react";
import type { SessionInfo } from "./schema";

export type SessionState =
  | { status: "loading" }
  | { status: "authenticated"; info: SessionInfo }
  /** expired：刚才是登录状态，被任意接口的 401 打回来的（登录页要给一句说明） */
  | { status: "anonymous"; expired: boolean };

export interface SessionContextValue {
  state: SessionState;
  refresh: () => Promise<SessionInfo | null>;
  logout: () => Promise<void>;
  clearExpired: () => void;
}

export const SessionContext = createContext<SessionContextValue | null>(null);

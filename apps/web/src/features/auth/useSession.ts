import { useContext } from "react";
import {
  SessionContext,
  hasSpace,
  type SessionContextValue,
  type SpaceSession,
} from "./session-context";

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession 必须在 SessionProvider 内使用");
  }
  return context;
}

/** 应用壳内的会话信息（组织与空间都在）；壳外或还在加载时为 null。 */
export function useSpaceSession(): SpaceSession | null {
  const { state } = useSession();
  return state.status === "authenticated" && hasSpace(state.info) ? state.info : null;
}

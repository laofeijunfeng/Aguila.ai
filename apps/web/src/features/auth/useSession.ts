import { useContext } from "react";
import { SessionContext, type SessionContextValue } from "./session-context";

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession 必须在 SessionProvider 内使用");
  }
  return context;
}

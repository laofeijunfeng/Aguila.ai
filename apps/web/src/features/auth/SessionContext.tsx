import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, Outlet } from "react-router";
import { z } from "zod";
import { Spinner } from "@/components/ui/spinner";
import { api, SESSION_EXPIRED_EVENT, SESSION_PATH } from "@/lib/api";
import { NoOrganizationPage } from "@/features/organizations/NoOrganizationPage";
import { sessionInfoSchema } from "./schema";
import { hasSpace, SessionContext, type SessionState } from "./session-context";
import { useSession } from "./useSession";

/** 读当前会话；任何失败都按未登录处理（接口本身的 401 只代表「没登录」）。 */
function fetchSessionState(): Promise<SessionState> {
  return api(SESSION_PATH, sessionInfoSchema).then(
    ({ value }) => ({ status: "authenticated", info: value }) as const,
    () => ({ status: "anonymous", expired: false }) as const,
  );
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading" });

  const refresh = useCallback(
    () =>
      fetchSessionState().then((next) => {
        setState((prev) =>
          next.status === "anonymous" && prev.status === "anonymous" && prev.expired
            ? { ...next, expired: true }
            : next,
        );
        return next.status === "authenticated" ? next.info : null;
      }),
    [],
  );

  const logout = useCallback(() => {
    const request = api("/api/auth/logout", z.undefined(), { method: "POST" }).catch(
      // 退出失败也按已退出处理：服务端会话会自然过期
      () => undefined,
    );
    return request.then(() => setState({ status: "anonymous", expired: false }));
  }, []);

  const clearExpired = useCallback(() => {
    setState((prev) =>
      prev.status === "anonymous" && prev.expired ? { status: "anonymous", expired: false } : prev,
    );
  }, []);

  useEffect(() => {
    const onExpired = () => setState({ status: "anonymous", expired: true });
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    void fetchSessionState().then(setState);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const value = useMemo(
    () => ({ state, refresh, logout, clearExpired }),
    [state, refresh, logout, clearExpired],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/**
 * 受保护路由：有组织、有空间的会话才渲染子路由（应用壳）；没有会话就回登录页，加载中给状态提示；
 * 登录了但一个组织都不剩时整页说明 + 创建组织，不进应用壳。
 */
export function RequireSession() {
  const { state } = useSession();
  if (state.status === "loading") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen items-center justify-center gap-2 text-sm text-muted-foreground"
      >
        <Spinner className="size-4" />
        正在加载…
      </div>
    );
  }
  if (state.status === "anonymous") {
    return <Navigate to="/login" replace />;
  }
  if (!hasSpace(state.info)) {
    return <NoOrganizationPage />;
  }
  return <Outlet />;
}

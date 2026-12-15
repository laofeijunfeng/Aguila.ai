import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { fetchOverview } from "./api";
import {
  OrganizationContext,
  type OrganizationContextValue,
  type OverviewState,
} from "./organization-context";

/** 加载失败时给用户看的一句话；401 由 api() 广播后回登录页，这里不会停留。 */
function describeError(error: unknown): string {
  return error instanceof ApiError && error.status > 0
    ? error.message
    : "无法加载组织信息，请稍后重试";
}

/** 整个布局壳共享一次概览请求：切换器与组织设置页读同一份数据。 */
export function OrganizationProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; state: OverviewState } | null>(null);
  // reload() 的调用方等的是「这次拉取结束」，用 ref 把 resolve 交给 effect
  const pending = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const settle = (state: OverviewState) => {
      if (cancelled) return;
      setResult({ attempt, state });
      pending.current?.();
      pending.current = null;
    };
    fetchOverview().then(
      (data) => settle({ status: "ready", data }),
      (error: unknown) => settle({ status: "error", message: describeError(error) }),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const reload = useCallback(
    // 调用方等的是「这次拉取结束」：把 resolve 交给 effect，在 settle 里兑现
    // （项目 lib 是 ES2023，没有 Promise.withResolvers，这里只能用构造函数形式）
    () =>
      new Promise<void>((resolve) => {
        pending.current = resolve;
        setAttempt((n) => n + 1);
      }),
    [],
  );

  const value = useMemo<OrganizationContextValue>(() => {
    // 当前 attempt 尚无结果即视为加载中：重新拉取时无需在 effect 里同步 setState
    const state: OverviewState = result?.attempt === attempt ? result.state : { status: "loading" };
    return { state, reload };
  }, [attempt, result, reload]);

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

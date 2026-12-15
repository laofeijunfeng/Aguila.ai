import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSpaceSession } from "@/features/auth/useSession";
import { ApiError } from "@/lib/api";
import { fetchMyOrganizations, fetchOverview } from "./api";
import {
  OrganizationContext,
  type OrganizationContextValue,
  type OverviewState,
} from "./organization-context";
import type { OrganizationSummary } from "./schema";

/** 加载失败时给用户看的一句话；401 由 api() 广播后回登录页，这里不会停留。 */
function describeError(error: unknown): string {
  return error instanceof ApiError && error.status > 0
    ? error.message
    : "无法加载组织信息，请稍后重试";
}

/**
 * 整个布局壳共享一次请求：切换器与组织设置页读同一份数据。
 * 概览（当前组织 + 我的角色）与我加入的组织列表并行拉，各自落各自的状态；reload() 等两个都结束。
 */
export function OrganizationProvider({ children }: { children: ReactNode }) {
  const me = useSpaceSession();
  const [attempt, setAttempt] = useState(0);
  const [overview, setOverview] = useState<OverviewState | null>(null);
  const [list, setList] = useState<{ attempt: number; data: OrganizationSummary[] | null } | null>(
    null,
  );
  // reload() 的调用方等的是「这次拉取结束」，用 ref 把 resolve 交给 effect
  const pending = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const settle = () => {
      if (cancelled) return;
      pending.current?.();
      pending.current = null;
    };
    // 两路都不 reject：失败各自落状态，Promise.all 只用来等齐
    const requests = [
      fetchOverview().then(
        (data) => {
          if (!cancelled) setOverview({ status: "ready", data });
        },
        (error: unknown) => {
          if (!cancelled) setOverview({ status: "error", message: describeError(error) });
        },
      ),
      // 组织列表拉不到不算错：切换器退回会话里的当前组织
      fetchMyOrganizations().then(
        (data) => {
          if (!cancelled) setList({ attempt, data });
        },
        () => {
          if (!cancelled) setList({ attempt, data: null });
        },
      ),
    ];
    void Promise.all(requests).then(settle);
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

  // 概览保留最近一次结果：改名后的 reload 不会把卡片卸成加载态；只有从未成功过才是加载中
  const state = useMemo<OverviewState>(() => overview ?? { status: "loading" }, [overview]);
  const role = overview?.status === "ready" ? overview.data.role : null;
  const organizations = useMemo<OrganizationSummary[]>(() => {
    const data = list?.attempt === attempt ? list.data : null;
    if (data) return data;
    if (!me) return [];
    // 角色未知时按成员记：这个分组只保证菜单里有当前空间，「组织设置」另看概览
    return [
      {
        id: me.organization.id,
        name: me.organization.name,
        role: role ?? "member",
        spaces: [{ id: me.space.id, name: me.space.name, isDefault: true, isCurrent: true }],
      },
    ];
  }, [attempt, list, me, role]);

  const value = useMemo<OrganizationContextValue>(
    () => ({ state, reload, organizations }),
    [state, reload, organizations],
  );

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

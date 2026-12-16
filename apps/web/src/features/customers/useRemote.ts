import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { ApiError } from "@/lib/api";

/** 单条记录：404（路径格式不对时的 400 也算）→ notFound；其余失败带一句给用户看的话。 */
export type RecordState<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "notFound" }
  | { status: "error"; message: string };

/** 列表：首次没有数据时 loading；请求中保留上一批行（busy）；失败清空行只留错误。 */
export type ListState<T> =
  | { status: "loading" }
  | { status: "ready"; rows: T[]; busy: boolean }
  | { status: "error"; message: string };

/** 搜索词防抖（plan B4：输入停顿 250ms 再请求）。 */
export const SEARCH_DEBOUNCE_MS = 250;

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

type Outcome = "ready" | "notFound" | "error";

/**
 * 单条记录（公司 / 联系人 / 成员目录）：写法照 features/organizations/useMembers.ts——
 * loading → ready / notFound / error；retry 重新拉；改字段成功后用 setData 就地更新，不重拉。
 * fetcher 必须是稳定引用（模块级函数），key 变了就重新拉。
 */
export function useRemoteRecord<T>(
  key: string,
  fetcher: (key: string) => Promise<T>,
  failureMessage: string,
): {
  state: RecordState<T>;
  retry: () => void;
  setData: Dispatch<SetStateAction<T | null>>;
} {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<T | null>(null);
  const [settled, setSettled] = useState<{ key: string; attempt: number; outcome: Outcome } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    fetcher(key).then(
      (value) => {
        if (cancelled) return;
        setData(value);
        setSettled({ key, attempt, outcome: "ready" });
      },
      (error: unknown) => {
        if (cancelled) return;
        setData(null);
        setSettled({ key, attempt, outcome: isNotFound(error) ? "notFound" : "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, attempt, fetcher]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // 当前 key / attempt 还没有结果即视为加载中：换 id 或重试时无需在 effect 里同步 setState
  const outcome = settled?.key === key && settled.attempt === attempt ? settled.outcome : null;
  const state: RecordState<T> =
    outcome === null
      ? { status: "loading" }
      : outcome === "notFound"
        ? { status: "notFound" }
        : outcome === "error" || data === null
          ? { status: "error", message: failureMessage }
          : { status: "ready", data };
  return { state, retry, setData };
}

/** (搜索词, 过滤范围, 取消信号) → 行；必须是稳定引用。 */
export type ListFetcher<T> = (query: string, scope: string, signal: AbortSignal) => Promise<T[]>;

/**
 * 列表（客户 / 联系人）：搜索词 trim 后防抖再请求，换词时用 AbortController 取消旧请求；
 * 等待期间保留上一批行并标记 busy，首次没有数据时 loading；失败清空行。
 * scope 是不参与防抖的过滤条件（如按公司过滤联系人），变了立刻重新拉。
 */
export function useRemoteList<T>(
  fetcher: ListFetcher<T>,
  { query, scope = "", failureMessage }: { query: string; scope?: string; failureMessage: string },
): {
  state: ListState<T>;
  retry: () => void;
  setRows: Dispatch<SetStateAction<T[]>>;
} {
  const trimmed = query.trim();
  const [attempt, setAttempt] = useState(0);
  // 行带着它的 scope 存：换了 scope 旧行不能再冒充当前结果
  const [result, setResult] = useState<{ scope: string; rows: T[] } | null>(null);
  const [settled, setSettled] = useState<{
    query: string;
    scope: string;
    attempt: number;
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const run = () =>
      fetcher(trimmed, scope, controller.signal).then(
        (rows) => {
          if (cancelled) return;
          setResult({ scope, rows });
          setSettled({ query: trimmed, scope, attempt, failed: false });
        },
        () => {
          if (cancelled) return;
          setResult({ scope, rows: [] });
          setSettled({ query: trimmed, scope, attempt, failed: true });
        },
      );
    // 空搜索词（首次进入、清空搜索）立刻请求；输入中停顿 250ms 再请求
    if (trimmed === "") run();
    const timer = trimmed === "" ? undefined : window.setTimeout(run, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [fetcher, trimmed, scope, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const rows = result?.scope === scope ? result.rows : [];
  const current =
    settled?.query === trimmed && settled.scope === scope && settled.attempt === attempt
      ? settled
      : null;
  // 新建成功后把接口返回的那一行插进当前 scope 的列表；不是当前 scope 的旧行不参与
  const setRows = useCallback<Dispatch<SetStateAction<T[]>>>(
    (action) => {
      // 就地插入一行（新建成功）后列表重新有内容：上一次「加载失败」不能再挡着它不显示
      setSettled((prev) => (prev === null ? prev : { ...prev, failed: false }));
      setResult((prev) => {
        const currentRows = prev?.scope === scope ? prev.rows : [];
        return { scope, rows: typeof action === "function" ? action(currentRows) : action };
      });
    },
    [scope],
  );
  const state: ListState<T> =
    current === null
      ? rows.length > 0
        ? { status: "ready", rows, busy: true }
        : { status: "loading" }
      : current.failed
        ? { status: "error", message: failureMessage }
        : { status: "ready", rows, busy: false };
  return { state, retry, setRows };
}

import { useCallback, useEffect, useState } from "react";
import { fetchTasks, type TaskFilter } from "./api";
import type { TaskList } from "./schema";

export type TasksState =
  | { status: "loading" }
  | { status: "ready"; data: TaskList; busy: boolean }
  | { status: "error"; message: string };

const FAILURE_MESSAGE = "无法加载任务列表，请稍后重试";

/**
 * 任务列表：筛选（状态 / 指派人 / 记录）变了就重新拉，等待期间保留上一批数据并标记 busy；
 * 失败清空数据只留错误。成功后用 setList 就地替换一行；变更后调用方再 retry() 静默重拉（保留上一批行）。
 */
export function useTasks(filter: TaskFilter = {}): {
  state: TasksState;
  retry: () => void;
  setList: (next: TaskList) => void;
} {
  const status = filter.status ?? "";
  const assignee = filter.assignee ?? "";
  const record = filter.record ?? "";
  const key = `${status}|${assignee}|${record}`;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: TaskList } | null>(null);
  const [settled, setSettled] = useState<{
    key: string;
    attempt: number;
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    fetchTasks({ status, assignee, record }, controller.signal).then(
      (data) => {
        if (cancelled) return;
        setResult({ key, data });
        setSettled({ key, attempt, failed: false });
      },
      () => {
        if (cancelled) return;
        setResult(null);
        setSettled({ key, attempt, failed: true });
      },
    );
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [key, status, assignee, record, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const setList = useCallback(
    (next: TaskList) => {
      setResult({ key, data: next });
      // 就地更新后列表已有内容：上一次「加载失败」不能再挡着它不显示
      setSettled((prev) => (prev === null ? prev : { ...prev, failed: false }));
    },
    [key],
  );

  const current = settled?.key === key && settled.attempt === attempt ? settled : null;
  const data = result?.key === key ? result.data : null;
  const state: TasksState =
    current === null
      ? data === null
        ? { status: "loading" }
        : { status: "ready", data, busy: true }
      : current.failed
        ? { status: "error", message: FAILURE_MESSAGE }
        : data === null
          ? { status: "loading" }
          : { status: "ready", data, busy: false };
  return { state, retry, setList };
}

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { fetchTask } from "./api";
import type { Task } from "./schema";

export type TaskState =
  | { status: "loading" }
  | { status: "ready"; data: Task }
  | { status: "notFound" }
  | { status: "error"; message: string };

/**
 * 一条任务（详情面板）：id 为 null 时不请求、保持加载态；404 / 格式错的 400 → notFound。
 * 改字段成功后用 setData 就地更新，不重拉。
 */
export function useTask(id: string | null): {
  state: TaskState;
  retry: () => void;
  setData: (task: Task) => void;
} {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<Task | null>(null);
  const [settled, setSettled] = useState<{
    id: string;
    attempt: number;
    outcome: "ready" | "notFound" | "error";
  } | null>(null);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    fetchTask(id).then(
      (task) => {
        if (cancelled) return;
        setData(task);
        setSettled({ id, attempt, outcome: "ready" });
      },
      (error: unknown) => {
        if (cancelled) return;
        setData(null);
        const notFound =
          error instanceof ApiError && (error.status === 404 || error.status === 400);
        setSettled({ id, attempt, outcome: notFound ? "notFound" : "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const outcome = settled?.id === id && settled.attempt === attempt ? settled.outcome : null;
  const state: TaskState =
    id === null || outcome === null
      ? { status: "loading" }
      : outcome === "notFound"
        ? { status: "notFound" }
        : outcome === "error" || data === null
          ? { status: "error", message: "无法加载这条任务，请稍后重试" }
          : { status: "ready", data };
  return { state, retry, setData };
}

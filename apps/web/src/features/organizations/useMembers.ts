import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { fetchMembers } from "./api";
import type { MemberList } from "./schema";

export type MembersState =
  | { status: "loading" }
  | { status: "ready"; data: MemberList }
  | { status: "error"; message: string };

/** 成员列表（组织设置页用）：加载中 → ready / error；recheck 重新拉。 */
export function useMembers() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; state: MembersState } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMembers().then(
      ({ members }) => {
        if (!cancelled) setResult({ attempt, state: { status: "ready", data: { members } } });
      },
      (error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof ApiError && error.status > 0
            ? error.message
            : "无法加载成员列表，请稍后重试";
        setResult({ attempt, state: { status: "error", message } });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const state: MembersState = result?.attempt === attempt ? result.state : { status: "loading" };
  const recheck = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, recheck };
}

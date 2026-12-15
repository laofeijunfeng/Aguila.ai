import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { ApiError } from "@/lib/api";
import { fetchMembers } from "./api";
import type { MemberItem } from "./schema";

export type MembersState =
  | { status: "loading" }
  | { status: "ready"; members: MemberItem[] }
  | { status: "error"; message: string };

interface UseMembers {
  state: MembersState;
  /** 重新拉（加载失败后的「重试」）。 */
  recheck: () => void;
  /** 就地改列表：添加 / 改角色 / 移除成功后用接口返回的结果更新，不整表重拉。 */
  setMembers: Dispatch<SetStateAction<MemberItem[]>>;
}

/** 成员列表（组织设置页用）：加载中 → ready / error；recheck 重新拉。 */
export function useMembers(): UseMembers {
  const [attempt, setAttempt] = useState(0);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [loaded, setLoaded] = useState<{ attempt: number; error: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMembers().then(
      (list) => {
        if (cancelled) return;
        setMembers(list.members);
        setLoaded({ attempt, error: null });
      },
      (error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof ApiError && error.status > 0
            ? error.message
            : "无法加载成员列表，请稍后重试";
        setLoaded({ attempt, error: message });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const recheck = useCallback(() => setAttempt((n) => n + 1), []);
  // 当前 attempt 尚无结果即视为加载中：重新拉取时无需在 effect 里同步 setState
  const state: MembersState =
    loaded?.attempt !== attempt
      ? { status: "loading" }
      : loaded.error === null
        ? { status: "ready", members }
        : { status: "error", message: loaded.error };
  return { state, recheck, setMembers };
}

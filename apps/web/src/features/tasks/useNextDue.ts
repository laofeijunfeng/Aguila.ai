import { useEffect, useState } from "react";
import { fetchNextDue } from "./api";
import type { NextDueItem } from "./schema";

export type NextDueMap = Record<string, NextDueItem | null>;

/**
 * 一批记录的「下一个到期任务」：ids 为空不请求；ids 变化或 version 变化重拉；
 * 失败静默（当作都没有待办）。结果按请求里的 id 建键，没有到期任务 → null。
 */
export function useNextDue(
  ids: string[],
  version = 0,
): { items: NextDueMap; map: NextDueMap; ready: boolean } {
  const key = ids.join(",");
  const [result, setResult] = useState<{ key: string; version: number; items: NextDueMap } | null>(
    null,
  );

  useEffect(() => {
    if (key === "") return;
    const controller = new AbortController();
    let cancelled = false;
    fetchNextDue(key.split(","), controller.signal).then(
      (items) => {
        if (!cancelled) setResult({ key, version, items });
      },
      () => {},
    );
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [key, version]);

  const ready = key === "" || (result?.key === key && result.version === version);
  const items = ready && result !== null ? result.items : {};
  return { items, map: items, ready };
}

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 短暂标记（如「已更新」）：标记后 ms 毫秒自动清空，再次标记重新计时；卸载时清掉计时器。
 * 返回 [当前值 | null, 标记函数]。
 */
export function useTransient<T>(ms: number): readonly [T | null, (value: T) => void] {
  const [value, setValue] = useState<T | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const mark = useCallback(
    (next: T) => {
      window.clearTimeout(timer.current);
      setValue(next);
      timer.current = window.setTimeout(() => setValue(null), ms);
    },
    [ms],
  );
  return [value, mark] as const;
}

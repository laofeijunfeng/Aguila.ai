import { useEffect, useState } from "react";
import { cn } from "cn";

export type FlashPhase = "lit" | "fading" | "done";

const FADE_MS = 1000;

/**
 * 新行高亮（flashToken 每次高亮都换新值）：先带着 accent 底色画一帧，再在 1 秒内淡出到透明；
 * 结束后不再加任何类，hover 恢复表格默认的过渡。
 * 两层 requestAnimationFrame 是为了保证带底色的那一帧真的被画出来，否则不会有淡出。
 * 成员行（AGI-3）与客户 / 联系人行（AGI-4）共用。
 */
export function useFlash(token: number): FlashPhase | null {
  const [progress, setProgress] = useState<{
    token: number;
    phase: Exclude<FlashPhase, "lit">;
  } | null>(null);

  useEffect(() => {
    if (token === 0) return;
    const frames: number[] = [];
    let timer: number | undefined;
    frames.push(
      window.requestAnimationFrame(() => {
        frames.push(
          window.requestAnimationFrame(() => {
            setProgress({ token, phase: "fading" });
            timer = window.setTimeout(() => setProgress({ token, phase: "done" }), FADE_MS);
          }),
        );
      }),
    );
    return () => {
      for (const frame of frames) window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [token]);

  if (token === 0) return null;
  return progress?.token === token ? progress.phase : "lit";
}

/**
 * 高亮各阶段加在行上的类：lit 带 accent 底色（prefers-reduced-motion 时不闪）、fading 用 1 秒过渡淡出。
 * 配合 TableRow 自带的 transition-colors 使用。
 */
export function flashClass(phase: FlashPhase | null): string | undefined {
  return cn(
    phase === "lit" && "bg-accent/55 motion-reduce:bg-transparent",
    phase !== null && "duration-1000",
  );
}

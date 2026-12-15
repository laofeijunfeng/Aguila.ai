import { useCallback, useEffect, useState } from "react";
import { request } from "@/lib/api";
import { healthResponseSchema, type HealthResponse } from "./schema";

export type HealthState =
  | { status: "loading" }
  | { status: "ok"; data: HealthResponse }
  | { status: "degraded"; data: HealthResponse }
  | { status: "unreachable"; reason: string };

const REQUEST_TIMEOUT_MS = 8000;

type Result = { attempt: number; state: HealthState };

/** 调用 GET /api/health：网络失败 / 非 JSON / 非 503 状态码 → unreachable；503 + 合法体 → degraded。 */
export function useHealth() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const recheck = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const settle = (state: HealthState) => {
      if (!controller.signal.aborted) setResult({ attempt, state });
    };

    request("/api/health", { signal: controller.signal, headers: { Accept: "application/json" } })
      .then(async (response): Promise<HealthState> => {
        if (!response) return { status: "unreachable", reason: "network" };
        const json: unknown = await response.json().catch(() => null);
        const parsed = healthResponseSchema.safeParse(json);
        if (response.ok && parsed.success) return { status: "ok", data: parsed.data };
        if (response.status === 503 && parsed.success && parsed.data.status === "degraded") {
          return { status: "degraded", data: parsed.data };
        }
        return { status: "unreachable", reason: `http_${response.status}` };
      })
      .catch((error: unknown): HealthState => {
        if (controller.signal.aborted) return { status: "unreachable", reason: "aborted" };
        return {
          status: "unreachable",
          reason: error instanceof Error ? error.message : "network",
        };
      })
      .then(settle)
      .finally(() => window.clearTimeout(timer));

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  // 当前 attempt 尚无结果即视为加载中：重新检查时无需在 effect 里同步 setState
  const state: HealthState = result?.attempt === attempt ? result.state : { status: "loading" };
  return { state, recheck };
}

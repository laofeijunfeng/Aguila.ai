export type DatabaseCheck =
  { status: "ok"; latencyMs: number } | { status: "error"; latencyMs: number };

export interface HealthResponse {
  status: "ok" | "degraded";
  version: string;
  timestamp: string;
  uptimeSeconds: number;
  checks: { database: DatabaseCheck };
}

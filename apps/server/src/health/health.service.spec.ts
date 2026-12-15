import { describe, expect, it, vi } from "vitest";
import { DbService } from "../db/db.service.js";
import { version } from "../version.js";
import { HealthService } from "./health.service.js";

describe("HealthService", () => {
  it("数据库探测成功时 status=ok 并带耗时", async () => {
    const db = {
      ping: vi.fn().mockResolvedValue({ status: "ok", latencyMs: 3 }),
    } as unknown as DbService;
    const result = await new HealthService(db).check();
    expect(result.status).toBe("ok");
    expect(result.checks.database).toEqual({ status: "ok", latencyMs: 3 });
    expect(result.version).toBe(version);
    expect(Number.isFinite(result.uptimeSeconds)).toBe(true);
  });

  it("数据库探测失败时 status=degraded 且不包含错误细节", async () => {
    const db = {
      ping: vi.fn().mockResolvedValue({ status: "error", latencyMs: 2001 }),
    } as unknown as DbService;
    const result = await new HealthService(db).check();
    expect(result.status).toBe("degraded");
    expect(result.checks.database).toEqual({ status: "error", latencyMs: 2001 });
    expect(JSON.stringify(result)).not.toMatch(/password|postgres:\/\//);
  });
});

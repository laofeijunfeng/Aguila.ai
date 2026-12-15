import { Injectable } from "@nestjs/common";
import { DbService } from "../db/db.service.js";
import { version } from "../version.js";
import type { HealthResponse } from "./health.types.js";

@Injectable()
export class HealthService {
  constructor(private readonly db: DbService) {}

  /** 进程存活 + 数据库探测；任一失败即 degraded（调用方决定 HTTP 状态码）。 */
  async check(): Promise<HealthResponse> {
    const database = await this.db.ping(2000);
    return {
      status: database.status === "ok" ? "ok" : "degraded",
      version,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime() * 10) / 10,
      checks: { database },
    };
  }
}

import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { EnvService } from "../config/env.service.js";

export type DatabasePing = { status: "ok" | "error"; latencyMs: number };

function timeout(ms: number): Promise<never> {
  return new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    timer.unref();
  });
}

@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  readonly pool: Pool;
  readonly db: ReturnType<typeof drizzle>;

  constructor(env: EnvService) {
    this.pool = new Pool({ connectionString: env.databaseUrl, max: 5, idleTimeoutMillis: 30_000 });
    // 空闲连接被数据库断开时 pg 会抛 'error' 事件；没有监听器会让整个进程退出。
    // 这里只记录并让后续请求走 ping 的失败路径（/api/health → 503 degraded）。
    this.pool.on("error", (error: Error) => {
      this.logger.warn(`数据库空闲连接异常：${error.message}`);
    });
    this.db = drizzle(this.pool);
  }

  /** 数据库探测：SELECT 1，超时即视为不可用；不向上抛错、不暴露连接细节。 */
  async ping(timeoutMs = 2000): Promise<DatabasePing> {
    const started = Date.now();
    try {
      await Promise.race([this.pool.query("SELECT 1"), timeout(timeoutMs)]);
      return { status: "ok", latencyMs: Date.now() - started };
    } catch {
      return { status: "error", latencyMs: Date.now() - started };
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}

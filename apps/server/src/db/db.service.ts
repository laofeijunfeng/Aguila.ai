import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { EnvService } from "../config/env.service.js";
import * as schema from "./schema/index.js";

export type DatabasePing = { status: "ok" | "error"; latencyMs: number };
/** 连接池上的类型化查询入口（db.query.* / 关系查询需要 schema）。 */
export type AppDb = NodePgDatabase<typeof schema>;
/** 事务句柄；repository 方法同时接受 AppDb 与 AppTx，调用方决定事务边界。 */
export type AppTx = PgTransaction<
  NodePgQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;
export type AppExecutor = AppDb | AppTx;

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
  readonly db: AppDb;

  constructor(env: EnvService) {
    this.pool = new Pool({ connectionString: env.databaseUrl, max: 5, idleTimeoutMillis: 30_000 });
    // 空闲连接被数据库断开时 pg 会抛 'error' 事件；没有监听器会让整个进程退出。
    // 这里只记录并让后续请求走 ping 的失败路径（/api/health → 503 degraded）。
    this.pool.on("error", (error: Error) => {
      this.logger.warn(`数据库空闲连接异常：${error.message}`);
    });
    this.db = drizzle(this.pool, { schema });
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

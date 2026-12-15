import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EnvService } from "../config/env.service.js";
import { DbService } from "./db.service.js";

describe("DbService", () => {
  let service: DbService;
  beforeAll(() => {
    service = new DbService({ databaseUrl: "postgres://u:p@127.0.0.1:1/none" } as EnvService);
  });
  afterAll(async () => {
    await service.onModuleDestroy();
  });

  it("空闲连接的 error 事件不会冒泡为未处理异常（否则进程会退出）", () => {
    expect(() =>
      service.pool.emit("error", new Error("terminating connection due to administrator command")),
    ).not.toThrow();
  });

  it("连不上数据库时 ping 返回 error 且不抛出", async () => {
    const result = await service.ping(500);
    expect(result.status).toBe("error");
    expect(JSON.stringify(result)).not.toContain("postgres://");
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Body, Controller, INestApplication, Module, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { IsString } from "class-validator";
import request from "supertest";
import { AppModule } from "./app.module.js";
import { configureApp } from "./app.setup.js";
import { DbService } from "./db/db.service.js";
import { Public } from "./auth/public.decorator.js";

class EchoDto {
  @IsString()
  name!: string;
}

@Controller("test")
@Public()
class TestController {
  @Post("echo")
  echo(@Body() dto: EchoDto): { name: string } {
    return { name: dto.name };
  }
}

@Module({ imports: [AppModule], controllers: [TestController] })
class TestAppModule {}

describe("HTTP 契约（e2e）", () => {
  let app: INestApplication;
  const ping = vi.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [TestAppModule] })
      .overrideProvider(DbService)
      .useValue({ ping, pool: { end: vi.fn() } })
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe("GET /api/health", () => {
    it("数据库正常 → 200 + ok", () => {
      ping.mockResolvedValueOnce({ status: "ok", latencyMs: 2 });
      return request(app.getHttpServer())
        .get("/api/health")
        .expect(200)
        .expect((res) => {
          const body = res.body as { status: string; checks: { database: { status: string } } };
          expect(body.status).toBe("ok");
          expect(body.checks.database.status).toBe("ok");
          expect(res.headers["x-request-id"]).toMatch(/^[\w-]{1,128}$/);
        });
    });

    it("数据库不可用 → 503 + degraded，不含连接细节", () => {
      ping.mockResolvedValueOnce({ status: "error", latencyMs: 2001 });
      return request(app.getHttpServer())
        .get("/api/health")
        .expect(503)
        .expect((res) => {
          expect((res.body as { status: string }).status).toBe("degraded");
          expect(JSON.stringify(res.body)).not.toMatch(/postgres:\/\//);
        });
    });
  });

  describe("错误体", () => {
    it("未知路径 → 404 统一错误体 + 回显外部 X-Request-Id", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/nope")
        .set("X-Request-Id", "req-e2e-1")
        .expect(404);
      expect(res.body).toEqual({
        error: expect.objectContaining({
          code: "NOT_FOUND",
          message: "请求的资源不存在",
          requestId: "req-e2e-1",
        }),
      });
      expect(res.headers["x-request-id"]).toBe("req-e2e-1");
    });

    it("校验失败 → 400 VALIDATION_ERROR + 字段错误列表", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/test/echo")
        .send({ name: 123, extra: true })
        .expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([expect.stringContaining("name")]),
      );
    });

    it("合法请求通过校验", () => {
      return request(app.getHttpServer())
        .post("/api/test/echo")
        .send({ name: "ok" })
        .expect(201, { name: "ok" });
    });
  });

  describe("OpenAPI", () => {
    it("暴露 /api/docs-json 并包含 health", async () => {
      const res = await request(app.getHttpServer()).get("/api/docs-json").expect(200);
      expect(res.body.paths["/api/health"].get).toBeDefined();
    });
  });
});

import { randomInt, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sanitizeRecipient } from "../mailer/file.mailer.js";
import { Logger } from "nestjs-pino";
import { AppModule } from "../app.module.js";
import { configureApp } from "../app.setup.js";
import { DbService } from "../db/db.service.js";
import { MAILER } from "../mailer/mailer.js";
import { StorageService } from "../storage/storage.service.js";
import { SESSION_COOKIE } from "./auth.cookies.js";

/**
 * 邮箱验证码登录的 HTTP 契约（真实 PostgreSQL + 文件出站）。
 * 每个用例用独立邮箱与 X-Forwarded-For 来源 IP，互不影响限流与冷却；不 truncate 任何表。
 */
describe("邮箱验证码登录（e2e，真库）", () => {
  let app: INestApplication;
  let db: DbService;
  let outbox: string;

  // 发送事件在库里保留 24 小时，每次运行都要用没出现过的来源 IP，否则上一轮的计数会让限流提前触发
  const nextIp = (): string => `198.51.${randomInt(0, 256)}.${randomInt(1, 255)}`;
  const newEmail = (): string => `u${randomUUID().slice(0, 8)}@example.com`;
  const sendCode = (email: string, ip = nextIp()) =>
    request(app.getHttpServer()).post("/api/auth/codes").set("X-Forwarded-For", ip).send({ email });
  const verify = (email: string, code: string) =>
    request(app.getHttpServer()).post("/api/auth/verify").send({ email, code });

  /** 该邮箱在文件出站里的全部邮件（文件名用归一化后的收件人）。 */
  async function outboxFiles(email: string): Promise<string[]> {
    const suffix = `-${sanitizeRecipient(email)}.eml`;
    return (await readdir(outbox)).filter((f) => f.endsWith(suffix)).sort();
  }

  /** 从文件出站里取该邮箱最新一封邮件中的验证码。 */
  async function readCode(email: string): Promise<string> {
    const latest = (await outboxFiles(email)).at(-1);
    if (!latest) throw new Error(`出站目录里没有 ${email} 的邮件`);
    const text = await readFile(join(outbox, latest), "utf8");
    const code = /\b(\d{6})\b/.exec(text)?.[1];
    if (!code) throw new Error(`邮件里没有 6 位验证码：${text}`);
    return code;
  }

  async function register(ip = nextIp()) {
    const email = newEmail();
    await sendCode(email, ip).expect(200);
    const res = await verify(email, await readCode(email)).expect(200);
    const setCookie = res.headers["set-cookie"][0];
    return { email, res, cookie: setCookie.split(";")[0], setCookie };
  }

  async function row(sql: string, params: unknown[]) {
    const result = await db.pool.query(sql, params);
    return result.rows[0] as Record<string, unknown> | undefined;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    app.useLogger(app.get(Logger));
    configureApp(app);
    await app.init();
    db = app.get(DbService);
    outbox = join(app.get(StorageService).root, "mail-outbox");
  });

  afterAll(async () => {
    await app.close();
  });

  describe("发码", () => {
    it("新邮箱：200、不设 Cookie、出站一封、库里只有哈希", async () => {
      const email = newEmail();
      const res = await sendCode(email).expect(200);
      expect(res.body).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60 });
      expect(res.headers["set-cookie"]).toBeUndefined();

      const code = await readCode(email);
      const stored = await row(
        "select code_hash, attempts, expires_at > now() as valid from email_verification_codes where email = $1",
        [email],
      );
      expect(stored).toMatchObject({ attempts: 0, valid: true });
      expect(stored?.code_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(stored?.code_hash).not.toContain(code);
      expect(JSON.stringify(res.body)).not.toContain(code);
    });

    it("邮箱去空白并转小写；非法邮箱 400", async () => {
      const email = newEmail();
      await sendCode(`  ${email.toUpperCase()} `).expect(200);
      await readCode(email);
      await request(app.getHttpServer())
        .post("/api/auth/codes")
        .send({ email: "not-an-email" })
        .expect(400);
      await request(app.getHttpServer())
        .post("/api/auth/codes")
        .send({ email, extra: 1 })
        .expect(400);
    });

    it("未注册与已注册邮箱的响应字节级一致，不泄露注册状态", async () => {
      const registered = await register();
      const unknown = newEmail();
      const ip = nextIp();
      const a = await sendCode(unknown, ip).expect(200);
      const b = await sendCode(registered.email, ip).expect(200);
      expect(a.text).toBe(b.text);
      expect(a.status).toBe(b.status);
      expect(a.headers["set-cookie"]).toBe(b.headers["set-cookie"]);
    });

    it("60 秒内重复发送 → 429 请稍后再试，不发第二封", async () => {
      const email = newEmail();
      await sendCode(email).expect(200);
      const again = await sendCode(email).expect(429);
      expect(again.body.error).toMatchObject({ code: "RATE_LIMITED", message: "请稍后再试" });
      expect(again.body.error.details.retryAfterSeconds).toBeGreaterThan(0);
      expect(again.body.error.details.retryAfterSeconds).toBeLessThanOrEqual(60);
      expect(await outboxFiles(email)).toHaveLength(1);
    });

    it("并发两次发码：只发一封，另一个 429", async () => {
      const email = newEmail();
      const ip = nextIp();
      const [first, second] = await Promise.all([sendCode(email, ip), sendCode(email, ip)]);
      expect([first.status, second.status].sort()).toEqual([200, 429]);
      expect(await outboxFiles(email)).toHaveLength(1);
    });
  });

  describe("验证通过", () => {
    it("新邮箱：建账号 + 个人组织 + 默认空间 + 管理员；响应 id 是对外 id；Cookie 为 HttpOnly SameSite", async () => {
      const email = newEmail();
      await sendCode(email).expect(200);
      const res = await verify(email, await readCode(email)).expect(200);

      expect(res.body.user.email).toBe(email);
      expect(res.body.user.id).toMatch(/^usr_[0-9A-Za-z]{16}$/);
      expect(res.body.organization.id).toMatch(/^org_[0-9A-Za-z]{16}$/);
      expect(res.body.space.id).toMatch(/^spc_[0-9A-Za-z]{16}$/);
      expect(res.body.organization.name).toBe(`${email.slice(0, email.indexOf("@"))} 的组织`);
      expect(res.body.space.name).toBe("默认空间");

      const user = await row("select id from users where email = $1", [email]);
      expect(String(user?.id)).not.toBe(res.body.user.id);
      const membership = await row(
        `select m.role, o.public_id as org, s.public_id as space, s.is_default
         from organization_members m
         join organizations o on o.id = m.organization_id
         join spaces s on s.organization_id = o.id and s.is_default
         where m.user_id = $1`,
        [user?.id],
      );
      expect(membership).toMatchObject({ role: "admin", is_default: true });
      expect(membership?.org).toBe(res.body.organization.id);
      expect(membership?.space).toBe(res.body.space.id);

      expect(res.headers["set-cookie"][0]).toMatch(/^aguila_session=[A-Za-z0-9_-]+;/);
      expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly/);
      expect(res.headers["set-cookie"][0]).toMatch(/SameSite=Lax/i);
      expect(res.headers["set-cookie"][0]).toMatch(/Path=\//);

      // 验证码一次性：通过后行被删除
      expect(
        await row("select 1 from email_verification_codes where email = $1", [email]),
      ).toBeUndefined();
      // 会话只存哈希
      const token = res.headers["set-cookie"][0].split(";")[0].split("=")[1];
      const session = await row("select token_hash from sessions where user_id = $1", [user?.id]);
      expect(session?.token_hash).not.toContain(token);
      expect(session?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it("已注册邮箱再次登录：落到之前的组织与空间", async () => {
      const first = await register();
      await sendCode(first.email, nextIp()).expect(200);
      const second = await verify(first.email, await readCode(first.email)).expect(200);
      expect(second.body.user.id).toBe(first.res.body.user.id);
      expect(second.body.organization.id).toBe(first.res.body.organization.id);
      expect(second.body.space.id).toBe(first.res.body.space.id);
      const users = await db.pool.query("select count(*)::int as n from users where email = $1", [
        first.email,
      ]);
      expect(users.rows[0].n).toBe(1);
    });

    it("非法请求：验证码不是 6 位数字 → 400；邮箱格式错 → 400", async () => {
      await request(app.getHttpServer())
        .post("/api/auth/verify")
        .send({ email: newEmail(), code: "12345" })
        .expect(400);
      await request(app.getHttpServer())
        .post("/api/auth/verify")
        .send({ email: newEmail(), code: "12345a" })
        .expect(400);
      await request(app.getHttpServer())
        .post("/api/auth/verify")
        .send({ email: "nope", code: "123456" })
        .expect(400);
    });
  });

  describe("验证失败", () => {
    it("错误验证码 → OTP_INCORRECT 且 attemptsRemaining 递减；第 5 次 OTP_LOCKED；之后正确码也被拒", async () => {
      const email = newEmail();
      await sendCode(email).expect(200);
      const correct = await readCode(email);
      const wrong = correct === "000000" ? "000001" : "000000";
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        const res = await verify(email, wrong).expect(400);
        expect(res.body.error.code).toBe("OTP_INCORRECT");
        expect(res.body.error.message).toBe("验证码不正确");
        expect(res.body.error.details).toEqual({ attemptsRemaining: 5 - attempt });
      }
      const fifth = await verify(email, wrong).expect(400);
      expect(fifth.body.error).toMatchObject({
        code: "OTP_LOCKED",
        message: "验证码已失效，请重新获取",
      });
      const afterLock = await verify(email, correct).expect(400);
      expect(afterLock.body.error.code).toBe("OTP_LOCKED");
      // 列表里没有会话行：锁死后不能登录
      expect(await row("select 1 from users where email = $1", [email])).toBeUndefined();
    });

    it("验证码过期 → OTP_EXPIRED；从未发码 → OTP_EXPIRED", async () => {
      const email = newEmail();
      await sendCode(email).expect(200);
      const code = await readCode(email);
      await db.pool.query(
        "update email_verification_codes set expires_at = now() - interval '1 second' where email = $1",
        [email],
      );
      const res = await verify(email, code).expect(400);
      expect(res.body.error).toMatchObject({
        code: "OTP_EXPIRED",
        message: "验证码已过期，请重新获取",
      });
      const none = await verify(newEmail(), "123456").expect(400);
      expect(none.body.error.code).toBe("OTP_EXPIRED");
    });

    it("重新发送生成新码：旧码失效，错误次数清零", async () => {
      const email = newEmail();
      await sendCode(email).expect(200);
      const oldCode = await readCode(email);
      await verify(email, oldCode === "000000" ? "000001" : "000000").expect(400);
      await db.pool.query(
        "update email_verification_codes set created_at = now() - interval '2 minutes' where email = $1",
        [email],
      );
      await sendCode(email, nextIp()).expect(200);
      await verify(email, oldCode).expect(400);
      const newCode = await readCode(email);
      expect(newCode).not.toBe(oldCode);
      await verify(email, newCode).expect(200);
    });
  });

  describe("发信失败", () => {
    it("503 固定文案、不含技术细节；不触发 60 秒冷却，可立刻重试成功", async () => {
      const email = newEmail();
      const failing = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(MAILER)
        .useValue({
          send: vi
            .fn()
            .mockRejectedValueOnce(new Error("ECONNREFUSED smtp.internal:587 secret-xyz"))
            .mockResolvedValue(undefined),
        })
        .compile();
      const failingApp = failing.createNestApplication({ bufferLogs: true });
      configureApp(failingApp);
      await failingApp.init();
      try {
        const ip = nextIp();
        const res = await request(failingApp.getHttpServer())
          .post("/api/auth/codes")
          .set("X-Forwarded-For", ip)
          .send({ email })
          .expect(503);
        expect(res.body.error).toMatchObject({
          code: "EMAIL_SEND_FAILED",
          message: "验证码发送失败，请稍后重试",
        });
        expect(res.text).not.toMatch(/ECONNREFUSED|smtp\.internal|secret-xyz|Error/);
        // 失败后没有写入验证码行，所以不会触发冷却
        expect(
          await row("select 1 from email_verification_codes where email = $1", [email]),
        ).toBeUndefined();
        const retry = await request(failingApp.getHttpServer())
          .post("/api/auth/codes")
          .set("X-Forwarded-For", ip)
          .send({ email })
          .expect(200);
        expect(retry.body).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60 });
        const stored = await row(
          "select code_hash from email_verification_codes where email = $1",
          [email],
        );
        expect(stored?.code_hash).toMatch(/^[0-9a-f]{64}$/);
      } finally {
        await failingApp.close();
      }
    });
  });

  describe("限流", () => {
    it("同一 IP 一小时内超过 30 次 → 429，文案与冷却一致", async () => {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(MAILER)
        .useValue({ send: vi.fn().mockResolvedValue(undefined) })
        .compile();
      const mocked = moduleRef.createNestApplication({ bufferLogs: true });
      configureApp(mocked);
      await mocked.init();
      try {
        const ip = nextIp();
        for (let i = 0; i < 30; i += 1) {
          await request(mocked.getHttpServer())
            .post("/api/auth/codes")
            .set("X-Forwarded-For", ip)
            .send({ email: newEmail() })
            .expect(200);
        }
        const res = await request(mocked.getHttpServer())
          .post("/api/auth/codes")
          .set("X-Forwarded-For", ip)
          .send({ email: newEmail() })
          .expect(429);
        expect(res.body.error).toMatchObject({ code: "RATE_LIMITED", message: "请稍后再试" });
        expect(res.body.error.details.retryAfterSeconds).toBeLessThanOrEqual(3600);
      } finally {
        await mocked.close();
      }
    });
  });

  describe("会话", () => {
    it("无 Cookie：受保护接口 401 请先登录，/api/health 仍 200", async () => {
      const me = await request(app.getHttpServer()).get("/api/auth/me").expect(401);
      expect(me.body.error).toMatchObject({ code: "UNAUTHORIZED", message: "请先登录" });
      await request(app.getHttpServer()).get("/api/health").expect(200);
    });

    it("有 Cookie：/me 返回与登录相同的会话信息；伪造 Cookie → 401", async () => {
      const { cookie, res } = await register();
      const me = await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Cookie", cookie)
        .expect(200);
      // 登录响应比 /me 多一个一次性字段（AGI-3：「你已不在「X」」只在登录时给）；其余逐字段相同
      const { removedFromOrganizationName, ...sessionInfo } = res.body;
      expect(removedFromOrganizationName).toBeNull();
      expect(me.body).toEqual(sessionInfo);
      await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Cookie", `${SESSION_COOKIE}=forged`)
        .expect(401);
    });

    it("退出：204 + 清 Cookie；旧 Cookie 随即 401；未登录退出也 204", async () => {
      const { cookie } = await register();
      const out = await request(app.getHttpServer())
        .post("/api/auth/logout")
        .set("Cookie", cookie)
        .expect(204);
      expect(out.headers["set-cookie"][0]).toMatch(new RegExp(`${SESSION_COOKIE}=;`));
      await request(app.getHttpServer()).get("/api/auth/me").set("Cookie", cookie).expect(401);
      await request(app.getHttpServer()).post("/api/auth/logout").expect(204);
    });

    it("会话过期后视为未登录", async () => {
      const { cookie, res } = await register();
      await db.pool.query(
        "update sessions set expires_at = now() - interval '1 second' where space_id = (select id from spaces where public_id = $1)",
        [res.body.space.id],
      );
      await request(app.getHttpServer()).get("/api/auth/me").set("Cookie", cookie).expect(401);
    });
  });
});

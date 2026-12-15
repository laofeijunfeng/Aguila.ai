import { randomInt, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Logger } from "nestjs-pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../app.module.js";
import { configureApp } from "../app.setup.js";
import { SESSION_COOKIE } from "../auth/auth.cookies.js";
import { SessionService } from "../auth/session.service.js";
import { DbService } from "../db/db.service.js";
import { StorageService } from "../storage/storage.service.js";
import { sanitizeRecipient } from "../mailer/file.mailer.js";
import { NAME_MAX_LENGTH, SPACE_LIMIT_MESSAGE } from "./org.service.js";

/**
 * 组织与空间的 HTTP 契约（真实 PostgreSQL + 文件出站）。
 * 每个用例用独立邮箱与 X-Forwarded-For 来源 IP；不 truncate 任何表。
 */
describe("组织与空间（e2e，真库）", () => {
  let app: INestApplication;
  let db: DbService;
  let outbox: string;

  const nextIp = (): string => `203.0.${randomInt(0, 256)}.${randomInt(1, 255)}`;
  const newEmail = (): string => `org${randomUUID().slice(0, 8)}@example.com`;
  const http = () => request(app.getHttpServer());

  async function outboxFiles(email: string): Promise<string[]> {
    const suffix = `-${sanitizeRecipient(email)}.eml`;
    return (await readdir(outbox)).filter((f) => f.endsWith(suffix)).sort();
  }

  async function readCode(email: string): Promise<string> {
    const latest = (await outboxFiles(email)).at(-1);
    if (!latest) throw new Error(`出站目录里没有 ${email} 的邮件`);
    const text = await readFile(join(outbox, latest), "utf8");
    const code = /\b(\d{6})\b/.exec(text)?.[1];
    if (!code) throw new Error(`邮件里没有 6 位验证码：${text}`);
    return code;
  }

  /** 走完整注册：返回会话 Cookie 与对外 id。 */
  async function register() {
    const email = newEmail();
    await http()
      .post("/api/auth/codes")
      .set("X-Forwarded-For", nextIp())
      .send({ email })
      .expect(200);
    const res = await http()
      .post("/api/auth/verify")
      .send({ email, code: await readCode(email) })
      .expect(200);
    return {
      email,
      cookie: res.headers["set-cookie"][0].split(";")[0] as string,
      info: res.body as {
        user: { id: string };
        organization: { id: string; name: string };
        space: { id: string; name: string };
        tips: { renameHintSeen: boolean };
      },
    };
  }

  const overview = (cookie: string) =>
    http().get("/api/organizations/current").set("Cookie", cookie);
  const members = (cookie: string) =>
    http().get("/api/organizations/current/members").set("Cookie", cookie);
  const me = (cookie: string) => http().get("/api/auth/me").set("Cookie", cookie);
  const renameSpace = (cookie: string, spaceId: string, name: unknown) =>
    http().patch(`/api/spaces/${spaceId}`).set("Cookie", cookie).send({ name });
  const renameOrganization = (cookie: string, name: unknown) =>
    http().patch("/api/organizations/current").set("Cookie", cookie).send({ name });

  async function row(sql: string, params: unknown[]) {
    const result = await db.pool.query(sql, params);
    return result.rows[0] as Record<string, unknown> | undefined;
  }

  /** 直接给某用户在某组织签一张会话（R22 的「成员被加进组织」尚未实现，这里只造测试态）。 */
  async function mintSession(input: {
    email: string;
    organizationId: string;
    role: "admin" | "member";
  }) {
    const token = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
    const inserted = await db.pool.query(
      `insert into organization_members (public_id, organization_id, user_id, role)
       select 'mem_' || $3, o.id, u.id, $4 from organizations o, users u
       where o.public_id = $1 and u.email = $2
       returning id`,
      [input.organizationId, input.email, randomUUID().replace(/-/g, "").slice(0, 16), input.role],
    );
    expect(inserted.rowCount).toBe(1);
    await db.pool.query(
      `insert into sessions (token_hash, user_id, organization_id, space_id, expires_at)
       select $1, u.id, o.id, s.id, now() + interval '1 day'
       from organizations o join users u on u.email = $2 join spaces s on s.organization_id = o.id
       where o.public_id = $3`,
      [SessionService.hashToken(token), input.email, input.organizationId],
    );
    return `${SESSION_COOKIE}=${token}`;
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

  describe("概览与成员", () => {
    it("新用户：概览里恰有 1 个默认空间且是当前空间；组织名带邮箱前缀；id 全是对外 id", async () => {
      const { cookie, email, info } = await register();
      const res = await overview(cookie).expect(200);
      expect(res.body).toEqual({
        organization: {
          id: info.organization.id,
          name: `${email.slice(0, email.indexOf("@"))} 的组织`,
        },
        role: "admin",
        spaces: [{ id: info.space.id, name: "默认空间", isDefault: true, isCurrent: true }],
      });
      expect(res.body.organization.id).toMatch(/^org_[0-9A-Za-z]{16}$/);
      expect(res.body.spaces[0].id).toMatch(/^spc_[0-9A-Za-z]{16}$/);
      // 主键不出接口
      const pk = await row("select id from spaces where public_id = $1", [info.space.id]);
      expect(JSON.stringify(res.body)).not.toContain(`"${pk?.id}"`);
    });

    it("成员列表只有创建者一行：角色 admin、带 mem_/usr_ 对外 id、加入时间是 ISO", async () => {
      const { cookie, email, info } = await register();
      const res = await members(cookie).expect(200);
      expect(res.body.members).toHaveLength(1);
      expect(res.body.members[0]).toMatchObject({
        user: { id: info.user.id, email },
        role: "admin",
      });
      expect(res.body.members[0].id).toMatch(/^mem_[0-9A-Za-z]{16}$/);
      expect(Number.isNaN(Date.parse(res.body.members[0].joinedAt))).toBe(false);
    });

    it("无会话：四个接口都 401 请先登录", async () => {
      for (const req of [
        http().get("/api/organizations/current"),
        http().get("/api/organizations/current/members"),
        http().patch("/api/organizations/current").send({ name: "x" }),
        http().patch("/api/spaces/spc_7fK3qQ9mZx2PwR5t").send({ name: "x" }),
        http().post("/api/spaces").send({ name: "x" }),
      ]) {
        const res = await req.expect(401);
        expect(res.body.error).toMatchObject({ code: "UNAUTHORIZED", message: "请先登录" });
      }
    });
  });

  describe("改名", () => {
    it("改空间名 → 200 新名；/auth/me 与概览立即反映；库里 spaces.name 更新", async () => {
      const { cookie, info } = await register();
      const res = await renameSpace(cookie, info.space.id, "  华东销售空间  ").expect(200);
      expect(res.body).toEqual({ id: info.space.id, name: "华东销售空间" });
      expect((await me(cookie).expect(200)).body.space.name).toBe("华东销售空间");
      expect((await overview(cookie).expect(200)).body.spaces[0].name).toBe("华东销售空间");
      const stored = await row("select name from spaces where public_id = $1", [info.space.id]);
      expect(stored?.name).toBe("华东销售空间");
    });

    it("重名允许、不合并：两个组织都叫「销售团队」各自成立", async () => {
      const a = await register();
      const b = await register();
      await renameOrganization(a.cookie, "销售团队").expect(200);
      await renameOrganization(b.cookie, "销售团队").expect(200);
      const names = await db.pool.query(
        "select count(*)::int as n from organizations where name = '销售团队' and public_id = any($1::text[])",
        [[a.info.organization.id, b.info.organization.id]],
      );
      expect(names.rows[0].n).toBe(2);
    });

    it("空名 / 全空白 → 400「空间名不能为空」；超 64 字符 → 400；非字符串 → 400；名字不变", async () => {
      const { cookie, info } = await register();
      for (const name of ["", "   "]) {
        const res = await renameSpace(cookie, info.space.id, name).expect(400);
        expect(res.body.error).toMatchObject({
          code: "VALIDATION_ERROR",
          message: "空间名不能为空",
        });
      }
      const tooLong = await renameSpace(
        cookie,
        info.space.id,
        "x".repeat(NAME_MAX_LENGTH + 1),
      ).expect(400);
      expect(tooLong.body.error.message).toBe(`空间名最多 ${NAME_MAX_LENGTH} 个字符`);
      await renameSpace(cookie, info.space.id, 123).expect(400);
      await renameSpace(cookie, info.space.id, { $ne: "x" }).expect(400);
      await renameSpace(cookie, info.space.id, "ok").send({ name: "ok", extra: 1 }).expect(400);
      expect((await overview(cookie).expect(200)).body.spaces[0].name).toBe("默认空间");
    });

    it("组织名同样：空 → 400「组织名不能为空」；改后 /auth/me 反映", async () => {
      const { cookie, info } = await register();
      const empty = await renameOrganization(cookie, " ").expect(400);
      expect(empty.body.error.message).toBe("组织名不能为空");
      const ok = await renameOrganization(cookie, "林晓的销售团队").expect(200);
      expect(ok.body).toEqual({ id: info.organization.id, name: "林晓的销售团队" });
      expect((await me(cookie).expect(200)).body.organization.name).toBe("林晓的销售团队");
    });

    it("spaceId 不是 spc_ 对外 id → 400；主键当 id 用 → 400", async () => {
      const { cookie, info } = await register();
      const res = await renameSpace(cookie, "usr_7fK3qQ9mZx2PwR5t", "x").expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      const pk = await row("select id from spaces where public_id = $1", [info.space.id]);
      await http()
        .patch(`/api/spaces/${pk?.id}`)
        .set("Cookie", cookie)
        .send({ name: "x" })
        .expect(400);
    });

    it("改别家组织的空间 → 404，对方名字不变", async () => {
      const owner = await register();
      const intruder = await register();
      const res = await renameSpace(intruder.cookie, owner.info.space.id, "被改了").expect(404);
      expect(res.body.error).toMatchObject({ code: "NOT_FOUND" });
      expect((await overview(owner.cookie).expect(200)).body.spaces[0].name).toBe("默认空间");
    });

    it("member 角色改名 → 403 只有组织管理员可以修改名称（组织名 / 空间名都是）", async () => {
      const owner = await register();
      const guest = await register();
      const cookie = await mintSession({
        email: guest.email,
        organizationId: owner.info.organization.id,
        role: "member",
      });
      expect((await overview(cookie).expect(200)).body.role).toBe("member");
      const space = await renameSpace(cookie, owner.info.space.id, "成员改的").expect(403);
      expect(space.body.error.message).toBe("只有组织管理员可以修改名称");
      const org = await renameOrganization(cookie, "成员改的").expect(403);
      expect(org.body.error.message).toBe("只有组织管理员可以修改名称");
      expect((await overview(owner.cookie).expect(200)).body).toMatchObject({
        organization: { name: `${owner.email.slice(0, owner.email.indexOf("@"))} 的组织` },
        spaces: [{ name: "默认空间" }],
      });
    });
  });

  describe("创建第二个空间", () => {
    it("POST /api/spaces → 409 SPACE_LIMIT_REACHED「0.0.1 每个组织只能有一个空间」；列表仍是 1 个", async () => {
      const { cookie } = await register();
      const res = await http()
        .post("/api/spaces")
        .set("Cookie", cookie)
        .send({ name: "第二个空间" })
        .expect(409);
      expect(res.body.error).toMatchObject({
        code: "SPACE_LIMIT_REACHED",
        message: SPACE_LIMIT_MESSAGE,
      });
      expect(SPACE_LIMIT_MESSAGE).toBe("0.0.1 每个组织只能有一个空间");
      const list = await overview(cookie).expect(200);
      expect(list.body.spaces).toHaveLength(1);
      expect(list.body.spaces[0]).toMatchObject({ name: "默认空间", isDefault: true });
    });
  });

  describe("一次性提示", () => {
    it("新用户未看过；PUT → 204；/auth/me 变为已看过；再 PUT 仍 204；换设备（新会话）仍已看过", async () => {
      const { email, cookie, info } = await register();
      expect(info.tips).toEqual({ renameHintSeen: false });
      await http().put("/api/auth/me/tips/rename-hint").set("Cookie", cookie).expect(204);
      expect((await me(cookie).expect(200)).body.tips).toEqual({ renameHintSeen: true });
      await http().put("/api/auth/me/tips/rename-hint").set("Cookie", cookie).expect(204);

      // 同一邮箱再登录一张新会话：状态跟着用户而不是跟着会话
      await http()
        .post("/api/auth/codes")
        .set("X-Forwarded-For", nextIp())
        .send({ email })
        .expect(200);
      const again = await http()
        .post("/api/auth/verify")
        .send({ email, code: await readCode(email) })
        .expect(200);
      expect(again.body.tips).toEqual({ renameHintSeen: true });
      expect(again.body.user.id).toBe(info.user.id);
    });

    it("未登录 PUT → 401", async () => {
      await http().put("/api/auth/me/tips/rename-hint").expect(401);
    });
  });
});

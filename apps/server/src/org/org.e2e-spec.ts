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
import { DbService } from "../db/db.service.js";
import { StorageService } from "../storage/storage.service.js";
import { sanitizeRecipient } from "../mailer/file.mailer.js";
import {
  ALREADY_IN_ORGANIZATION_MESSAGE,
  ALREADY_MEMBER_MESSAGE,
  CANNOT_REMOVE_SELF_MESSAGE,
  LAST_ADMIN_MESSAGE,
  NAME_MAX_LENGTH,
  SPACE_LIMIT_MESSAGE,
} from "./org.service.js";

interface SessionBody {
  user: { id: string; email: string };
  organization: { id: string; name: string } | null;
  space: { id: string; name: string } | null;
}
interface MemberBody {
  id: string;
  status: "pending" | "active";
  email: string;
  userId: string | null;
  role: "admin" | "member";
  createdAt: string;
  joinedAt: string | null;
}

/**
 * 组织 / 空间 / 成员的 HTTP 契约（真实 PostgreSQL + 文件出站）。
 * 每个用例用独立邮箱与 X-Forwarded-For 来源 IP；不 truncate 任何表。
 * AGI-3 起成员态都走真实流程：管理员按邮箱添加 → 对方验证码登录转成成员；不再直接插表。
 */
describe("组织、空间与成员（e2e，真库）", () => {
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

  /** 验证码登录（注册与登录同一个入口）；验证通过后验证码行即删，所以同一邮箱可以立刻再登录。 */
  async function login(email = newEmail()) {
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
      info: res.body as SessionBody & { tips: { renameHintSeen: boolean } } & {
        removedFromOrganizationName: string | null;
      },
    };
  }

  /** 全新邮箱首次登录：没有组织预添加它，所以得到个人组织 + 默认空间（Q15=A）。 */
  const register = () => login();

  const overview = (cookie: string) =>
    http().get("/api/organizations/current").set("Cookie", cookie);
  const myOrganizations = (cookie: string) =>
    http().get("/api/organizations").set("Cookie", cookie);
  const members = (cookie: string) =>
    http().get("/api/organizations/current/members").set("Cookie", cookie);
  const me = (cookie: string) => http().get("/api/auth/me").set("Cookie", cookie);
  const addMember = (cookie: string, email: unknown) =>
    http().post("/api/organizations/current/members").set("Cookie", cookie).send({ email });
  const setRole = (cookie: string, id: string, role: unknown) =>
    http().patch(`/api/organizations/current/members/${id}`).set("Cookie", cookie).send({ role });
  const removeMember = (cookie: string, id: string) =>
    http().delete(`/api/organizations/current/members/${id}`).set("Cookie", cookie);
  const switchSpace = (cookie: string, spaceId: unknown) =>
    http().put("/api/auth/me/space").set("Cookie", cookie).send({ spaceId });
  const renameSpace = (cookie: string, spaceId: string, name: unknown) =>
    http().patch(`/api/spaces/${spaceId}`).set("Cookie", cookie).send({ name });
  const renameOrganization = (cookie: string, name: unknown) =>
    http().patch("/api/organizations/current").set("Cookie", cookie).send({ name });

  async function row(sql: string, params: unknown[]) {
    const result = await db.pool.query(sql, params);
    return result.rows[0] as Record<string, unknown> | undefined;
  }

  /** 管理员添加邮箱 → 对方登录：返回对方会话与待加入行 id。 */
  async function inviteAndJoin(ownerCookie: string) {
    const invited = await addMember(ownerCookie, newEmail()).expect(201);
    const pending = invited.body.member as MemberBody;
    const guest = await login(pending.email);
    return { guest, pendingId: pending.id };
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
          id: info.organization?.id,
          name: `${email.slice(0, email.indexOf("@"))} 的组织`,
        },
        role: "admin",
        spaces: [{ id: info.space?.id, name: "默认空间", isDefault: true, isCurrent: true }],
      });
      expect(res.body.organization.id).toMatch(/^org_[0-9A-Za-z]{16}$/);
      expect(res.body.spaces[0].id).toMatch(/^spc_[0-9A-Za-z]{16}$/);
      // 主键不出接口
      const pk = await row("select id from spaces where public_id = $1", [info.space?.id]);
      expect(JSON.stringify(res.body)).not.toContain(`"${pk?.id}"`);
    });

    it("成员列表只有创建者一行：active、角色 admin、带 mem_/usr_ 对外 id、加入时间是 ISO", async () => {
      const { cookie, email, info } = await register();
      const res = await members(cookie).expect(200);
      expect(res.body.members).toHaveLength(1);
      expect(res.body.members[0]).toMatchObject({
        status: "active",
        email,
        userId: info.user.id,
        role: "admin",
      });
      expect(res.body.members[0].id).toMatch(/^mem_[0-9A-Za-z]{16}$/);
      expect(Number.isNaN(Date.parse(res.body.members[0].joinedAt))).toBe(false);
      expect(Number.isNaN(Date.parse(res.body.members[0].createdAt))).toBe(false);
    });

    it("无会话：组织 / 空间 / 成员接口都 401 请先登录", async () => {
      for (const req of [
        http().get("/api/organizations"),
        http().get("/api/organizations/current"),
        http().get("/api/organizations/current/members"),
        http().post("/api/organizations/current/members").send({ email: "a@example.com" }),
        http()
          .patch("/api/organizations/current/members/mem_7fK3qQ9mZx2PwR5t")
          .send({ role: "admin" }),
        http().delete("/api/organizations/current/members/mem_7fK3qQ9mZx2PwR5t"),
        http().put("/api/auth/me/space").send({ spaceId: "spc_7fK3qQ9mZx2PwR5t" }),
        http().post("/api/organizations").send({}),
        http().patch("/api/organizations/current").send({ name: "x" }),
        http().patch("/api/spaces/spc_7fK3qQ9mZx2PwR5t").send({ name: "x" }),
        http().post("/api/spaces").send({ name: "x" }),
      ]) {
        const res = await req.expect(401);
        expect(res.body.error).toMatchObject({ code: "UNAUTHORIZED", message: "请先登录" });
      }
    });
  });

  describe("添加成员（AGI-3 Q1=A）", () => {
    it("未注册邮箱：201 待加入行（pdm_ 对外 id、role member、joinedAt null），列表置顶；邮箱去空白转小写", async () => {
      const owner = await register();
      const res = await addMember(owner.cookie, "  Chen.Mo@Example.COM ").expect(201);
      expect(res.body.member).toMatchObject({
        status: "pending",
        email: "chen.mo@example.com",
        userId: null,
        role: "member",
        joinedAt: null,
      });
      expect(res.body.member.id).toMatch(/^pdm_[0-9A-Za-z]{16}$/);
      const list = await members(owner.cookie).expect(200);
      expect(list.body.members.map((m: MemberBody) => m.email)).toEqual([
        "chen.mo@example.com",
        owner.email,
      ]);
      const stored = await row(
        "select email from organization_pending_members where public_id = $1",
        [res.body.member.id],
      );
      expect(stored?.email).toBe("chen.mo@example.com");
    });

    it("重复添加：待加入重复 → 409「这个邮箱已是组织成员」，列表不新增行；已是正式成员同样 409", async () => {
      const owner = await register();
      const email = newEmail();
      await addMember(owner.cookie, email).expect(201);
      const again = await addMember(owner.cookie, email).expect(409);
      expect(again.body.error).toMatchObject({
        code: "ALREADY_MEMBER",
        message: ALREADY_MEMBER_MESSAGE,
      });
      expect((await members(owner.cookie).expect(200)).body.members).toHaveLength(2);
      // 对方登录转成正式成员后仍算已在本组织
      await login(email);
      const active = await addMember(owner.cookie, email).expect(409);
      expect(active.body.error.code).toBe("ALREADY_MEMBER");
      expect((await members(owner.cookie).expect(200)).body.members).toHaveLength(2);
    });

    it("「已是成员」只按本组织判断：另一个组织的成员邮箱可以加进本组织", async () => {
      const owner = await register();
      const outsider = await register();
      await addMember(owner.cookie, outsider.email).expect(201);
      const list = await members(owner.cookie).expect(200);
      expect(list.body.members[0]).toMatchObject({ status: "pending", email: outsider.email });
    });

    it("成员（非管理员）添加 → 403「需要组织管理员」；添加自己 → 可以（待加入行）", async () => {
      const owner = await register();
      const { guest } = await inviteAndJoin(owner.cookie);
      const denied = await addMember(guest.cookie, newEmail()).expect(403);
      expect(denied.body.error).toMatchObject({
        code: "FORBIDDEN",
        message: "需要组织管理员",
      });
      await addMember(owner.cookie, owner.email).expect(409);
    });

    it("格式不正确 / 非字符串 / 多余字段 → 400 VALIDATION_ERROR", async () => {
      const { cookie } = await register();
      for (const email of ["nope", "a@b c@example.com", "", 123, { $ne: "x" }]) {
        const res = await addMember(cookie, email).expect(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
      await addMember(cookie, "ok@example.com")
        .send({ email: "ok@example.com", role: "admin" })
        .expect(400);
    });
  });

  describe("对方登录即进入（AGI-3 Q1=A Q3=A）", () => {
    it("被添加的邮箱首次登录：进入添加它的组织与默认空间、角色成员；不建个人组织", async () => {
      const owner = await register();
      const invited = await addMember(owner.cookie, newEmail()).expect(201);
      const guest = await login(invited.body.member.email);
      expect(guest.info.organization?.id).toBe(owner.info.organization?.id);
      expect(guest.info.space?.id).toBe(owner.info.space?.id);
      expect(guest.info.removedFromOrganizationName).toBeNull();
      expect((await overview(guest.cookie).expect(200)).body.role).toBe("member");
      const list = await members(owner.cookie).expect(200);
      expect(list.body.members[0]).toMatchObject({
        id: expect.stringMatching(/^mem_[0-9A-Za-z]{16}$/),
        status: "active",
        email: guest.email,
        userId: guest.info.user.id,
        role: "member",
      });
      expect(list.body.members[0].joinedAt).not.toBeNull();
      // 只属于这一个组织，而且它不是「个人组织」
      const orgs = await myOrganizations(guest.cookie).expect(200);
      expect(orgs.body.organizations).toHaveLength(1);
      expect(orgs.body.organizations[0].name).not.toBe(
        `${guest.email.slice(0, guest.email.indexOf("@"))} 的组织`,
      );
      const pending = await row("select 1 from organization_pending_members where email = $1", [
        guest.email,
      ]);
      expect(pending).toBeUndefined();
    });

    it("再次登录进上次使用的空间；被第二个组织预添加后登录，两个都转成成员，落点是上次使用的空间", async () => {
      const ownerA = await register();
      const ownerB = await register();
      const email = newEmail();
      await addMember(ownerA.cookie, email).expect(201);
      const guest = await login(email);
      // 上次使用的是 A：切到……只有一个空间，用「加入 B 后再登录」验证落点仍是 A
      await addMember(ownerB.cookie, email).expect(201);
      const again = await login(email);
      expect(again.info.organization?.id).toBe(ownerA.info.organization?.id);
      const orgs = await myOrganizations(again.cookie).expect(200);
      expect(orgs.body.organizations.map((o: { name: string }) => o.name)).toEqual([
        ownerA.info.organization?.name,
        ownerB.info.organization?.name,
      ]);
      expect(orgs.body.organizations.map((o: { role: string }) => o.role)).toEqual([
        "member",
        "member",
      ]);
      expect(
        orgs.body.organizations.map(
          (o: { spaces: { isCurrent: boolean }[] }) => o.spaces[0].isCurrent,
        ),
      ).toEqual([true, false]);
      // 两个组织各自的待加入都清掉了
      const left = await db.pool.query(
        "select count(*)::int as n from organization_pending_members where email = $1",
        [email],
      );
      expect(left.rows[0].n).toBe(0);
      expect(guest.cookie).not.toBe(again.cookie);
    });

    it("全新邮箱被两个组织先后预添加、从未登录过：首次登录进最早添加它的组织，另一个也转成成员", async () => {
      const first = await register();
      const second = await register();
      const email = newEmail();
      await addMember(first.cookie, email).expect(201);
      await addMember(second.cookie, email).expect(201);
      const guest = await login(email);
      expect(guest.info.organization?.id).toBe(first.info.organization?.id);
      expect((await myOrganizations(guest.cookie).expect(200)).body.organizations).toHaveLength(2);
    });
  });

  describe("改角色（AGI-3 Q3=A）", () => {
    it("成员设为组织管理员 → 200；对方概览立即是 admin；对方也能把别人设回去", async () => {
      const owner = await register();
      const { guest } = await inviteAndJoin(owner.cookie);
      const memberId = (await members(owner.cookie).expect(200)).body.members.find(
        (m: MemberBody) => m.email === guest.email,
      ).id;
      const res = await setRole(owner.cookie, memberId, "admin").expect(200);
      expect(res.body.member).toMatchObject({ id: memberId, role: "admin", status: "active" });
      expect((await overview(guest.cookie).expect(200)).body.role).toBe("admin");
      const another = await inviteAndJoin(owner.cookie);
      const anotherId = (await members(owner.cookie).expect(200)).body.members.find(
        (m: MemberBody) => m.email === another.guest.email,
      ).id;
      await setRole(guest.cookie, anotherId, "admin").expect(200);
    });

    it("唯一管理员把自己降为成员 → 409「组织至少保留一个管理员」；有两个以上管理员时可以降", async () => {
      const owner = await register();
      const self = (await members(owner.cookie).expect(200)).body.members[0];
      const denied = await setRole(owner.cookie, self.id, "member").expect(409);
      expect(denied.body.error).toMatchObject({ code: "LAST_ADMIN", message: LAST_ADMIN_MESSAGE });
      expect((await overview(owner.cookie).expect(200)).body.role).toBe("admin");
      const { guest } = await inviteAndJoin(owner.cookie);
      const guestId = (await members(owner.cookie).expect(200)).body.members.find(
        (m: MemberBody) => m.email === guest.email,
      ).id;
      await setRole(owner.cookie, guestId, "admin").expect(200);
      await setRole(owner.cookie, self.id, "member").expect(200);
      expect((await overview(owner.cookie).expect(200)).body.role).toBe("member");
      // 现在唯一管理员是对方：对方不能降自己
      const sole = (await members(guest.cookie).expect(200)).body.members.find(
        (m: MemberBody) => m.email === guest.email,
      ).id;
      await setRole(guest.cookie, sole, "member").expect(409);
    });

    it("待加入行改角色 → 200；对方登录后拿到的就是新角色", async () => {
      const owner = await register();
      const invited = await addMember(owner.cookie, newEmail()).expect(201);
      const res = await setRole(owner.cookie, invited.body.member.id, "admin").expect(200);
      expect(res.body.member).toMatchObject({ status: "pending", role: "admin" });
      const guest = await login(invited.body.member.email);
      expect((await overview(guest.cookie).expect(200)).body.role).toBe("admin");
    });

    it("成员改角色 → 403；id 不在本组织 → 404；前缀 / 格式不对 → 400", async () => {
      const owner = await register();
      const outsider = await register();
      const { guest } = await inviteAndJoin(owner.cookie);
      const memberId = (await members(owner.cookie).expect(200)).body.members.find(
        (m: MemberBody) => m.email === guest.email,
      ).id;
      const denied = await setRole(guest.cookie, memberId, "admin").expect(403);
      expect(denied.body.error.message).toBe("需要组织管理员");
      await setRole(outsider.cookie, memberId, "admin").expect(404);
      for (const bad of ["mem_7fK3qQ9mZx2PwR5t", "usr_7fK3qQ9mZx2PwR5t", "1", "mem_short"]) {
        await setRole(owner.cookie, bad, "admin").expect(
          bad === "mem_7fK3qQ9mZx2PwR5t" ? 404 : 400,
        );
      }
      await setRole(owner.cookie, memberId, "owner").expect(400);
      await setRole(owner.cookie, memberId, { $ne: "admin" }).expect(400);
    });
  });

  describe("移除（AGI-3 Q5=A）", () => {
    it("移除成员 → 204：对方旧 Cookie 立即 401、再登录不落回该组织；空间与空间名不变", async () => {
      const owner = await register();
      await renameSpace(owner.cookie, owner.info.space?.id ?? "", "华东销售空间").expect(200);
      const { guest } = await inviteAndJoin(owner.cookie);
      const memberId = (await members(owner.cookie).expect(200)).body.members.find(
        (m: MemberBody) => m.email === guest.email,
      ).id;
      await removeMember(owner.cookie, memberId).expect(204);
      await me(guest.cookie).expect(401);
      const list = await members(owner.cookie).expect(200);
      expect(list.body.members.map((m: MemberBody) => m.email)).toEqual([owner.email]);
      const stored = await row("select name from spaces where public_id = $1", [
        owner.info.space?.id,
      ]);
      expect(stored?.name).toBe("华东销售空间");
      // 对方再登录：一个组织都不剩 → 无组织会话（Q2=A）
      const again = await login(guest.email);
      expect(again.info.organization).toBeNull();
      expect(again.info.space).toBeNull();
      expect(again.info.removedFromOrganizationName).toBe(owner.info.organization?.name ?? null);
      expect((await overview(again.cookie).expect(403)).body.error).toMatchObject({
        code: "NO_ORGANIZATION",
        message: "你已不在任何组织",
      });
    });

    it("移除自己 → 409「不能移除自己。」；移除待加入 → 204 并从列表消失", async () => {
      const owner = await register();
      const self = (await members(owner.cookie).expect(200)).body.members[0];
      const denied = await removeMember(owner.cookie, self.id).expect(409);
      expect(denied.body.error).toMatchObject({
        code: "CANNOT_REMOVE_SELF",
        message: CANNOT_REMOVE_SELF_MESSAGE,
      });
      const invited = await addMember(owner.cookie, newEmail()).expect(201);
      await removeMember(owner.cookie, invited.body.member.id).expect(204);
      expect((await members(owner.cookie).expect(200)).body.members).toHaveLength(1);
      await removeMember(owner.cookie, invited.body.member.id).expect(404);
    });

    it("被移除的人在别的组织的会话不受影响；有别的组织时再登录进那个组织并提示一次", async () => {
      const ownerB = await register();
      const guest = await register(); // 自己的个人组织 A
      await addMember(ownerB.cookie, guest.email).expect(201);
      const joined = await login(guest.email); // 进入 B 之前，上次使用的是 A
      expect(joined.info.organization?.id).toBe(guest.info.organization?.id);
      // 切到 B，让「上次使用的空间」变成 B
      await switchSpace(joined.cookie, ownerB.info.space?.id).expect(200);
      const memberId = (await members(ownerB.cookie).expect(200)).body.members.find(
        (m: MemberBody) => m.email === guest.email,
      ).id;
      await removeMember(ownerB.cookie, memberId).expect(204);
      // A 的旧会话还能用（会话只删 B 的）
      await me(guest.cookie).expect(200);
      const again = await login(guest.email);
      expect(again.info.organization?.id).toBe(guest.info.organization?.id);
      expect(again.info.removedFromOrganizationName).toBe(ownerB.info.organization?.name);
      // 只提示一次：再登录不再带
      const third = await login(guest.email);
      expect(third.info.removedFromOrganizationName).toBeNull();
    });

    it("成员移除 → 403；id 不在本组织 → 404", async () => {
      const owner = await register();
      const outsider = await register();
      const { guest, pendingId } = await inviteAndJoin(owner.cookie);
      const memberId = pendingId.replace(/^pdm_/, "mem_");
      const denied = await removeMember(guest.cookie, memberId).expect(403);
      expect(denied.body.error.message).toBe("需要组织管理员");
      await removeMember(outsider.cookie, memberId).expect(404);
    });
  });

  describe("成员视角（AGI-3 Q4=A Q7=A）", () => {
    it("成员读成员列表 → 403「需要组织管理员」；成员的概览照常可读", async () => {
      const owner = await register();
      const { guest } = await inviteAndJoin(owner.cookie);
      const denied = await members(guest.cookie).expect(403);
      expect(denied.body.error).toMatchObject({ code: "FORBIDDEN", message: "需要组织管理员" });
      expect((await overview(guest.cookie).expect(200)).body.role).toBe("member");
    });
  });

  describe("切换空间与「我加入的组织」（AGI-3 Q5=A Q6=A）", () => {
    it("切到自己是成员的空间 → 200、/me 随之变化、last_space_id 更新；切回原空间也 200", async () => {
      const other = await register();
      const guest = await register(); // 先有自己的个人组织
      await addMember(other.cookie, guest.email).expect(201);
      const joined = await login(guest.email); // 落在上次使用的个人组织
      expect(joined.info.organization?.id).toBe(guest.info.organization?.id);
      const switched = await switchSpace(joined.cookie, other.info.space?.id).expect(200);
      expect(switched.body).toMatchObject({
        user: { id: guest.info.user.id },
        organization: { id: other.info.organization?.id },
        space: { id: other.info.space?.id },
      });
      expect((await me(joined.cookie).expect(200)).body.organization.id).toBe(
        other.info.organization?.id,
      );
      const stored = await row("select last_space_id from users where email = $1", [guest.email]);
      const spacePk = await row("select id from spaces where public_id = $1", [
        other.info.space?.id,
      ]);
      expect(String(stored?.last_space_id)).toBe(String(spacePk?.id));
      await switchSpace(joined.cookie, guest.info.space?.id).expect(200);
      expect((await me(joined.cookie).expect(200)).body.organization.id).toBe(
        guest.info.organization?.id,
      );
    });

    it("不是成员的空间 → 403 NOT_A_MEMBER 并带组织名；不存在 → 404；格式错 → 400", async () => {
      const owner = await register();
      const outsider = await register();
      const denied = await switchSpace(outsider.cookie, owner.info.space?.id).expect(403);
      expect(denied.body.error).toMatchObject({
        code: "NOT_A_MEMBER",
        message: `你已不在「${owner.info.organization?.name}」`,
        details: { organizationName: owner.info.organization?.name },
      });
      await switchSpace(outsider.cookie, "spc_7fK3qQ9mZx2PwR5t").expect(404);
      await switchSpace(outsider.cookie, "usr_7fK3qQ9mZx2PwR5t").expect(400);
      await switchSpace(outsider.cookie, { $ne: "x" }).expect(400);
    });
  });

  describe("一个组织都不剩（AGI-3 Q2=A）", () => {
    /** 注册 → 被另一个组织添加 → 被移除：得到无组织会话。 */
    async function becomeOrgless() {
      const owner = await register();
      const invited = await addMember(owner.cookie, newEmail()).expect(201);
      await login(invited.body.member.email);
      const memberId = (await members(owner.cookie).expect(200)).body.members.find(
        (m: MemberBody) => m.status === "active" && m.email === invited.body.member.email,
      ).id;
      await removeMember(owner.cookie, memberId).expect(204);
      const orgless = await login(invited.body.member.email);
      expect(orgless.info.organization).toBeNull();
      return { orgless, owner };
    }

    it("无组织会话：/me 组织与空间为 null；组织路由 403 NO_ORGANIZATION；退出仍可用", async () => {
      const { orgless } = await becomeOrgless();
      const res = await me(orgless.cookie).expect(200);
      expect(res.body.organization).toBeNull();
      expect(res.body.space).toBeNull();
      for (const req of [
        http().get("/api/organizations/current"),
        http().get("/api/organizations"),
        http().get("/api/organizations/current/members"),
        http().patch("/api/organizations/current").send({ name: "x" }),
      ]) {
        const denied = await req.set("Cookie", orgless.cookie).expect(403);
        expect(denied.body.error).toMatchObject({
          code: "NO_ORGANIZATION",
          message: "你已不在任何组织",
        });
      }
      await http().post("/api/auth/logout").set("Cookie", orgless.cookie).expect(204);
    });

    it("创建组织 → 201：个人组织 + 默认空间 + 管理员，会话绑进去；再创建 → 409", async () => {
      const { orgless } = await becomeOrgless();
      const created = await http()
        .post("/api/organizations")
        .set("Cookie", orgless.cookie)
        .expect(201);
      const local = orgless.email.slice(0, orgless.email.indexOf("@"));
      expect(created.body).toMatchObject({
        user: { id: orgless.info.user.id },
        organization: { name: `${local} 的组织` },
        space: { name: "默认空间" },
      });
      expect((await me(orgless.cookie).expect(200)).body.organization.id).toBe(
        created.body.organization.id,
      );
      expect((await overview(orgless.cookie).expect(200)).body.role).toBe("admin");
      const again = await http()
        .post("/api/organizations")
        .set("Cookie", orgless.cookie)
        .expect(409);
      expect(again.body.error).toMatchObject({
        code: "ALREADY_IN_ORGANIZATION",
        message: ALREADY_IN_ORGANIZATION_MESSAGE,
      });
    });

    it("已有组织的会话创建组织 → 409", async () => {
      const { cookie } = await register();
      await http().post("/api/organizations").set("Cookie", cookie).expect(409);
    });
  });

  describe("改名", () => {
    it("改空间名 → 200 新名；/auth/me 与概览立即反映；库里 spaces.name 更新", async () => {
      const { cookie, info } = await register();
      const res = await renameSpace(cookie, info.space?.id ?? "", "  华东销售空间  ").expect(200);
      expect(res.body).toEqual({ id: info.space?.id, name: "华东销售空间" });
      expect((await me(cookie).expect(200)).body.space.name).toBe("华东销售空间");
      expect((await overview(cookie).expect(200)).body.spaces[0].name).toBe("华东销售空间");
      const stored = await row("select name from spaces where public_id = $1", [info.space?.id]);
      expect(stored?.name).toBe("华东销售空间");
    });

    it("重名允许、不合并：两个组织都叫「销售团队」各自成立", async () => {
      const a = await register();
      const b = await register();
      await renameOrganization(a.cookie, "销售团队").expect(200);
      await renameOrganization(b.cookie, "销售团队").expect(200);
      const names = await db.pool.query(
        "select count(*)::int as n from organizations where name = '销售团队' and public_id = any($1::text[])",
        [[a.info.organization?.id, b.info.organization?.id]],
      );
      expect(names.rows[0].n).toBe(2);
    });

    it("空名 / 全空白 → 400「空间名不能为空」；超 64 字符 → 400；非字符串 → 400；名字不变", async () => {
      const { cookie, info } = await register();
      for (const name of ["", "   "]) {
        const res = await renameSpace(cookie, info.space?.id ?? "", name).expect(400);
        expect(res.body.error).toMatchObject({
          code: "VALIDATION_ERROR",
          message: "空间名不能为空",
        });
      }
      const tooLong = await renameSpace(
        cookie,
        info.space?.id ?? "",
        "x".repeat(NAME_MAX_LENGTH + 1),
      ).expect(400);
      expect(tooLong.body.error.message).toBe(`空间名最多 ${NAME_MAX_LENGTH} 个字符`);
      await renameSpace(cookie, info.space?.id ?? "", 123).expect(400);
      await renameSpace(cookie, info.space?.id ?? "", { $ne: "x" }).expect(400);
      await renameSpace(cookie, info.space?.id ?? "", "ok")
        .send({ name: "ok", extra: 1 })
        .expect(400);
      expect((await overview(cookie).expect(200)).body.spaces[0].name).toBe("默认空间");
    });

    it("组织名同样：空 → 400「组织名不能为空」；改后 /auth/me 反映", async () => {
      const { cookie, info } = await register();
      const empty = await renameOrganization(cookie, " ").expect(400);
      expect(empty.body.error.message).toBe("组织名不能为空");
      const ok = await renameOrganization(cookie, "林晓的销售团队").expect(200);
      expect(ok.body).toEqual({ id: info.organization?.id, name: "林晓的销售团队" });
      expect((await me(cookie).expect(200)).body.organization.name).toBe("林晓的销售团队");
    });

    it("spaceId 不是 spc_ 对外 id → 400；主键当 id 用 → 400", async () => {
      const { cookie, info } = await register();
      const res = await renameSpace(cookie, "usr_7fK3qQ9mZx2PwR5t", "x").expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      const pk = await row("select id from spaces where public_id = $1", [info.space?.id]);
      await http()
        .patch(`/api/spaces/${pk?.id}`)
        .set("Cookie", cookie)
        .send({ name: "x" })
        .expect(400);
    });

    it("改别家组织的空间 → 404，对方名字不变", async () => {
      const owner = await register();
      const intruder = await register();
      const res = await renameSpace(intruder.cookie, owner.info.space?.id ?? "", "被改了").expect(
        404,
      );
      expect(res.body.error).toMatchObject({ code: "NOT_FOUND" });
      expect((await overview(owner.cookie).expect(200)).body.spaces[0].name).toBe("默认空间");
    });

    it("member 角色改名 → 403 只有组织管理员可以修改名称（组织名 / 空间名都是）", async () => {
      const owner = await register();
      const { guest } = await inviteAndJoin(owner.cookie);
      expect((await overview(guest.cookie).expect(200)).body.role).toBe("member");
      const space = await renameSpace(guest.cookie, owner.info.space?.id ?? "", "成员改的").expect(
        403,
      );
      expect(space.body.error.message).toBe("只有组织管理员可以修改名称");
      const org = await renameOrganization(guest.cookie, "成员改的").expect(403);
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
      const again = await login(email);
      expect(again.info.tips).toEqual({ renameHintSeen: true });
      expect(again.info.user.id).toBe(info.user.id);
    });

    it("未登录 PUT → 401", async () => {
      await http().put("/api/auth/me/tips/rename-hint").expect(401);
    });
  });
});

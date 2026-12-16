import { randomInt, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Logger } from "nestjs-pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../app.module.js";
import { configureApp } from "../app.setup.js";
import { DbService } from "../db/db.service.js";
import { sanitizeRecipient } from "../mailer/file.mailer.js";
import { StorageService } from "../storage/storage.service.js";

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
}
interface CompanyBody {
  id: string;
  name: string;
  domain: string;
  notes: string;
  owner: { id: string; email: string; removed: boolean } | null;
  lastActivityAt: string;
  createdAt: string;
}
interface CompanyRefBody {
  id: string;
  name: string;
  domain: string;
}
interface ContactBody {
  id: string;
  name: string;
  email: string;
  phone: string;
  jobTitle: string;
  company: CompanyRefBody | null;
  createdAt: string;
}

/** 请求体（用例里故意传非法值，所以不约束字段）。 */
type Body = Record<string, unknown>;

/**
 * 响应里任何位置都不能出现这条记录的库内主键——字符串或数字形式都算（docs/adr/0001-public-ids.md）。
 * node-postgres 把 bigint 读成字符串，所以只查带引号的形式会漏掉被序列化成 JSON 数字的泄漏。
 */
function leaksPrimaryKey(value: unknown, pk: string): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => leaksPrimaryKey(item, pk));
  }
  if (value !== null && typeof value === "object") {
    return Object.values(value).some((item) => leaksPrimaryKey(item, pk));
  }
  return value === pk || value === Number(pk);
}

/**
 * 客户档案（公司 / 联系人 / 事件）与成员目录的 HTTP 契约（真实 PostgreSQL + 文件出站）。
 * 每个用例用独立邮箱与 X-Forwarded-For 来源 IP；不 truncate 任何表。
 * 成员态都走真实流程：管理员按邮箱添加 → 对方验证码登录转成成员（AGI-3）。
 */
describe("客户档案：公司与联系人（e2e，真库）", () => {
  let app: INestApplication;
  let db: DbService;
  let outbox: string;

  const nextIp = (): string => `10.${randomInt(0, 256)}.${randomInt(0, 256)}.${randomInt(1, 255)}`;
  const newEmail = (): string => `crm${randomUUID().slice(0, 8)}@example.com`;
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

  /** 验证码登录（注册与登录同一个入口）；全新邮箱得到个人组织 + 默认空间，也就是一个自己的空间。 */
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
      info: res.body as SessionBody,
    };
  }

  const register = () => login();

  /** 管理员添加邮箱 → 对方登录（全新邮箱首次登录进添加它的组织）：返回对方会话。 */
  async function inviteAndJoin(ownerCookie: string) {
    const invited = await session(ownerCookie).addMember(newEmail()).expect(201);
    const email = invited.body.member.email as string;
    return { guest: await login(email), email };
  }

  /** 带会话的请求；路径里的 id 一律是对外 id。 */
  const session = (cookie: string) => {
    const get = (path: string) => http().get(path).set("Cookie", cookie);
    const del = (path: string) => http().delete(path).set("Cookie", cookie);
    const send = (method: "post" | "patch", path: string, body: Body) =>
      (method === "post" ? http().post(path) : http().patch(path)).set("Cookie", cookie).send(body);
    return {
      overview: () => get("/api/organizations/current"),
      people: () => get("/api/organizations/current/people"),
      members: () => get("/api/organizations/current/members"),
      addMember: (email: string) => send("post", "/api/organizations/current/members", { email }),
      removeMember: (id: string) => del(`/api/organizations/current/members/${id}`),
      companies: (q?: string) => {
        const list = get("/api/companies");
        return q === undefined ? list : list.query({ q });
      },
      duplicates: (query: Record<string, string>) => get("/api/companies/duplicates").query(query),
      getCompany: (id: string) => get(`/api/companies/${id}`),
      createCompany: (body: Body) => send("post", "/api/companies", body),
      patchCompany: (id: string, body: Body) => send("patch", `/api/companies/${id}`, body),
      deleteCompany: (id: string) => del(`/api/companies/${id}`),
      contacts: (query: Record<string, string>) => get("/api/contacts").query(query),
      getContact: (id: string) => get(`/api/contacts/${id}`),
      createContact: (body: Body) => send("post", "/api/contacts", body),
      patchContact: (id: string, body: Body) => send("patch", `/api/contacts/${id}`, body),
      deleteContact: (id: string) => del(`/api/contacts/${id}`),
    };
  };

  async function one(sql: string, params: unknown[]) {
    const result = await db.pool.query(sql, params);
    return result.rows[0] as Record<string, unknown> | undefined;
  }

  /**
   * 公司的「最近活动时间」与它最新一条事件。in_sync 由 SQL 直接比对（微秒级），
   * 时间另给 JS Date 用来比先后。
   */
  async function activityState(companyId: string) {
    const row = await one(
      `select c.last_activity_at,
              (c.last_activity_at = (select max(a.occurred_at) from activities a where a.company_id = c.id)) as in_sync,
              (select count(*)::int from activities a where a.company_id = c.id) as event_count
         from companies c where c.public_id = $1`,
      [companyId],
    );
    return row as unknown as {
      last_activity_at: Date;
      in_sync: boolean | null;
      event_count: number;
    };
  }

  /** 挂在这家公司上的全部事件，按写入先后。 */
  async function companyEvents(companyId: string) {
    const result = await db.pool.query(
      `select a.action,
              a.contact_id is not null as on_contact,
              a.changes,
              a.source,
              u.public_id as actor_id
         from activities a
         join companies c on c.id = a.company_id
         left join users u on u.id = a.actor_user_id
        where c.public_id = $1
        order by a.id`,
      [companyId],
    );
    return result.rows as {
      action: string;
      on_contact: boolean;
      changes: unknown;
      source: string;
      actor_id: string | null;
    }[];
  }

  /** 上一次写入之后至少再过 1 毫秒：last_activity_at 是毫秒精度，连续写入要分得出先后。 */
  async function advanceClock(previous: string | Date) {
    const target = (typeof previous === "string" ? Date.parse(previous) : previous.getTime()) + 1;
    while (Date.now() <= target) {
      await sleep(1);
    }
  }

  const companyIds = (res: request.Response) =>
    (res.body.companies as CompanyBody[]).map((company) => company.id);
  const contactIds = (res: request.Response) =>
    (res.body.contacts as ContactBody[]).map((contact) => contact.id);
  const companyOf = (res: request.Response) => res.body.company as CompanyBody;
  const contactOf = (res: request.Response) => res.body.contact as ContactBody;
  const NOT_FOUND = { code: "NOT_FOUND", message: "请求的资源不存在" };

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

  describe("无会话", () => {
    it("客户 / 联系人 / 成员目录接口都 401 请先登录；DELETE 也是先 401（先认证，才轮到恒 405）", async () => {
      const companyId = "cmp_7fK3qQ9mZx2PwR5t";
      const contactId = "ctc_7fK3qQ9mZx2PwR5t";
      for (const req of [
        http().get("/api/companies"),
        http().get("/api/companies/duplicates"),
        http().post("/api/companies").send({ name: "x" }),
        http().get(`/api/companies/${companyId}`),
        http().patch(`/api/companies/${companyId}`).send({ name: "x" }),
        http().delete(`/api/companies/${companyId}`),
        http().get("/api/contacts"),
        http().post("/api/contacts").send({ name: "x" }),
        http().get(`/api/contacts/${contactId}`),
        http().patch(`/api/contacts/${contactId}`).send({ name: "x" }),
        http().delete(`/api/contacts/${contactId}`),
        http().get("/api/organizations/current/people"),
      ]) {
        const res = await req.expect(401);
        expect(res.body.error).toMatchObject({ code: "UNAUTHORIZED", message: "请先登录" });
      }
    });
  });

  describe("新建公司（只需名称）", () => {
    it("只填名称 → 201：owner 是创建人（removed:false）、lastActivityAt 有值；列表出现；id 是 cmp_ 前缀，响应里没有数字主键", async () => {
      const { cookie, email, info } = await register();
      const res = await session(cookie).createCompany({ name: "  星河智造  " }).expect(201);
      expect(res.body).toEqual({
        company: {
          id: expect.stringMatching(/^cmp_[0-9A-Za-z]{16}$/),
          name: "星河智造",
          domain: "",
          notes: "",
          owner: { id: info.user.id, email, removed: false },
          lastActivityAt: expect.any(String),
          createdAt: expect.any(String),
        },
      });
      expect(Number.isNaN(Date.parse(res.body.company.lastActivityAt))).toBe(false);
      expect(Number.isNaN(Date.parse(res.body.company.createdAt))).toBe(false);
      // 主键不出接口
      const pk = await one("select id from companies where public_id = $1", [res.body.company.id]);
      expect(leaksPrimaryKey(res.body, String(pk?.id))).toBe(false);
      const list = await session(cookie).companies().expect(200);
      expect(list.body).toEqual({ companies: [res.body.company] });
      expect((await session(cookie).getCompany(res.body.company.id).expect(200)).body).toEqual({
        company: res.body.company,
      });
      // 创建事件与 last_activity_at 同一个时间
      const state = await activityState(res.body.company.id);
      expect(state).toMatchObject({ in_sync: true, event_count: 1 });
      expect(state.last_activity_at.getTime()).toBe(Date.parse(res.body.company.lastActivityAt));
    });

    it("域名规范化后入库（ACME.com、带协议和路径都存成小写主机名）；备注原样不 trim；负责人缺省是自己", async () => {
      const { cookie, info } = await register();
      const api = session(cookie);
      const cases: [string, string][] = [
        ["ACME.com", "acme.com"],
        ["HTTPS://Example.com/products?id=1#top", "example.com"],
        ["  acme.cn/  ", "acme.cn"],
      ];
      for (const [domain, expected] of cases) {
        const res = await api
          .createCompany({
            name: "星河智造",
            domain,
            notes: "  保留首尾空白  ",
            ownerUserId: info.user.id,
          })
          .expect(201);
        expect(res.body.company).toMatchObject({
          domain: expected,
          notes: "  保留首尾空白  ",
          owner: { id: info.user.id, removed: false },
        });
      }
      const stored = await one(
        "select array_agg(domain order by id) as domains from companies where space_id = (select id from spaces where public_id = $1)",
        [info.space?.id],
      );
      expect(stored?.domains).toEqual(["acme.com", "example.com", "acme.cn"]);
    });

    it("名称与域名规则：空名 / 全空白 / 超长 → 400「公司名称不能为空」「公司名称最多 64 个字符」；坏域名 → 400「域名格式不正确，例如 example.com」；备注超长 → 400；非字符串 / 多余字段 → 400", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const ruleErrors: [Body, string][] = [
        [{ name: "" }, "公司名称不能为空"],
        [{ name: " \t " }, "公司名称不能为空"],
        [{ name: "字".repeat(65) }, "公司名称最多 64 个字符"],
        [{ name: "x", domain: "not a domain" }, "域名格式不正确，例如 example.com"],
        [{ name: "x", domain: "https://" }, "域名格式不正确，例如 example.com"],
        [{ name: "x", domain: "-example.com" }, "域名格式不正确，例如 example.com"],
        [{ name: "x", domain: "example.com:8080" }, "域名格式不正确，例如 example.com"],
        [
          {
            name: "x",
            domain: `${"a".repeat(64)}.${"b".repeat(64)}.${"c".repeat(64)}.${"d".repeat(64)}.com`,
          },
          "域名格式不正确，例如 example.com",
        ],
        [{ name: "x", notes: "n".repeat(2001) }, "备注最多 2000 个字符"],
      ];
      for (const [body, message] of ruleErrors) {
        const res = await api.createCompany(body).expect(400);
        expect(res.body.error).toMatchObject({ code: "VALIDATION_ERROR", message });
      }
      for (const body of [
        {},
        { name: 123 },
        { name: "x", domain: null },
        { name: "x", extra: 1 },
      ]) {
        const res = await api.createCompany(body).expect(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
      // 边界：正好 64 个字符、正好 2000 个字符可以通过
      await api.createCompany({ name: "x".repeat(64), notes: "n".repeat(2000) }).expect(201);
      // 一个都没建出来（除了边界那一家）
      expect(await companyIds(await api.companies().expect(200))).toHaveLength(1);
    });

    it("负责人必须是本组织正式成员：别的组织的用户 / 已添加但还没登录的人 → 400 OWNER_NOT_MEMBER；登录进来后 → 201", async () => {
      const owner = await register();
      const outsider = await register();
      const api = session(owner.cookie);
      const denied = await api
        .createCompany({ name: "星河智造", ownerUserId: outsider.info.user.id })
        .expect(400);
      expect(denied.body.error).toEqual({
        code: "OWNER_NOT_MEMBER",
        message: "负责人必须是当前空间的成员",
        requestId: expect.any(String),
        details: null,
      });
      // 管理员把 outsider 加成待加入：还没登录，不算正式成员
      await api.addMember(outsider.email).expect(201);
      await api.createCompany({ name: "星河智造", ownerUserId: outsider.info.user.id }).expect(400);
      expect(await companyIds(await api.companies().expect(200))).toHaveLength(0);
      // outsider 登录即转成正式成员
      await login(outsider.email);
      const ok = await api
        .createCompany({ name: "星河智造", ownerUserId: outsider.info.user.id })
        .expect(201);
      expect(ok.body.company.owner).toEqual({
        id: outsider.info.user.id,
        email: outsider.email,
        removed: false,
      });
    });
  });

  describe("客户列表", () => {
    it("q：不分大小写子串；% _ \\ 按字面匹配不当通配；空串与全空白 = 全量；库内排序 name, id（同名按创建先后）", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const names = [
        "Zeta",
        "Alpha",
        "Alpha",
        "星河智造",
        "100% 信任",
        "a_b 测试",
        "Acme 物流",
        "ACME 工业",
        "back\\slash",
      ];
      const created: CompanyBody[] = [];
      for (const name of names) {
        created.push(companyOf(await api.createCompany({ name }).expect(201)));
      }
      const all = await api.companies().expect(200);
      expect(companyIds(all)).toHaveLength(names.length);
      expect(companyIds(await api.companies("").expect(200))).toEqual(companyIds(all));
      expect(companyIds(await api.companies("   ").expect(200))).toEqual(companyIds(all));
      // 排序 name, id：同名的两家相邻，先建的在前
      const ids = companyIds(all);
      const first = ids.indexOf(created[1].id);
      expect(first).toBeGreaterThan(-1);
      expect(ids[first + 1]).toBe(created[2].id);
      // 不分大小写
      const search = async (q: string) => companyIds(await api.companies(q).expect(200));
      expect(await search("acme")).toEqual(
        ids.filter((id) => id === created[6].id || id === created[7].id),
      );
      expect(await search("ACME")).toEqual(await search("acme"));
      expect(await search(" 星河 ")).toEqual([created[3].id]);
      // % _ \ 是字面字符：只匹配名字里真有这个字符的
      expect(await search("%")).toEqual([created[4].id]);
      expect(await search("_")).toEqual([created[5].id]);
      expect(await search("\\")).toEqual([created[8].id]);
      expect(await search("\\%")).toEqual([]);
      // 入参校验
      expect((await api.companies("x".repeat(65)).expect(400)).body.error.code).toBe(
        "VALIDATION_ERROR",
      );
      const array = await http()
        .get("/api/companies")
        .set("Cookie", cookie)
        .query({ q: ["a", "b"] })
        .expect(400);
      expect(array.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("duplicates：名称完全相同才命中（区分大小写，多一个字不命中）；域名只差大小写命中；缺参数 / 空白 → 空数组", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const xinghe = companyOf(
        await api.createCompany({ name: "星河智造", domain: "xinghe.example.com" }).expect(201),
      );
      const jia = companyOf(
        await api.createCompany({ name: "星河智造家", domain: "XINGHE.example.com" }).expect(201),
      );
      await api.createCompany({ name: "Acme", domain: "acme.com" }).expect(201);
      const ref = (company: CompanyBody): CompanyRefBody => ({
        id: company.id,
        name: company.name,
        domain: company.domain,
      });
      // 名称：trim 后完全相同；多一个字不命中；区分大小写
      const byName = await api.duplicates({ name: " 星河智造 " }).expect(200);
      expect(byName.body).toEqual({ byName: [ref(xinghe)], byDomain: [] });
      expect((await api.duplicates({ name: "星河智造家" }).expect(200)).body.byName).toEqual([
        ref(jia),
      ]);
      expect((await api.duplicates({ name: "星河智造家们" }).expect(200)).body.byName).toEqual([]);
      expect((await api.duplicates({ name: "星河 智造" }).expect(200)).body.byName).toEqual([]);
      expect((await api.duplicates({ name: "ACME" }).expect(200)).body.byName).toEqual([]);
      // 域名：trim + 小写后完全相同；只提示，不拦
      const byDomain = await api.duplicates({ domain: "Xinghe.Example.COM" }).expect(200);
      expect(byDomain.body).toEqual({ byName: [], byDomain: [ref(xinghe), ref(jia)] });
      expect(
        (await api.duplicates({ domain: "https://xinghe.example.com" }).expect(200)).body.byDomain,
      ).toEqual([]);
      // 缺参数 / 空白 → 空数组；超长 → 400
      expect((await api.duplicates({}).expect(200)).body).toEqual({ byName: [], byDomain: [] });
      expect((await api.duplicates({ name: "  ", domain: "" }).expect(200)).body).toEqual({
        byName: [],
        byDomain: [],
      });
      expect((await api.duplicates({ domain: "x".repeat(254) }).expect(400)).body.error.code).toBe(
        "VALIDATION_ERROR",
      );
      expect((await api.duplicates({ name: "x".repeat(65) }).expect(400)).body.error.code).toBe(
        "VALIDATION_ERROR",
      );
    });
  });

  describe("改公司", () => {
    it("PATCH 名称 / 域名 / 负责人 / 备注 → 200 并落库；写一条 updated 事件（changes 逐字段 from → to）并刷新 last_activity_at", async () => {
      const owner = await register();
      const api = session(owner.cookie);
      const { guest } = await inviteAndJoin(owner.cookie);
      const company = companyOf(await api.createCompany({ name: "星河智造" }).expect(201));
      const before = await activityState(company.id);
      await advanceClock(company.lastActivityAt);
      const res = await api
        .patchCompany(company.id, {
          name: " 星河智造集团 ",
          domain: "HTTPS://Xinghe.example.com/home",
          ownerUserId: guest.info.user.id,
          notes: "华东区重点客户",
        })
        .expect(200);
      expect(res.body.company).toEqual({
        id: company.id,
        name: "星河智造集团",
        domain: "xinghe.example.com",
        notes: "华东区重点客户",
        owner: { id: guest.info.user.id, email: guest.email, removed: false },
        lastActivityAt: expect.any(String),
        createdAt: company.createdAt,
      });
      expect(Date.parse(res.body.company.lastActivityAt)).toBeGreaterThan(
        before.last_activity_at.getTime(),
      );
      expect(companyOf(await api.getCompany(company.id).expect(200))).toEqual(res.body.company);
      const events = await companyEvents(company.id);
      expect(events).toHaveLength(2);
      expect(events[1]).toMatchObject({
        action: "updated",
        on_contact: false,
        source: "user",
        actor_id: owner.info.user.id,
        changes: [
          { field: "name", from: "星河智造", to: "星河智造集团" },
          { field: "domain", from: "", to: "xinghe.example.com" },
          { field: "owner", from: owner.info.user.id, to: guest.info.user.id },
          { field: "notes", from: "", to: "华东区重点客户" },
        ],
      });
      expect(await activityState(company.id)).toMatchObject({ in_sync: true, event_count: 2 });
    });

    it("空名 / 超长 / 坏域名 / 备注超长 → 400 并给出对应文案；非成员负责人 → 400 OWNER_NOT_MEMBER；空 body → 400；公司不变、不写事件", async () => {
      const owner = await register();
      const outsider = await register();
      const api = session(owner.cookie);
      const company = companyOf(
        await api
          .createCompany({ name: "星河智造", domain: "xinghe.example.com", notes: "原备注" })
          .expect(201),
      );
      const ruleErrors: [Body, string, string][] = [
        [{ name: "" }, "VALIDATION_ERROR", "公司名称不能为空"],
        [{ name: "   " }, "VALIDATION_ERROR", "公司名称不能为空"],
        [{ name: "字".repeat(65) }, "VALIDATION_ERROR", "公司名称最多 64 个字符"],
        [{ domain: "not a domain" }, "VALIDATION_ERROR", "域名格式不正确，例如 example.com"],
        [{ domain: "http://" }, "VALIDATION_ERROR", "域名格式不正确，例如 example.com"],
        [{ notes: "n".repeat(2001) }, "VALIDATION_ERROR", "备注最多 2000 个字符"],
        [{ ownerUserId: outsider.info.user.id }, "OWNER_NOT_MEMBER", "负责人必须是当前空间的成员"],
      ];
      for (const [body, code, message] of ruleErrors) {
        const res = await api.patchCompany(company.id, body).expect(400);
        expect(res.body.error).toMatchObject({ code, message });
      }
      // 类型层面的 400：ownerUserId 不是 usr_ 对外 id、字段不是字符串、传了 null、多余字段
      for (const body of [
        { ownerUserId: company.id },
        { ownerUserId: null },
        { name: 123 },
        { domain: null },
        { notes: null },
        { extra: "x" },
      ]) {
        const res = await api.patchCompany(company.id, body).expect(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
      const empty = await api.patchCompany(company.id, {}).expect(400);
      expect(empty.body.error).toMatchObject({
        code: "VALIDATION_ERROR",
        message: "至少提供一项要修改的字段",
      });
      // 公司原样，只有创建那一条事件
      expect(companyOf(await api.getCompany(company.id).expect(200))).toEqual(company);
      expect(await activityState(company.id)).toMatchObject({ in_sync: true, event_count: 1 });
    });

    it("域名可以清空（空串）；名称 / 域名 id 格式不对 → 400；不在本空间的 id → 404", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const company = companyOf(
        await api.createCompany({ name: "星河智造", domain: "xinghe.example.com" }).expect(201),
      );
      const cleared = companyOf(await api.patchCompany(company.id, { domain: "" }).expect(200));
      expect(cleared).toMatchObject({ id: company.id, domain: "" });
      for (const bad of ["ctc_7fK3qQ9mZx2PwR5t", "usr_7fK3qQ9mZx2PwR5t", "1", "cmp_short"]) {
        await api.getCompany(bad).expect(400);
        await api.patchCompany(bad, { name: "x" }).expect(400);
      }
      const pk = await one("select id from companies where public_id = $1", [company.id]);
      await api.patchCompany(String(pk?.id), { name: "x" }).expect(400);
      const missing = await api.patchCompany("cmp_7fK3qQ9mZx2PwR5t", { name: "x" }).expect(404);
      expect(missing.body.error).toMatchObject(NOT_FOUND);
    });

    it("无变化 PATCH（与现值相同 / 规范化后相同 / 负责人没变）→ 200 与 GET 相同，不新增 activities 行，last_activity_at 不变", async () => {
      const { cookie, info } = await register();
      const api = session(cookie);
      const company = companyOf(
        await api
          .createCompany({ name: "星河智造", domain: "xinghe.example.com", notes: "备注" })
          .expect(201),
      );
      const before = await activityState(company.id);
      // 先让时钟走过创建那一刻：时间没变不是因为落在同一毫秒
      await advanceClock(company.lastActivityAt);
      for (const body of [
        { name: " 星河智造 " },
        { domain: "XINGHE.example.com" },
        { notes: "备注" },
        { ownerUserId: info.user.id },
        {
          name: "星河智造",
          domain: "xinghe.example.com",
          notes: "备注",
          ownerUserId: info.user.id,
        },
      ]) {
        const res = await api.patchCompany(company.id, body).expect(200);
        expect(res.body.company).toEqual(company);
      }
      const after = await activityState(company.id);
      expect(after).toMatchObject({ in_sync: true, event_count: 1 });
      expect(after.last_activity_at.getTime()).toBe(before.last_activity_at.getTime());
    });
  });

  describe("删除恒被拒绝", () => {
    it("DELETE 公司 → 405 CANNOT_DELETE「客户是核心对象，不能删除。」+ Allow: GET, PATCH；之后 GET 仍在、联系人行数不变；不存在的 id 同样 405", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const company = companyOf(await api.createCompany({ name: "星河智造" }).expect(201));
      await api.createContact({ name: "王芳", companyId: company.id }).expect(201);
      const counts = async () =>
        one(
          `select (select count(*)::int from companies where public_id = $1) as companies,
                  (select count(*)::int from contacts where company_id = (select id from companies where public_id = $1)) as contacts`,
          [company.id],
        );
      const before = await counts();
      const res = await api.deleteCompany(company.id).expect(405);
      expect(res.headers.allow).toBe("GET, PATCH");
      expect(res.body.error).toMatchObject({
        code: "CANNOT_DELETE",
        message: "客户是核心对象，不能删除。",
      });
      expect(await counts()).toEqual(before);
      expect(companyOf(await api.getCompany(company.id).expect(200)).id).toBe(company.id);
      // 恒 405：不查库，所以不存在的 id 也一样（不暴露是否存在）；格式不对才是 400
      const unknown = await api.deleteCompany("cmp_7fK3qQ9mZx2PwR5t").expect(405);
      expect(unknown.body.error.code).toBe("CANNOT_DELETE");
      expect(unknown.headers.allow).toBe("GET, PATCH");
      expect((await api.deleteCompany("ctc_7fK3qQ9mZx2PwR5t").expect(400)).body.error.code).toBe(
        "VALIDATION_ERROR",
      );
    });

    it("DELETE 联系人 → 405 CANNOT_DELETE + Allow: GET, PATCH；之后 GET 仍在", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const contact = contactOf(await api.createContact({ name: "王芳" }).expect(201));
      const res = await api.deleteContact(contact.id).expect(405);
      expect(res.headers.allow).toBe("GET, PATCH");
      expect(res.body.error).toMatchObject({
        code: "CANNOT_DELETE",
        message: "客户是核心对象，不能删除。",
      });
      expect(contactOf(await api.getContact(contact.id).expect(200))).toEqual(contact);
      expect((await api.deleteContact("cmp_7fK3qQ9mZx2PwR5t").expect(400)).body.error.code).toBe(
        "VALIDATION_ERROR",
      );
    });
  });

  describe("联系人", () => {
    it("新建：不选公司 → company:null、其余字段空串；选公司 → 带公司引用；邮箱去空白转小写；id 是 ctc_ 前缀，响应里没有主键", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const company = companyOf(
        await api.createCompany({ name: "星河智造", domain: "xinghe.example.com" }).expect(201),
      );
      await advanceClock(company.lastActivityAt);
      const free = contactOf(await api.createContact({ name: "  王芳  " }).expect(201));
      expect(free).toEqual({
        id: expect.stringMatching(/^ctc_[0-9A-Za-z]{16}$/),
        name: "王芳",
        email: "",
        phone: "",
        jobTitle: "",
        company: null,
        createdAt: expect.any(String),
      });
      expect(contactOf(await api.getContact(free.id).expect(200))).toEqual(free);
      // 不挂公司的联系人：事件没有公司，不碰任何公司的时间
      expect(await activityState(company.id)).toMatchObject({ in_sync: true, event_count: 1 });
      const freeEvent = await one(
        "select a.company_id, a.action from activities a join contacts t on t.id = a.contact_id where t.public_id = $1",
        [free.id],
      );
      expect(freeEvent).toEqual({ company_id: null, action: "created" });

      const attached = contactOf(
        await api
          .createContact({
            name: "李雷",
            email: " Li.Lei@Example.COM ",
            phone: "13800000000",
            jobTitle: "采购总监",
            companyId: company.id,
          })
          .expect(201),
      );
      expect(attached).toEqual({
        id: expect.stringMatching(/^ctc_[0-9A-Za-z]{16}$/),
        name: "李雷",
        email: "li.lei@example.com",
        phone: "13800000000",
        jobTitle: "采购总监",
        company: { id: company.id, name: "星河智造", domain: "xinghe.example.com" },
        createdAt: expect.any(String),
      });
      const pk = await one("select id from contacts where public_id = $1", [attached.id]);
      expect(leaksPrimaryKey(attached, String(pk?.id))).toBe(false);
      // 挂在公司上的联系人：公司时间刷新
      const state = await activityState(company.id);
      expect(state).toMatchObject({ in_sync: true, event_count: 2 });
      expect(state.last_activity_at.getTime()).toBeGreaterThan(Date.parse(company.lastActivityAt));
    });

    it("列表：按 companyId 过滤；按姓名 / 邮箱 / 所属公司名搜索（不分大小写，% 按字面）；companyId 不在本空间 → 404", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const xinghe = companyOf(await api.createCompany({ name: "星河智造" }).expect(201));
      const yunfan = companyOf(await api.createCompany({ name: "云帆物流" }).expect(201));
      const wangfang = contactOf(
        await api.createContact({ name: "王芳", companyId: xinghe.id }).expect(201),
      );
      const lilei = contactOf(
        await api
          .createContact({ name: "李雷", email: "lilei@example.com", companyId: xinghe.id })
          .expect(201),
      );
      const zhangsan = contactOf(
        await api.createContact({ name: "张三", companyId: yunfan.id }).expect(201),
      );
      const zhaoliu = contactOf(
        await api.createContact({ name: "赵六", email: "zhao6@example.com" }).expect(201),
      );
      const baifen = contactOf(await api.createContact({ name: "100% 中介" }).expect(201));
      const twinFirst = contactOf(await api.createContact({ name: "同名" }).expect(201));
      const twinSecond = contactOf(await api.createContact({ name: "同名" }).expect(201));

      const search = async (query: Record<string, string>) =>
        contactIds(await api.contacts(query).expect(200));
      const all = await search({});
      expect(all).toHaveLength(7);
      expect(await search({ q: "" })).toEqual(all);
      // 库内排序 name, id：同名的相邻，先建的在前
      const twinIndex = all.indexOf(twinFirst.id);
      expect(twinIndex).toBeGreaterThan(-1);
      expect(all[twinIndex + 1]).toBe(twinSecond.id);
      expect(await search({ q: "同名" })).toEqual([twinFirst.id, twinSecond.id]);
      // 按公司过滤
      expect((await search({ companyId: xinghe.id })).sort()).toEqual(
        [wangfang.id, lilei.id].sort(),
      );
      expect(await search({ companyId: yunfan.id })).toEqual([zhangsan.id]);
      // 姓名
      expect(await search({ q: "王芳" })).toEqual([wangfang.id]);
      // 邮箱（库里是小写，搜索不分大小写）
      expect(await search({ q: "LILEI@" })).toEqual([lilei.id]);
      // 所属公司名
      expect(await search({ q: "云帆" })).toEqual([zhangsan.id]);
      expect((await search({ q: "星河" })).sort()).toEqual([wangfang.id, lilei.id].sort());
      // % 按字面：只匹配真带 % 的
      expect(await search({ q: "%" })).toEqual([baifen.id]);
      // 过滤 + 搜索叠加
      expect(await search({ companyId: xinghe.id, q: "李" })).toEqual([lilei.id]);
      expect(await search({ companyId: yunfan.id, q: "王芳" })).toEqual([]);
      expect(await search({ q: "zhao6" })).toEqual([zhaoliu.id]);
      // 入参：companyId 格式不对 → 400；不在本空间 → 404
      expect(
        (await api.contacts({ companyId: "ctc_7fK3qQ9mZx2PwR5t" }).expect(400)).body.error.code,
      ).toBe("VALIDATION_ERROR");
      const foreign = await api.contacts({ companyId: "cmp_7fK3qQ9mZx2PwR5t" }).expect(404);
      expect(foreign.body.error).toMatchObject(NOT_FOUND);
    });

    it("改联系人：改所属公司后挂到新公司；companyId:null 改成无公司；邮箱可清空；与 GET 一致", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const xinghe = companyOf(await api.createCompany({ name: "星河智造" }).expect(201));
      const yunfan = companyOf(
        await api.createCompany({ name: "云帆物流", domain: "yunfan.example.com" }).expect(201),
      );
      const contact = contactOf(
        await api
          .createContact({ name: "王芳", email: "wang@example.com", companyId: xinghe.id })
          .expect(201),
      );
      const moved = contactOf(
        await api.patchContact(contact.id, { companyId: yunfan.id }).expect(200),
      );
      expect(moved).toEqual({
        ...contact,
        company: { id: yunfan.id, name: "云帆物流", domain: "yunfan.example.com" },
      });
      expect(contactIds(await api.contacts({ companyId: yunfan.id }).expect(200))).toEqual([
        contact.id,
      ]);
      expect((await api.contacts({ companyId: xinghe.id }).expect(200)).body).toEqual({
        contacts: [],
      });
      const detached = contactOf(
        await api.patchContact(contact.id, { companyId: null, email: "   " }).expect(200),
      );
      expect(detached).toEqual({ ...contact, email: "", company: null });
      expect(contactOf(await api.getContact(contact.id).expect(200))).toEqual(detached);
    });

    it("入参规则：空名 / 超长 / 坏邮箱 / 电话超长 / 职位超长 → 400 并给出对应文案；companyId 不在本空间 → 404；空 body 400；联系人不变、不写事件", async () => {
      const { cookie } = await register();
      const api = session(cookie);
      const company = companyOf(await api.createCompany({ name: "星河智造" }).expect(201));
      const contact = contactOf(
        await api.createContact({ name: "王芳", companyId: company.id }).expect(201),
      );
      const ruleErrors: [Body, string][] = [
        [{ name: "" }, "联系人姓名不能为空"],
        [{ name: "x".repeat(65) }, "联系人姓名最多 64 个字符"],
        [{ email: "a@b" }, "邮箱格式不正确"],
        [{ phone: "1".repeat(33) }, "电话最多 32 个字符"],
        [{ jobTitle: "x".repeat(65) }, "职位最多 64 个字符"],
      ];
      for (const [body, message] of ruleErrors) {
        const res = await api.patchContact(contact.id, body).expect(400);
        expect(res.body.error).toMatchObject({ code: "VALIDATION_ERROR", message });
      }
      // 新建走同一套规则
      const create = await api.createContact({ name: "   " }).expect(400);
      expect(create.body.error.message).toBe("联系人姓名不能为空");
      expect(
        (await api.createContact({ name: "李雷", email: "nope" }).expect(400)).body.error.message,
      ).toBe("邮箱格式不正确");
      // companyId：格式不对 → 400；不在本空间 → 404（新建与修改都是）
      for (const body of [
        { name: "李雷", companyId: "ctc_7fK3qQ9mZx2PwR5t" },
        { name: "李雷", companyId: null },
      ]) {
        expect((await api.createContact(body).expect(400)).body.error.code).toBe(
          "VALIDATION_ERROR",
        );
      }
      expect(
        (await api.createContact({ name: "李雷", companyId: "cmp_7fK3qQ9mZx2PwR5t" }).expect(404))
          .body.error,
      ).toMatchObject(NOT_FOUND);
      expect(
        (await api.patchContact(contact.id, { companyId: "cmp_7fK3qQ9mZx2PwR5t" }).expect(404)).body
          .error,
      ).toMatchObject(NOT_FOUND);
      // 空 body / 多余字段 / 非字符串
      const empty = await api.patchContact(contact.id, {}).expect(400);
      expect(empty.body.error.message).toBe("至少提供一项要修改的字段");
      for (const body of [{ extra: "x" }, { name: 123 }, { email: null }, { phone: null }]) {
        expect((await api.patchContact(contact.id, body).expect(400)).body.error.code).toBe(
          "VALIDATION_ERROR",
        );
      }
      // 联系人原样，公司还是只有创建 + 挂联系人两条事件
      expect(contactOf(await api.getContact(contact.id).expect(200))).toEqual(contact);
      expect(await activityState(company.id)).toMatchObject({ in_sync: true, event_count: 2 });
      // 边界：正好 32 / 64 个字符可以通过
      await api
        .patchContact(contact.id, { phone: "1".repeat(32), jobTitle: "x".repeat(64) })
        .expect(200);
    });
  });

  describe("跨空间与成员视角", () => {
    it("别的空间看不到也改不了：列表为空、GET / PATCH 404、companyId 过滤 404、duplicates 不返回；同组织的成员看得到也能建", async () => {
      const owner = await register();
      const outsider = await register();
      const a = session(owner.cookie);
      const xinghe = companyOf(
        await a.createCompany({ name: "星河智造", domain: "xinghe.example.com" }).expect(201),
      );
      const contact = contactOf(
        await a.createContact({ name: "王芳", companyId: xinghe.id }).expect(201),
      );
      // 建联系人会刷新公司的最近活动时间：以建完之后的读数作为「原样」的基准
      const company = companyOf(await a.getCompany(xinghe.id).expect(200));
      const b = session(outsider.cookie);
      expect((await b.companies().expect(200)).body).toEqual({ companies: [] });
      expect((await b.companies("星河").expect(200)).body).toEqual({ companies: [] });
      expect((await b.contacts({}).expect(200)).body).toEqual({ contacts: [] });
      expect(
        (await b.duplicates({ name: "星河智造", domain: "xinghe.example.com" }).expect(200)).body,
      ).toEqual({ byName: [], byDomain: [] });
      for (const res of [
        await b.getCompany(company.id).expect(404),
        await b.patchCompany(company.id, { name: "被改了" }).expect(404),
        await b.contacts({ companyId: company.id }).expect(404),
        await b.createContact({ name: "李雷", companyId: company.id }).expect(404),
        await b.getContact(contact.id).expect(404),
        await b.patchContact(contact.id, { name: "被改了" }).expect(404),
        await b.patchContact(contact.id, { companyId: company.id }).expect(404),
      ]) {
        expect(res.body.error).toMatchObject(NOT_FOUND);
      }
      // 别家空间的人不能当自己公司的负责人
      const denied = await b
        .createCompany({ name: "李雷的公司", ownerUserId: owner.info.user.id })
        .expect(400);
      expect(denied.body.error.code).toBe("OWNER_NOT_MEMBER");
      // 跨空间的 DELETE 仍是恒 405，不是 404
      expect((await b.deleteCompany(company.id).expect(405)).body.error.code).toBe("CANNOT_DELETE");
      expect((await b.deleteContact(contact.id).expect(405)).body.error.code).toBe("CANNOT_DELETE");
      // A 的数据原样，B 的空间里什么都没多出来
      expect(companyOf(await a.getCompany(company.id).expect(200))).toEqual(company);
      expect(contactOf(await a.getContact(contact.id).expect(200))).toEqual(contact);
      expect((await b.companies().expect(200)).body.companies).toHaveLength(0);
      expect((await b.contacts({}).expect(200)).body.contacts).toHaveLength(0);

      // 同一个组织的成员（非管理员）：看得到，也能建公司并选同事当负责人
      const { guest } = await inviteAndJoin(owner.cookie);
      const member = session(guest.cookie);
      expect((await member.overview().expect(200)).body.role).toBe("member");
      expect(companyIds(await member.companies().expect(200))).toEqual([company.id]);
      const created = member
        .createCompany({ name: "成员建的公司", ownerUserId: owner.info.user.id })
        .expect(201);
      expect(companyOf(await created).owner).toEqual({
        id: owner.info.user.id,
        email: owner.email,
        removed: false,
      });
      expect(companyIds(await a.companies().expect(200))).toHaveLength(2);
    });

    it("负责人被移出组织（添加 → 登录 → 移除）：公司仍在、owner.removed = true；可改派给在职成员；再把他设回负责人 → 400", async () => {
      const owner = await register();
      const api = session(owner.cookie);
      const { guest } = await inviteAndJoin(owner.cookie);
      const company = companyOf(
        await api.createCompany({ name: "星河智造", ownerUserId: guest.info.user.id }).expect(201),
      );
      expect(company.owner).toEqual({ id: guest.info.user.id, email: guest.email, removed: false });
      const memberId = (await api.members().expect(200)).body.members.find(
        (member: MemberBody) => member.email === guest.email,
      ).id;
      await api.removeMember(memberId).expect(204);
      // 列表与详情：公司还在，负责人标成已移出
      const listed = companyIds(await api.companies().expect(200));
      expect(listed).toEqual([company.id]);
      const got = companyOf(await api.getCompany(company.id).expect(200));
      expect(got.owner).toEqual({ id: guest.info.user.id, email: guest.email, removed: true });
      expect(got.name).toBe("星河智造");
      // 成员目录里也没有他了
      expect(
        (await api.people().expect(200)).body.people.map((person: { id: string }) => person.id),
      ).toEqual([owner.info.user.id]);
      // 改派给在职成员
      const reassigned = companyOf(
        await api.patchCompany(company.id, { ownerUserId: owner.info.user.id }).expect(200),
      );
      expect(reassigned.owner).toEqual({
        id: owner.info.user.id,
        email: owner.email,
        removed: false,
      });
      // 已移出的人不能再当负责人
      const again = await api
        .patchCompany(company.id, { ownerUserId: guest.info.user.id })
        .expect(400);
      expect(again.body.error).toMatchObject({
        code: "OWNER_NOT_MEMBER",
        message: "负责人必须是当前空间的成员",
      });
      // 事件：owner 从 guest 改成 owner（存的是对外 id）
      const events = await companyEvents(company.id);
      expect(events.at(-1)?.changes).toEqual([
        { field: "owner", from: guest.info.user.id, to: owner.info.user.id },
      ]);
      expect(await activityState(company.id)).toMatchObject({ in_sync: true, event_count: 2 });
    });
  });

  describe("事件与最近活动时间", () => {
    it("建公司 / 改备注 / 建联系人 / 改联系人后 last_activity_at 都等于该公司最新事件时间且每次都变；联系人换公司后事件挂在新公司", async () => {
      const { cookie, info } = await register();
      const api = session(cookie);
      // 1. 建公司：created 事件，时间就是 last_activity_at
      const a = companyOf(await api.createCompany({ name: "星河智造" }).expect(201));
      let state = await activityState(a.id);
      expect(state).toMatchObject({ in_sync: true, event_count: 1 });
      expect(state.last_activity_at.getTime()).toBe(Date.parse(a.lastActivityAt));
      expect(await companyEvents(a.id)).toEqual([
        {
          action: "created",
          on_contact: false,
          changes: null,
          source: "user",
          actor_id: info.user.id,
        },
      ]);
      // 2. 改备注
      await advanceClock(a.lastActivityAt);
      const b = companyOf(await api.patchCompany(a.id, { notes: "第一条备注" }).expect(200));
      state = await activityState(a.id);
      expect(state).toMatchObject({ in_sync: true, event_count: 2 });
      expect(state.last_activity_at.getTime()).toBe(Date.parse(b.lastActivityAt));
      expect((await companyEvents(a.id))[1]).toMatchObject({
        action: "updated",
        changes: [{ field: "notes", from: "", to: "第一条备注" }],
      });
      // 3. 建联系人（挂在这家公司）：公司时间跟着变
      await advanceClock(b.lastActivityAt);
      const wangfang = contactOf(
        await api.createContact({ name: "王芳", companyId: a.id }).expect(201),
      );
      const a3 = companyOf(await api.getCompany(a.id).expect(200));
      state = await activityState(a.id);
      expect(state).toMatchObject({ in_sync: true, event_count: 3 });
      expect(Date.parse(a3.lastActivityAt)).toBeGreaterThan(Date.parse(b.lastActivityAt));
      expect((await companyEvents(a.id))[2]).toMatchObject({ action: "created", on_contact: true });
      // 4. 改联系人：事件仍挂在公司上
      await advanceClock(a3.lastActivityAt);
      await api.patchContact(wangfang.id, { jobTitle: "采购总监" }).expect(200);
      const a4 = companyOf(await api.getCompany(a.id).expect(200));
      state = await activityState(a.id);
      expect(state).toMatchObject({ in_sync: true, event_count: 4 });
      expect(Date.parse(a4.lastActivityAt)).toBeGreaterThan(Date.parse(a3.lastActivityAt));
      expect((await companyEvents(a.id))[3]).toMatchObject({
        action: "updated",
        on_contact: true,
        changes: [{ field: "jobTitle", from: "", to: "采购总监" }],
      });
      // 5. 换公司：事件挂到新公司并刷新新公司；旧公司的最新事件没变，时间也不变
      const yunfan = companyOf(await api.createCompany({ name: "云帆物流" }).expect(201));
      await advanceClock(a4.lastActivityAt);
      await api.patchContact(wangfang.id, { companyId: yunfan.id }).expect(200);
      const [afterA, afterYunfan] = await Promise.all([
        activityState(a.id),
        activityState(yunfan.id),
      ]);
      expect(afterA).toMatchObject({ in_sync: true, event_count: 4 });
      expect(afterA.last_activity_at.getTime()).toBe(state.last_activity_at.getTime());
      expect(afterYunfan).toMatchObject({ in_sync: true, event_count: 2 });
      expect(
        Date.parse(companyOf(await api.getCompany(yunfan.id).expect(200)).lastActivityAt),
      ).toBeGreaterThan(Date.parse(yunfan.lastActivityAt));
      // 王芳最新的一条事件：挂在云帆物流，记录 company 从星河改成云帆（对外 id）
      const latest = await one(
        `select c.public_id as company_id, a.changes
           from activities a
           join companies c on c.id = a.company_id
           join contacts t on t.id = a.contact_id
          where t.public_id = $1
          order by a.occurred_at desc, a.id desc
          limit 1`,
        [wangfang.id],
      );
      expect(latest).toEqual({
        company_id: yunfan.id,
        changes: [{ field: "company", from: a.id, to: yunfan.id }],
      });
      // 6. 无变化（公司没换、姓名 trim 后相同）：不写事件、时间不变
      await advanceClock(afterYunfan.last_activity_at);
      await api.patchContact(wangfang.id, { companyId: yunfan.id, name: " 王芳 " }).expect(200);
      const untouched = await activityState(yunfan.id);
      expect(untouched).toMatchObject({ in_sync: true, event_count: 2 });
      expect(untouched.last_activity_at.getTime()).toBe(afterYunfan.last_activity_at.getTime());
    });
  });

  describe("成员目录 GET /api/organizations/current/people", () => {
    it("成员（非管理员）可读；每行只有 id / email；按邮箱升序；不含待加入；不含别的组织的人", async () => {
      const owner = await register();
      const api = session(owner.cookie);
      const pending = await api.addMember(newEmail()).expect(201);
      const outsider = await register();
      const { guest } = await inviteAndJoin(owner.cookie);
      const guestApi = session(guest.cookie);
      expect((await guestApi.overview().expect(200)).body.role).toBe("member");
      const res = await guestApi.people().expect(200);
      const expected = [
        { id: owner.info.user.id, email: owner.email },
        { id: guest.info.user.id, email: guest.email },
      ].sort((x, y) => (x.email < y.email ? -1 : 1));
      expect(res.body).toEqual({ people: expected });
      for (const person of res.body.people) {
        expect(person.id).toMatch(/^usr_[0-9A-Za-z]{16}$/);
      }
      expect(res.body.people.map((person: { email: string }) => person.email)).not.toContain(
        pending.body.member.email,
      );
      expect(res.body.people.map((person: { email: string }) => person.email)).not.toContain(
        outsider.email,
      );
      // 目录里的 id 可以直接当 ownerUserId 用
      const created = await guestApi
        .createCompany({ name: "成员建的公司", ownerUserId: owner.info.user.id })
        .expect(201);
      expect(companyOf(created).owner).toMatchObject({ id: owner.info.user.id, removed: false });
    });
  });
});

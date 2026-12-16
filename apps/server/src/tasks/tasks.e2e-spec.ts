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
import type { Pk, PublicId } from "../db/public-id.js";
import { sanitizeRecipient } from "../mailer/file.mailer.js";
import { StorageService } from "../storage/storage.service.js";
import { TasksService } from "./tasks.service.js";
import type { TaskEnvelope } from "./tasks.types.js";

type Body = Record<string, unknown>;

interface SessionBody {
  user: { id: string; email: string };
  organization: { id: string; name: string } | null;
  space: { id: string; name: string } | null;
}

interface UserRefBody {
  id: string;
  email: string;
  removed: boolean;
}

interface TaskBody {
  id: string;
  title: string;
  status: "not_started" | "in_progress" | "done";
  due: { date: string; time: string | null } | null;
  priority: "high" | "normal" | "low";
  assignee: { kind: "member"; user: UserRefBody } | { kind: "assistant" } | null;
  source: "user" | "assistant" | "workflow" | "import";
  links: { type: "company" | "contact"; id: string; name: string }[];
  notes: string;
  createdBy: UserRefBody | null;
  createdAt: string;
  completedBy: { user: UserRefBody | null; source: "user" | "assistant" | "workflow" } | null;
  completedAt: string | null;
  updatedBy: UserRefBody | null;
  updatedAt: string;
}

interface TaskListBody {
  tasks: TaskBody[];
  counts: { all: number; notStarted: number; inProgress: number; done: number };
  facets: { memberIds: string[]; assistant: boolean; unassigned: boolean; removed: boolean };
}

interface CompanyBody {
  id: string;
  name: string;
}
interface ContactBody {
  id: string;
  name: string;
}

function leaksPrimaryKey(value: unknown, pk: string): boolean {
  if (Array.isArray(value)) return value.some((item) => leaksPrimaryKey(item, pk));
  if (value !== null && typeof value === "object") {
    return Object.values(value).some((item) => leaksPrimaryKey(item, pk));
  }
  return value === pk || value === Number(pk);
}

/**
 * 任务（AGI-5）的 HTTP 契约：真实 PostgreSQL + 真实流程（验证码登录、邀请加入）。
 * 每个用例用独立邮箱与 X-Forwarded-For 来源 IP；不 truncate 任何表。
 */
describe("任务（e2e，真库）", () => {
  let app: INestApplication;
  let db: DbService;
  let outbox: string;

  const nextIp = (): string => `10.${randomInt(0, 256)}.${randomInt(0, 256)}.${randomInt(1, 255)}`;
  const newEmail = (): string => `tsk${randomUUID().slice(0, 8)}@example.com`;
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

  /** 管理员添加邮箱 → 对方登录：返回对方会话。 */
  async function inviteAndJoin(ownerCookie: string) {
    const invited = await session(ownerCookie).addMember(newEmail()).expect(201);
    const email = invited.body.member.email as string;
    return { guest: await login(email), email };
  }

  const session = (cookie: string) => {
    const get = (path: string) => http().get(path).set("Cookie", cookie);
    const del = (path: string) => http().delete(path).set("Cookie", cookie);
    const send = (method: "post" | "patch", path: string, body: Body) =>
      (method === "post" ? http().post(path) : http().patch(path)).set("Cookie", cookie).send(body);
    return {
      me: () => get("/api/auth/me"),
      addMember: (email: string) => send("post", "/api/organizations/current/members", { email }),
      people: () => get("/api/organizations/current/people"),
      members: () => get("/api/organizations/current/members"),
      removeMember: (id: string) => del(`/api/organizations/current/members/${id}`),
      createCompany: (body: Body) => send("post", "/api/companies", body),
      createContact: (body: Body) => send("post", "/api/contacts", body),
      tasks: (query: Record<string, string> = {}) => get("/api/tasks").query(query),
      nextDue: (query: Record<string, string> = {}) => get("/api/tasks/next-due").query(query),
      getTask: (id: string) => get(`/api/tasks/${id}`),
      createTask: (body: Body) => send("post", "/api/tasks", body),
      patchTask: (id: string, body: Body) => send("patch", `/api/tasks/${id}`, body),
      deleteTask: (id: string) => del(`/api/tasks/${id}`),
    };
  };

  async function one(sql: string, params: unknown[]) {
    const result = await db.pool.query(sql, params);
    return result.rows[0] as Record<string, unknown> | undefined;
  }

  const taskOf = (res: request.Response) => res.body.task as TaskBody;
  const tasksOf = (res: request.Response) => res.body.tasks as TaskBody[];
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
    it("任务接口都 401 请先登录", async () => {
      for (const req of [
        http().get("/api/tasks"),
        http().get("/api/tasks/next-due"),
        http().post("/api/tasks").send({ title: "x" }),
        http().get("/api/tasks/tsk_7fK3qQ9mZx2PwR5t"),
        http().patch("/api/tasks/tsk_7fK3qQ9mZx2PwR5t").send({ title: "x" }),
        http().delete("/api/tasks/tsk_7fK3qQ9mZx2PwR5t"),
      ]) {
        const res = await req;
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("UNAUTHORIZED");
      }
    });
  });

  describe("新建任务", () => {
    it("最少只填标题：默认值齐全（未开始 / 优先级普通 / 指派人自己 / 来源手工 / 无关联 / 未完成）", async () => {
      const owner = await login();
      const res = await session(owner.cookie).createTask({ title: "  回访客户  " }).expect(201);
      const task = taskOf(res);
      expect(task.id).toMatch(/^tsk_[0-9A-Za-z]{16}$/);
      expect(task.title).toBe("回访客户");
      expect(task.status).toBe("not_started");
      expect(task.due).toBeNull();
      expect(task.priority).toBe("normal");
      expect(task.assignee).toEqual({
        kind: "member",
        user: { id: owner.info.user.id, email: owner.email, removed: false },
      });
      expect(task.source).toBe("user");
      expect(task.links).toEqual([]);
      expect(task.notes).toBe("");
      expect(task.createdBy).toEqual({
        id: owner.info.user.id,
        email: owner.email,
        removed: false,
      });
      expect(task.completedBy).toBeNull();
      expect(task.completedAt).toBeNull();
      expect(task.updatedBy?.id).toBe(owner.info.user.id);
      // 主键不出接口
      const row = await one(`select id::text as pk from tasks where public_id = $1`, [task.id]);
      expect(leaksPrimaryKey(res.body, String(row?.pk))).toBe(false);
    });

    it("标题纯空白 → 400 请填写标题；超长 200 → 400 标题最多 200 个字符", async () => {
      const owner = await login();
      const empty = await session(owner.cookie).createTask({ title: "   " }).expect(400);
      expect(empty.body.error).toMatchObject({
        code: "VALIDATION_ERROR",
        message: "请填写标题",
      });
      const tooLong = await session(owner.cookie)
        .createTask({ title: "a".repeat(200) + "b" })
        .expect(400);
      expect(tooLong.body.error.message).toBe("标题最多 200 个字符");
      await session(owner.cookie)
        .createTask({ title: "a".repeat(200) })
        .expect(201);
    });

    it("备注：不 trim、最多 2000 字符；2001 → 400 备注最多 2000 个字符", async () => {
      const owner = await login();
      const ok = await session(owner.cookie)
        .createTask({ title: "备注", notes: "  第一行\n第二行  " })
        .expect(201);
      expect(taskOf(ok).notes).toBe("  第一行\n第二行  ");
      const tooLong = await session(owner.cookie)
        .createTask({ title: "备注", notes: "x".repeat(2001) })
        .expect(400);
      expect(tooLong.body.error.message).toBe("备注最多 2000 个字符");
    });

    it("到期日：过去日期允许保存；非法日期（2026-02-30）/ 非法时刻 → 400 到期日格式不正确", async () => {
      const owner = await login();
      const past = await session(owner.cookie)
        .createTask({ title: "过期", due: { date: "2020-01-01" } })
        .expect(201);
      expect(taskOf(past).due).toEqual({ date: "2020-01-01", time: null });
      const withTime = await session(owner.cookie)
        .createTask({ title: "带时刻", due: { date: "2026-12-17", time: "09:00" } })
        .expect(201);
      expect(taskOf(withTime).due).toEqual({ date: "2026-12-17", time: "09:00" });
      const badDate = await session(owner.cookie)
        .createTask({ title: "坏日期", due: { date: "2026-02-30" } })
        .expect(400);
      expect(badDate.body.error.message).toBe("到期日格式不正确");
      const badTime = await session(owner.cookie)
        .createTask({ title: "坏时刻", due: { date: "2026-12-17", time: "25:00" } })
        .expect(400);
      expect(badTime.body.error.message).toBe("到期日格式不正确");
    });

    it("指派人：null = 未指派；assistant = 助理；非本组织成员 → 400 ASSIGNEE_NOT_MEMBER；请求体带 source 被白名单拒绝", async () => {
      const owner = await login();
      const unassigned = await session(owner.cookie)
        .createTask({ title: "未指派", assignee: null })
        .expect(201);
      expect(taskOf(unassigned).assignee).toBeNull();
      const assistant = await session(owner.cookie)
        .createTask({ title: "助理", assignee: { kind: "assistant" } })
        .expect(201);
      expect(taskOf(assistant).assignee).toEqual({ kind: "assistant" });

      const outsider = await login();
      const notMember = await session(owner.cookie)
        .createTask({ title: "外人", assignee: { kind: "member", userId: outsider.info.user.id } })
        .expect(400);
      expect(notMember.body.error).toMatchObject({
        code: "ASSIGNEE_NOT_MEMBER",
        message: "指派人必须是当前空间的成员",
      });
      const withSource = await session(owner.cookie)
        .createTask({ title: "来源", source: "assistant" })
        .expect(400);
      expect(withSource.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("关联记录：多条公司与联系人；重复去重；别空间的记录 → 400 LINKED_RECORD_NOT_FOUND", async () => {
      const owner = await login();
      const other = await login();
      const company = await session(owner.cookie).createCompany({ name: "星河智造" }).expect(201);
      const contact = await session(owner.cookie)
        .createContact({ name: "王芳", companyId: company.body.company.id })
        .expect(201);
      const foreign = await session(other.cookie).createCompany({ name: "别人家" }).expect(201);

      const res = await session(owner.cookie)
        .createTask({
          title: "发合同",
          links: [
            { type: "company", id: company.body.company.id },
            { type: "contact", id: contact.body.contact.id },
            { type: "company", id: company.body.company.id },
          ],
        })
        .expect(201);
      const task = taskOf(res);
      expect(task.links).toEqual([
        { type: "company", id: company.body.company.id, name: "星河智造" },
        { type: "contact", id: contact.body.contact.id, name: "王芳" },
      ]);

      const missing = await session(owner.cookie)
        .createTask({
          title: "坏关联",
          links: [
            { type: "company", id: company.body.company.id },
            { type: "company", id: foreign.body.company.id },
          ],
        })
        .expect(400);
      expect(missing.body.error).toMatchObject({
        code: "LINKED_RECORD_NOT_FOUND",
        message: "关联的记录不存在",
      });
    });
  });

  describe("列表：排序 / 筛选 / 计数 / 候选人", () => {
    it("固定排序：未完成在前（到期日升序、无到期日在后；同日按时刻）；已完成在后按完成时间倒序", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const a = taskOf(await s.createTask({ title: "A 无到期" }).expect(201));
      const b = taskOf(
        await s.createTask({ title: "B 无到期 后建", due: { date: "2026-12-20" } }).expect(201),
      );
      const c = taskOf(await s.createTask({ title: "C 无到期" }).expect(201));
      const timeTask = taskOf(
        await s
          .createTask({ title: "D 带时刻", due: { date: "2026-12-20", time: "09:00" } })
          .expect(201),
      );
      const bodyTime = taskOf(
        await s.createTask({ title: "E 同天无时刻", due: { date: "2026-12-20" } }).expect(201),
      );
      const laterDay = taskOf(
        await s.createTask({ title: "F 晚一天", due: { date: "2026-12-21" } }).expect(201),
      );
      const overdue = taskOf(
        await s.createTask({ title: "G 逾期", due: { date: "2026-12-01" } }).expect(201),
      );
      const done1 = taskOf(await s.createTask({ title: "H 完成1" }).expect(201));
      const done2 = taskOf(await s.createTask({ title: "I 完成2" }).expect(201));
      await s.patchTask(done1.id, { status: "done" }).expect(200);
      await s.patchTask(done2.id, { status: "done" }).expect(200);

      const list = await s.tasks().expect(200);
      const ids = tasksOf(list).map((task) => task.id);
      // 未完成按到期日升序：G(12-01) → D(12-20 09:00) → B/E(12-20) → F(12-21) → 无到期 A/C（按创建时间）
      expect(ids.slice(0, 5)).toEqual([overdue.id, timeTask.id, b.id, bodyTime.id, laterDay.id]);
      expect(new Set(ids.slice(5, 7))).toEqual(new Set([a.id, c.id]));
      // 已完成在后按完成时间倒序：后完成的 done2 在前
      expect(ids.slice(7)).toEqual([done2.id, done1.id]);
      expect(ids).toContain(done1.id);
      expect(ids).not.toContain("hmm");
    });

    it("筛选可叠加：status + assignee（成员 / 助理 / 未指派），counts 与 facets 不随筛选变化", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const mine = taskOf(await s.createTask({ title: "我的" }).expect(201));
      const assistant = taskOf(
        await s.createTask({ title: "助理的", assignee: { kind: "assistant" } }).expect(201),
      );
      const none = taskOf(await s.createTask({ title: "没人管", assignee: null }).expect(201));
      const progress = await s.patchTask(assistant.id, { status: "in_progress" }).expect(200);

      const all = await s.tasks().expect(200);
      const list = all.body as TaskListBody;
      expect(list.counts).toEqual({ all: 3, notStarted: 2, inProgress: 1, done: 0 });
      expect(list.facets).toEqual({
        memberIds: [owner.info.user.id],
        assistant: true,
        unassigned: true,
        removed: false,
      });

      // 进行中 + 助理
      const combined = (await s.tasks({ status: "in_progress", assignee: "assistant" }).expect(200))
        .body as TaskListBody;
      expect(combined.tasks.map((task) => task.id)).toEqual([assistant.id]);
      expect(combined.counts).toEqual(list.counts);
      expect(combined.facets).toEqual(list.facets);

      // 与 not_started + none
      const empty = (await s.tasks({ status: "done", assignee: "assistant" }).expect(200))
        .body as TaskListBody;
      expect(empty.tasks).toEqual([]);

      // 只按指派人
      const nobody = (await s.tasks({ assignee: "none" }).expect(200)).body as TaskListBody;
      expect(nobody.tasks.map((task) => task.id)).toEqual([none.id]);
      const me = (await s.tasks({ assignee: owner.info.user.id }).expect(200)).body as TaskListBody;
      expect(me.tasks.map((task) => task.id)).toEqual([mine.id]);
      void progress;
    });

    it("非法 status / assignee / record 查询参数 → 400", async () => {
      const owner = await login();
      await session(owner.cookie).tasks({ status: "bogus" }).expect(400);
      await session(owner.cookie).tasks({ assignee: "cmp_7fK3qQ9mZx2PwR5t" }).expect(400);
      await session(owner.cookie).tasks({ record: "tsk_7fK3qQ9mZx2PwR5t" }).expect(400);
    });

    it("record 筛选只取直接关联该记录的任务；别空间的记录 → 404；计数只在该范围内", async () => {
      const owner = await login();
      const other = await login();
      const s = session(owner.cookie);
      const company = (await s.createCompany({ name: "星河智造" }).expect(201)).body
        .company as CompanyBody;
      const contact = (await s.createContact({ name: "王芳", companyId: company.id }).expect(201))
        .body.contact as ContactBody;
      const linked = taskOf(
        await s
          .createTask({ title: "关联公司", links: [{ type: "company", id: company.id }] })
          .expect(201),
      );
      const linkedContact = taskOf(
        await s
          .createTask({ title: "关联联系人", links: [{ type: "contact", id: contact.id }] })
          .expect(201),
      );
      taskOf(await s.createTask({ title: "无关" }).expect(201));

      const byCompany = (await s.tasks({ record: company.id }).expect(200)).body as TaskListBody;
      expect(byCompany.tasks.map((task) => task.id)).toEqual([linked.id]);
      expect(byCompany.counts).toEqual({ all: 1, notStarted: 1, inProgress: 0, done: 0 });
      const byContact = (await s.tasks({ record: contact.id }).expect(200)).body as TaskListBody;
      expect(byContact.tasks.map((task) => task.id)).toEqual([linkedContact.id]);

      const foreign = await session(other.cookie).createCompany({ name: "别人家" }).expect(201);
      const res = await s.tasks({ record: foreign.body.company.id }).expect(404);
      expect(res.body.error).toMatchObject(NOT_FOUND);
    });
  });

  describe("详情与修改", () => {
    it("详情：跨空间 / 不存在 → 404；id 格式不对 → 400", async () => {
      const owner = await login();
      const other = await login();
      const task = taskOf(await session(owner.cookie).createTask({ title: "详情" }).expect(201));
      const got = await session(owner.cookie).getTask(task.id).expect(200);
      expect(taskOf(got).id).toBe(task.id);
      const cross = await session(other.cookie).getTask(task.id).expect(404);
      expect(cross.body.error).toMatchObject(NOT_FOUND);
      await session(owner.cookie).getTask("tsk_notreal").expect(400);
      await session(owner.cookie).getTask("cmp_7fK3qQ9mZx2PwR5t").expect(400);
    });

    it("PATCH：空包 400；只带相同值不写库、updatedAt 不变；改字段刷新 updatedBy / updatedAt", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const task = taskOf(await s.createTask({ title: "改我" }).expect(201));
      const empty = await s.patchTask(task.id, {}).expect(400);
      expect(empty.body.error.message).toBe("至少提供一项要修改的字段");
      await sleep(5);
      const same = await s.patchTask(task.id, { title: "改我", priority: "normal" }).expect(200);
      expect(taskOf(same).updatedAt).toBe(task.updatedAt);
      const changed = await s
        .patchTask(task.id, { title: "改好了", priority: "high", notes: "新备注" })
        .expect(200);
      expect(taskOf(changed).title).toBe("改好了");
      expect(taskOf(changed).priority).toBe("high");
      expect(taskOf(changed).notes).toBe("新备注");
      expect(Date.parse(taskOf(changed).updatedAt)).toBeGreaterThan(Date.parse(task.updatedAt));
      expect(taskOf(changed).createdBy?.id).toBe(owner.info.user.id);
    });

    it("到期日：可设置、可改时刻、可清空（due: null）", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const task = taskOf(await s.createTask({ title: "到期" }).expect(201));
      const set = await s
        .patchTask(task.id, { due: { date: "2026-12-17", time: "09:00" } })
        .expect(200);
      expect(taskOf(set).due).toEqual({ date: "2026-12-17", time: "09:00" });
      const noTime = await s.patchTask(task.id, { due: { date: "2026-12-17" } }).expect(200);
      expect(taskOf(noTime).due).toEqual({ date: "2026-12-17", time: null });
      const cleared = await s.patchTask(task.id, { due: null }).expect(200);
      expect(taskOf(cleared).due).toBeNull();
    });

    it("状态迁移：未开始可直接完成并写完成人 / 完成时间 / 来源；改回未开始清空；改到进行中不写完成信息", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const task = taskOf(await s.createTask({ title: "状态" }).expect(201));
      const done = await s.patchTask(task.id, { status: "done" }).expect(200);
      expect(taskOf(done).status).toBe("done");
      expect(taskOf(done).completedBy).toEqual({
        user: { id: owner.info.user.id, email: owner.email, removed: false },
        source: "user",
      });
      expect(taskOf(done).completedAt).not.toBeNull();

      // 已完成任务仍可改到期日 / 指派人 / 关联 / 优先级，不改完成状态
      const stillDone = await s
        .patchTask(task.id, {
          priority: "low",
          assignee: { kind: "assistant" },
          due: { date: "2026-12-30" },
        })
        .expect(200);
      expect(taskOf(stillDone).status).toBe("done");
      expect(taskOf(stillDone).priority).toBe("low");
      expect(taskOf(stillDone).completedBy?.user?.id).toBe(owner.info.user.id);

      const back = await s.patchTask(task.id, { status: "not_started" }).expect(200);
      expect(taskOf(back).status).toBe("not_started");
      expect(taskOf(back).completedBy).toBeNull();
      expect(taskOf(back).completedAt).toBeNull();

      const inProgress = await s.patchTask(task.id, { status: "in_progress" }).expect(200);
      expect(taskOf(inProgress).status).toBe("in_progress");
      expect(taskOf(inProgress).completedBy).toBeNull();

      const doneFromProgress = await s.patchTask(task.id, { status: "done" }).expect(200);
      expect(taskOf(doneFromProgress).status).toBe("done");
      const progressAgain = await s.patchTask(task.id, { status: "in_progress" }).expect(200);
      expect(taskOf(progressAgain).status).toBe("in_progress");
      expect(taskOf(progressAgain).completedBy).toBeNull();
      expect(taskOf(progressAgain).completedAt).toBeNull();
    });

    it("关联记录增量：add 新记录（幂等）/ remove 已有；非本空间 → 400", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const company = (await s.createCompany({ name: "星河智造" }).expect(201)).body
        .company as CompanyBody;
      const contact = (await s.createContact({ name: "王芳", companyId: company.id }).expect(201))
        .body.contact as ContactBody;
      const task = taskOf(await s.createTask({ title: "增量" }).expect(201));
      const added = await s
        .patchTask(task.id, { links: { add: [{ type: "company", id: company.id }] } })
        .expect(200);
      expect(taskOf(added).links.map((link) => link.id)).toEqual([company.id]);
      const again = await s
        .patchTask(task.id, {
          links: {
            add: [
              { type: "company", id: company.id },
              { type: "contact", id: contact.id },
            ],
          },
        })
        .expect(200);
      expect(taskOf(again).links.map((link) => link.id)).toEqual([company.id, contact.id]);
      const removed = await s
        .patchTask(task.id, { links: { remove: [{ type: "company", id: company.id }] } })
        .expect(200);
      expect(taskOf(removed).links.map((link) => link.id)).toEqual([contact.id]);
      await s
        .patchTask(task.id, { links: { remove: [{ type: "company", id: company.id }] } })
        .expect(200);
    });
  });

  describe("已移出成员", () => {
    it("被指派的成员被移出组织：任务保留，assignee.removed = true，可按 removed 筛选并可改派", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const { guest, email: guestEmail } = await inviteAndJoin(owner.cookie);
      const members = (await s.members().expect(200)).body.members as {
        id: string;
        email: string;
        role: string;
        status: string;
      }[];
      const guestMember = members.find((m) => m.email === guestEmail)!;
      const task = taskOf(
        await s
          .createTask({ title: "被移出", assignee: { kind: "member", userId: guest.info.user.id } })
          .expect(201),
      );
      await s.removeMember(guestMember.id).expect(204);

      const got = await s.getTask(task.id).expect(200);
      expect(taskOf(got).assignee).toEqual({
        kind: "member",
        user: { id: guest.info.user.id, email: guestEmail, removed: true },
      });
      const list = (await s.tasks({ assignee: "removed" }).expect(200)).body as TaskListBody;
      expect(list.tasks.map((item) => item.id)).toEqual([task.id]);
      expect(list.facets.removed).toBe(true);
      expect(list.facets.memberIds).toEqual([]);

      const reassigned = await s
        .patchTask(task.id, { assignee: { kind: "member", userId: owner.info.user.id } })
        .expect(200);
      expect(taskOf(reassigned).assignee).toEqual({
        kind: "member",
        user: { id: owner.info.user.id, email: owner.email, removed: false },
      });
    });
  });

  describe("普通成员权限", () => {
    it("普通成员可改派、完成、删除他人创建的任务", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const { guest } = await inviteAndJoin(owner.cookie);
      const g = session(guest.cookie);
      const task = taskOf(await s.createTask({ title: "别人的任务" }).expect(201));
      const patched = await g
        .patchTask(task.id, { assignee: { kind: "member", userId: guest.info.user.id } })
        .expect(200);
      expect(taskOf(patched).assignee?.kind).toBe("member");
      const done = await g.patchTask(task.id, { status: "done" }).expect(200);
      expect(taskOf(done).status).toBe("done");
      expect(taskOf(done).completedBy?.user?.id).toBe(guest.info.user.id);
      await g.deleteTask(task.id).expect(204);
      await s.getTask(task.id).expect(404);
    });
  });

  describe("下一个到期任务", () => {
    it("公司 = 直接关联 + 联系人的任务；联系人 = 直接关联；取最早（逾期也算，同日按创建时间）；已完成与无到期日不算；每个 id 都有键", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const company = (await s.createCompany({ name: "星河智造" }).expect(201)).body
        .company as CompanyBody;
      const contact = (await s.createContact({ name: "王芳", companyId: company.id }).expect(201))
        .body.contact as ContactBody;

      // 没有任何任务 → 有键、值为 null
      const before = await s.nextDue({ companies: company.id, contacts: contact.id }).expect(200);
      expect(before.body.items).toEqual({ [company.id]: null, [contact.id]: null });

      // 无到期日、已完成的不算
      taskOf(
        await s
          .createTask({ title: "无到期日", links: [{ type: "company", id: company.id }] })
          .expect(201),
      );
      const done = taskOf(
        await s
          .createTask({
            title: "已完成",
            due: { date: "2026-12-01" },
            links: [{ type: "company", id: company.id }],
          })
          .expect(201),
      );
      await s.patchTask(done.id, { status: "done" }).expect(200);

      // 直接挂在公司上、较晚到期
      const companyTask = taskOf(
        await s
          .createTask({
            title: "公司的任务",
            due: { date: "2026-12-20" },
            links: [{ type: "company", id: company.id }],
          })
          .expect(201),
      );
      // 挂在联系人上、更早到期 → 公司头部取它，联系人头部也取它
      const contactTask = taskOf(
        await s
          .createTask({
            title: "联系人的任务",
            due: { date: "2026-12-17" },
            links: [{ type: "contact", id: contact.id }],
          })
          .expect(201),
      );
      const picked = await s.nextDue({ companies: company.id, contacts: contact.id }).expect(200);
      expect(picked.body.items[company.id]?.task?.id).toBe(contactTask.id);
      expect(picked.body.items[contact.id]?.task?.id).toBe(contactTask.id);
      expect(picked.body.items[company.id]?.task).toMatchObject({
        title: "联系人的任务",
        due: { date: "2026-12-17", time: null },
        assignee: { kind: "member" },
      });

      // 同一天到期 → 按创建时间：先创建的不被后创建的盖掉
      const late = taskOf(
        await s
          .createTask({
            title: "同日更晚建",
            due: { date: "2026-12-17" },
            links: [{ type: "company", id: company.id }],
          })
          .expect(201),
      );
      const sameDay = await s.nextDue({ companies: company.id }).expect(200);
      expect(sameDay.body.items[company.id]?.task?.id).toBe(contactTask.id);
      expect(sameDay.body.items[company.id]?.task?.id).not.toBe(late.id);

      // 测试要点 4（数据侧）：完成后不再出现在「下一个到期任务」里，改回未开始又重新出现
      await s.patchTask(contactTask.id, { status: "done" }).expect(200);
      const whileDone = await s
        .nextDue({ companies: company.id, contacts: contact.id })
        .expect(200);
      expect(whileDone.body.items[contact.id]).toBeNull();
      expect(whileDone.body.items[company.id]?.task?.id).not.toBe(contactTask.id);
      await s.patchTask(contactTask.id, { status: "not_started" }).expect(200);
      const reopened = await s.nextDue({ companies: company.id, contacts: contact.id }).expect(200);
      expect(reopened.body.items[contact.id]?.task?.id).toBe(contactTask.id);
      expect(reopened.body.items[company.id]?.task?.id).toBe(contactTask.id);
      void companyTask;
    });

    it("批量：多个公司一次查；参数格式不对 → 400；超过 100 个 → 400；别空间 id → 404", async () => {
      const owner = await login();
      const other = await login();
      const companyA = (await session(owner.cookie).createCompany({ name: "A" }).expect(201)).body
        .company as CompanyBody;
      const companyB = (await session(owner.cookie).createCompany({ name: "B" }).expect(201)).body
        .company as CompanyBody;
      const res = await session(owner.cookie)
        .nextDue({ companies: `${companyA.id}, ${companyB.id}` })
        .expect(200);
      expect(res.body.items).toEqual({ [companyA.id]: null, [companyB.id]: null });

      const bad = await session(owner.cookie)
        .nextDue({ companies: "tsk_7fK3qQ9mZx2PwR5t" })
        .expect(400);
      expect(bad.body.error.code).toBe("VALIDATION_ERROR");
      void other;

      const ids = Array.from(
        { length: 101 },
        (_, i) =>
          `cmp_${i
            .toString(36)
            .padStart(16, "0")
            .replace(/[^0-9a-z]/g, "0")}`,
      );
      const tooMany = await session(owner.cookie)
        .nextDue({ companies: ids.join(",") })
        .expect(400);
      expect(tooMany.body.error.message).toBe("一次最多查询 100 个记录");

      const foreignCompany = (
        await session(other.cookie).createCompany({ name: "别人家" }).expect(201)
      ).body.company as CompanyBody;
      await session(owner.cookie).nextDue({ companies: foreignCompany.id }).expect(404);
    });
  });

  describe("删除任务与事件", () => {
    it("删除 → 204；再删 404；从列表消失；关联记录上留 task_deleted 事件并刷新公司最近活动时间", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const company = (await s.createCompany({ name: "星河智造" }).expect(201)).body
        .company as CompanyBody;
      const contact = (await s.createContact({ name: "王芳", companyId: company.id }).expect(201))
        .body.contact as ContactBody;
      const task = taskOf(
        await s
          .createTask({
            title: "删我",
            links: [
              { type: "company", id: company.id },
              { type: "contact", id: contact.id },
            ],
          })
          .expect(201),
      );
      const before = await one(
        `select c.last_activity_at, (select count(*)::int from activities a where a.company_id = c.id and a.action = 'task_deleted') as deleted_events
           from companies c where c.public_id = $1`,
        [company.id],
      );
      expect(before?.deleted_events).toBe(0);

      await s.deleteTask(task.id).expect(204);
      await s.deleteTask(task.id).expect(404);
      const list = (await s.tasks().expect(200)).body as TaskListBody;
      expect(list.tasks.map((item) => item.id)).not.toContain(task.id);
      expect(list.counts.all).toBe(0);

      const events = await db.pool.query(
        `select a.action, a.changes, a.source, a.contact_id is not null as on_contact, u.public_id as actor_id,
                a.company_id, a.contact_id
           from activities a
           left join users u on u.id = a.actor_user_id
          where a.space_id = (select space_id from companies where public_id = $1)
            and a.action = 'task_deleted'
          order by a.id`,
        [company.id],
      );
      expect(events.rows.length).toBeGreaterThanOrEqual(2);
      const taskEvents = events.rows.filter(
        (row) =>
          Array.isArray(row.changes) &&
          row.changes.some(
            (change: { field: string; from: string }) =>
              change.field === "task" && change.from === task.id,
          ),
      );
      expect(taskEvents.length).toBe(2);
      const companyEvent = taskEvents.find(
        (row) => row.company_id !== null && row.contact_id === null,
      );
      const contactEvent = taskEvents.find((row) => row.contact_id !== null);
      expect(companyEvent?.source).toBe("user");
      expect(contactEvent?.source).toBe("user");
      expect(companyEvent?.actor_id).toBe(owner.info.user.id);
      expect(contactEvent?.company_id).not.toBeNull();
      const writtenChanges = companyEvent?.changes as { field: string; from: string; to: null }[];
      expect(writtenChanges).toContainEqual({ field: "title", from: "删我", to: null });

      const after = await one(
        `select c.last_activity_at,
                (c.last_activity_at = (select max(a.occurred_at) from activities a where a.company_id = c.id)) as in_sync
           from companies c where c.public_id = $1`,
        [company.id],
      );
      expect(after?.in_sync).toBe(true);
      expect(new Date(after?.last_activity_at as Date).getTime()).toBeGreaterThanOrEqual(
        new Date(before?.last_activity_at as Date).getTime(),
      );
    });

    it("被删记录的关联：库内记录消失后读取时剔除；删除任务时不报错、不留孤儿事件", async () => {
      const owner = await login();
      const s = session(owner.cookie);
      const company = (await s.createCompany({ name: "留着" }).expect(201)).body
        .company as CompanyBody;
      const contact = (await s.createContact({ name: "会被删" }).expect(201)).body
        .contact as ContactBody;
      const task = taskOf(
        await s
          .createTask({
            title: "还关联着",
            links: [
              { type: "company", id: company.id },
              { type: "contact", id: contact.id },
            ],
          })
          .expect(201),
      );
      // 用 SQL 直接删掉联系人，模拟记录被删除（0.0.1 里公司与联系人不可删，模板对象以后会删）
      await db.pool.query(`delete from contacts where public_id = $1`, [contact.id]);
      const got = await s.getTask(task.id).expect(200);
      expect(taskOf(got).links).toEqual([{ type: "company", id: company.id, name: "留着" }]);
      // 记录已不存在：按记录筛选 404（同「不在本空间」），其余任务不受影响
      await s.tasks({ record: contact.id }).expect(404);
      await s.deleteTask(task.id).expect(204);
      const orphan = await one(
        `select count(*)::int as n from activities where action = 'task_deleted' and contact_id is not null and changes::text like $1`,
        [`%${task.id}%`],
      );
      expect(orphan?.n).toBe(0);
    });
  });

  describe("自动化来源（服务层接缝）", () => {
    it("助理 / 工作流来源创建：source 为对应来源、createdBy = 批准人、H1 分子可数；撤销 = 删除", async () => {
      const owner = await login();
      const { guest } = await inviteAndJoin(owner.cookie);
      const tasksService = app.get(TasksService);
      // 会话上下文：取 owner 的组织 / 空间 / 用户主键，以及 guest 在其中的成员身份
      const ownerRow = await one(
        `select u.id as user_pk, s.id as space_pk, m.organization_id as org_pk
           from users u
           join organization_members m on m.user_id = u.id
           join spaces s on s.organization_id = m.organization_id and s.is_default
          where u.public_id = $1`,
        [owner.info.user.id],
      );
      const guestRow = await one(`select id as user_pk from users where public_id = $1`, [
        guest.info.user.id,
      ]);
      const actor = {
        spaceId: ownerRow?.space_pk as Pk,
        organizationId: ownerRow?.org_pk as Pk,
        userId: guestRow?.user_pk as Pk,
        info: { user: { id: guest.info.user.id as PublicId<"usr"> } },
      };
      const created: TaskEnvelope = await tasksService.create(
        actor,
        { title: "助理建的任务" },
        { source: "assistant", approvedByUserId: ownerRow?.user_pk as Pk },
      );
      expect(created.task.source).toBe("assistant");
      expect(created.task.createdBy?.id).toBe(owner.info.user.id);
      expect(created.task.assignee).toEqual({
        kind: "member",
        user: { id: guest.info.user.id, email: guest.email, removed: false },
      });
      const workflow = await tasksService.create(
        actor,
        { title: "工作流建的任务" },
        { source: "workflow", approvedByUserId: ownerRow?.user_pk as Pk },
      );
      expect(workflow.task.source).toBe("workflow");
      const counts = await one(
        `select count(*)::int as assistant_count from tasks where space_id = $1 and source = 'assistant'`,
        [actor.spaceId],
      );
      expect(counts?.assistant_count).toBeGreaterThanOrEqual(1);
      // 人工改派后来源不变
      const patched = await session(owner.cookie)
        .patchTask(created.task.id, { assignee: { kind: "member", userId: owner.info.user.id } })
        .expect(200);
      expect(taskOf(patched).source).toBe("assistant");
      expect(taskOf(patched).assignee).toEqual({
        kind: "member",
        user: { id: owner.info.user.id, email: owner.email, removed: false },
      });
      // 撤销 = 删除
      await tasksService.remove(actor, created.task.id, {
        source: "assistant",
        approvedByUserId: ownerRow?.user_pk as Pk,
      });
      await session(owner.cookie).getTask(created.task.id).expect(404);
    });
  });
});

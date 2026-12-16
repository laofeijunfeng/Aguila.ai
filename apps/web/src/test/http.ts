import type { Mock } from "vitest";
import { vi } from "vitest";
import type { Company, Contact, Person } from "@/features/customers/schema";
import type { NextDueItem, Task, TaskList } from "@/features/tasks/schema";
import type { MemberItem, OrganizationSummary } from "@/features/organizations/schema";

/** 测试里替身 fetch 用的最小 Response：同时提供 text() 与 json()。 */
export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  const text = status === 204 ? "" : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: () => Promise.resolve(text),
    json: () => Promise.resolve(body),
  } as unknown as Response;
}
/** 统一错误体 `{ error: { code, message, requestId, details } }`。 */
export function jsonError(status: number, code: string, message: string, details?: unknown) {
  return jsonResponse(status, { error: { code, message, requestId: "req-test", details } });
}

export type Route = (init?: RequestInit) => Response | Promise<Response>;

/** 按路径分发：没登记的路径直接抛错，避免用例之间互相打掩护。 */
export function mockRoutes(routes: Record<string, Route>): Mock<typeof fetch> {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
    const handler = routes[url];
    if (!handler) {
      throw new Error(`测试没有登记这个路径：${url}`);
    }
    return Promise.resolve(handler(init));
  });
}

export const SESSION_INFO = {
  user: { id: "usr_7fK3qQ9mZx2PwR5t", email: "li.wei@example.com" },
  organization: { id: "org_7fK3qQ9mZx2PwR5t", name: "li.wei 的组织" },
  space: { id: "spc_7fK3qQ9mZx2PwR5t", name: "默认空间" },
  tips: { renameHintSeen: true },
};

/** 登录了但一个组织都不剩的会话。 */
export const SESSION_WITHOUT_ORGANIZATION = {
  ...SESSION_INFO,
  organization: null,
  space: null,
};

/** POST /api/auth/verify 的成功体：SessionInfo + 被移除提示（null 表示没有被移除的组织）。 */
export const VERIFY_RESULT = { ...SESSION_INFO, removedFromOrganizationName: null };

export const ORGANIZATION_OVERVIEW = {
  organization: { id: "org_7fK3qQ9mZx2PwR5t", name: "li.wei 的组织" },
  role: "admin",
  spaces: [{ id: "spc_7fK3qQ9mZx2PwR5t", name: "默认空间", isDefault: true, isCurrent: true }],
};

/** GET /api/organizations：我加入的组织（这里只有一个，与概览一致）。 */
export const ORGANIZATIONS: { organizations: OrganizationSummary[] } = {
  organizations: [
    {
      id: "org_7fK3qQ9mZx2PwR5t",
      name: "li.wei 的组织",
      role: "admin",
      spaces: [{ id: "spc_7fK3qQ9mZx2PwR5t", name: "默认空间", isDefault: true, isCurrent: true }],
    },
  ],
};

/** 第二个组织（多组织切换器用）：我在里面是成员，不是当前所在。 */
export const OTHER_ORGANIZATION: OrganizationSummary = {
  id: "org_3hTzWcDeLmNpQr5x",
  name: "华东销售团队",
  role: "member",
  spaces: [{ id: "spc_8kYbVnJtGwRsEu2q", name: "默认空间", isDefault: true, isCurrent: false }],
};

/** 自己：组织里唯一的管理员。 */
export const SELF_MEMBER: MemberItem = {
  id: "mem_7fK3qQ9mZx2PwR5t",
  status: "active",
  email: "li.wei@example.com",
  userId: "usr_7fK3qQ9mZx2PwR5t",
  role: "admin",
  createdAt: "2026-12-15T08:00:00.000Z",
  joinedAt: "2026-12-15T08:00:00.000Z",
};

export const ACTIVE_MEMBER: MemberItem = {
  id: "mem_5wEdRfTgYhUjIk2b",
  status: "active",
  email: "chenmo@example.com",
  userId: "usr_4mPqXsKdLcVbNw7y",
  role: "member",
  createdAt: "2026-12-15T09:00:00.000Z",
  joinedAt: "2026-12-15T09:00:00.000Z",
};

export const PENDING_MEMBER: MemberItem = {
  id: "pdm_9cDeFgHiJkLmNo3p",
  status: "pending",
  email: "wangfang@example.com",
  userId: null,
  role: "member",
  createdAt: "2026-12-15T10:00:00.000Z",
  joinedAt: null,
};

/** 成员列表（服务端排序：待加入在前，已加入按加入时间倒序）。 */
export const MEMBERS: { members: MemberItem[] } = {
  members: [PENDING_MEMBER, ACTIVE_MEMBER, SELF_MEMBER],
};

/** 成员目录（GET /api/organizations/current/people，服务端按邮箱升序）。 */
export const SELF_PERSON: Person = { id: "usr_7fK3qQ9mZx2PwR5t", email: "li.wei@example.com" };
export const OTHER_PERSON: Person = {
  id: "usr_4mPqXsKdLcVbNw7y",
  email: "chenmo@example.com",
};
export const PEOPLE: { people: Person[] } = { people: [OTHER_PERSON, SELF_PERSON] };

export const COMPANY_ID = "cmp_7fK3qQ9mZx2PwR5t";

/** 我负责的公司。 */
export const STAR_COMPANY: Company = {
  id: COMPANY_ID,
  name: "星河智造",
  domain: "xinghe.example.com",
  notes: "",
  owner: { id: SELF_PERSON.id, email: SELF_PERSON.email, removed: false },
  lastActivityAt: "2026-12-16T09:30:00.000Z",
  createdAt: "2026-12-10T08:00:00.000Z",
};

/** 别人负责、带备注的公司。 */
export const CLOUD_COMPANY: Company = {
  id: "cmp_5wEdRfTgYhUjIk2b",
  name: "云帆物流",
  domain: "yunfan.example.com",
  notes: "首选联系人：李强",
  owner: { id: OTHER_PERSON.id, email: OTHER_PERSON.email, removed: false },
  lastActivityAt: "2026-12-14T02:00:00.000Z",
  createdAt: "2026-12-11T08:00:00.000Z",
};

/** 负责人已被移出组织：虚线头像 +「已移出成员」。 */
export const REMOVED_OWNER_COMPANY: Company = {
  id: "cmp_9cDeFgHiJkLmNo3p",
  name: "青禾设计",
  domain: "",
  notes: "",
  owner: { id: "usr_2bVcXzLkJhGfDs6q", email: "suqing@example.com", removed: true },
  lastActivityAt: "2026-12-01T02:00:00.000Z",
  createdAt: "2026-12-01T08:00:00.000Z",
};

/** 负责人已被删（owner 为 null）。 */
export const NO_OWNER_COMPANY: Company = {
  id: "cmp_3hTzWcDeLmNpQr5x",
  name: "远山生物",
  domain: "",
  notes: "",
  owner: null,
  lastActivityAt: "2026-12-02T02:00:00.000Z",
  createdAt: "2026-12-02T08:00:00.000Z",
};

/** 客户列表（服务端按 name, id 排序，与前端拼音序不同：拼音序是 青禾 / 星河 / 远山 / 云帆）。 */
export const COMPANIES: { companies: Company[] } = {
  companies: [STAR_COMPANY, CLOUD_COMPANY, REMOVED_OWNER_COMPANY, NO_OWNER_COMPANY],
};

export const CONTACT_ID = "ctc_7fK3qQ9mZx2PwR5t";

export const WANG_CONTACT: Contact = {
  id: CONTACT_ID,
  name: "王芳",
  email: "wangfang@xinghe.example.com",
  phone: "138 0000 0001",
  jobTitle: "采购总监",
  company: { id: STAR_COMPANY.id, name: STAR_COMPANY.name, domain: STAR_COMPANY.domain },
  createdAt: "2026-12-12T08:00:00.000Z",
};

export const LI_CONTACT: Contact = {
  id: "ctc_5wEdRfTgYhUjIk2b",
  name: "李强",
  email: "liqiang@yunfan.example.com",
  phone: "",
  jobTitle: "运营总监",
  company: { id: CLOUD_COMPANY.id, name: CLOUD_COMPANY.name, domain: CLOUD_COMPANY.domain },
  createdAt: "2026-12-12T09:00:00.000Z",
};

/** 不属于任何公司、只填了姓名的联系人。 */
export const FREE_CONTACT: Contact = {
  id: "ctc_9cDeFgHiJkLmNo3p",
  name: "周婷",
  email: "",
  phone: "",
  jobTitle: "",
  company: null,
  createdAt: "2026-12-12T10:00:00.000Z",
};

/** 联系人列表（拼音序是 李强 / 王芳 / 周婷）。 */
export const CONTACTS: { contacts: Contact[] } = {
  contacts: [WANG_CONTACT, LI_CONTACT, FREE_CONTACT],
};

/** 星河智造的联系人 tab：GET /api/contacts?companyId=（查询串的写法与 api.ts 的 withQuery 一致）。 */
export const COMPANY_CONTACTS_PATH = `/api/contacts?companyId=${COMPANY_ID}`;

/** 任务（AGI-5）的固定数据；日期用字符串日历日，格式语义见 features/tasks/lib/due.ts。 */
export const TASK_ID = "tsk_7fK3qQ9mZx2PwR5t";
export const TASK_DONE_ID = "tsk_5wEdRfTgYhUjIk2b";
export const TASK_ASSISTANT_ID = "tsk_9cDeFgHiJkLmNo3p";

const TASK_CREATED = "2026-12-14T10:22:00.000Z";
const TASK_UPDATED = "2026-12-15T18:03:00.000Z";

/** 未开始、普通、指派给自己、已关联星河智造。 */
export const TASK: Task = {
  id: TASK_ID,
  title: "发合同初稿",
  status: "not_started",
  due: { date: "2026-12-18", time: null },
  priority: "normal",
  assignee: { kind: "member", user: { ...SELF_PERSON, removed: false } },
  source: "user",
  links: [{ type: "company", id: COMPANY_ID, name: STAR_COMPANY.name }],
  notes: "",
  createdBy: { ...SELF_PERSON, removed: false },
  createdAt: TASK_CREATED,
  completedBy: null,
  completedAt: null,
  updatedBy: { ...SELF_PERSON, removed: false },
  updatedAt: TASK_UPDATED,
};

/** 已完成、高优先级、指派给他人。 */
export const TASK_DONE: Task = {
  id: TASK_DONE_ID,
  title: "寄出报价单",
  status: "done",
  due: { date: "2026-12-10", time: null },
  priority: "high",
  assignee: { kind: "member", user: { ...OTHER_PERSON, removed: false } },
  source: "user",
  links: [],
  notes: "",
  createdBy: { ...SELF_PERSON, removed: false },
  createdAt: TASK_CREATED,
  completedBy: { user: { ...SELF_PERSON, removed: false }, source: "user" },
  completedAt: "2026-12-15T09:00:00.000Z",
  updatedBy: { ...SELF_PERSON, removed: false },
  updatedAt: "2026-12-15T09:00:00.000Z",
};

/** 进行中、指派给助理、来源助理。 */
export const TASK_ASSISTANT: Task = {
  id: TASK_ASSISTANT_ID,
  title: "整理会议纪要要点",
  status: "in_progress",
  due: { date: "2026-12-17", time: "09:00" },
  priority: "low",
  assignee: { kind: "assistant" },
  source: "assistant",
  links: [],
  notes: "",
  createdBy: { ...SELF_PERSON, removed: false },
  createdAt: TASK_CREATED,
  completedBy: null,
  completedAt: null,
  updatedBy: { ...SELF_PERSON, removed: false },
  updatedAt: TASK_UPDATED,
};

/** 空任务列表（记录查询与默认 /api/tasks 的响应）。 */
export const EMPTY_TASKLIST: TaskList = {
  tasks: [],
  counts: { all: 0, notStarted: 0, inProgress: 0, done: 0 },
  facets: { memberIds: [], assistant: false, unassigned: false, removed: false },
};

/** 任务列表（按服务端排序：未完成在前按到期日升序，已完成在后）。 */
export const TASKS: TaskList = {
  tasks: [TASK_ASSISTANT, TASK, TASK_DONE],
  counts: { all: 3, notStarted: 1, inProgress: 1, done: 1 },
  facets: {
    memberIds: [OTHER_PERSON.id, SELF_PERSON.id],
    assistant: true,
    unassigned: false,
    removed: false,
  },
};

/** next-due 没有到期任务时的响应。 */
export const NEXT_DUE_NULL = { items: {} };

/** next-due 有到期任务时的响应（键与请求的 id 一致）。 */
export const NEXT_DUE: { items: Record<string, { task: NextDueItem } | null> } = {
  items: {
    [COMPANY_ID]: {
      task: {
        id: TASK_ID,
        title: TASK.title,
        due: { date: "2026-12-18", time: null },
        assignee: TASK.assignee,
      },
    },
  },
};

const ALL_COMPANY_IDS = COMPANIES.companies.map((company) => company.id).join(",");

/** 已登录页面共用的路由：会话 + 组织概览 + 我加入的组织 + 成员列表 + 客户档案 + 任务默认空。按需覆盖单个路径。 */
export function shellRoutes(overrides: Record<string, Route> = {}) {
  return {
    "/api/auth/me": () => jsonResponse(200, SESSION_INFO),
    "/api/organizations/current": () => jsonResponse(200, ORGANIZATION_OVERVIEW),
    "/api/organizations": () => jsonResponse(200, ORGANIZATIONS),
    "/api/organizations/current/members": () => jsonResponse(200, MEMBERS),
    "/api/organizations/current/people": () => jsonResponse(200, PEOPLE),
    "/api/companies": () => jsonResponse(200, COMPANIES),
    "/api/contacts": () => jsonResponse(200, CONTACTS),
    [`/api/companies/${COMPANY_ID}`]: () => jsonResponse(200, { company: STAR_COMPANY }),
    [COMPANY_CONTACTS_PATH]: () => jsonResponse(200, { contacts: [WANG_CONTACT] }),
    [`/api/contacts/${CONTACT_ID}`]: () => jsonResponse(200, { contact: WANG_CONTACT }),
    "/api/tasks": () => jsonResponse(200, EMPTY_TASKLIST),
    [`/api/tasks?record=${COMPANY_ID}`]: () => jsonResponse(200, EMPTY_TASKLIST),
    [`/api/tasks?record=${CONTACT_ID}`]: () => jsonResponse(200, EMPTY_TASKLIST),
    [`/api/tasks/${TASK_ID}`]: () => jsonResponse(200, { task: TASK }),
    [`/api/tasks/next-due?companies=${COMPANY_ID}`]: () => jsonResponse(200, NEXT_DUE_NULL),
    [`/api/tasks/next-due?contacts=${CONTACT_ID}`]: () => jsonResponse(200, NEXT_DUE_NULL),
    // api.ts 的 withTaskQuery 会把逗号编码成 %2C，登记的路径要一致
    [`/api/tasks/next-due?companies=${encodeURIComponent(ALL_COMPANY_IDS)}`]: () =>
      jsonResponse(200, NEXT_DUE_NULL),
    ...overrides,
  };
}

export const ERROR_401 = {
  error: { code: "UNAUTHORIZED", message: "请先登录", requestId: "req-1" },
};

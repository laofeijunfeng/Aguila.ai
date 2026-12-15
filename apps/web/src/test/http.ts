import type { Mock } from "vitest";
import { vi } from "vitest";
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

/** 已登录页面共用的路由：会话 + 组织概览 + 我加入的组织 + 成员列表。按需覆盖单个路径。 */
export function shellRoutes(overrides: Record<string, Route> = {}) {
  return {
    "/api/auth/me": () => jsonResponse(200, SESSION_INFO),
    "/api/organizations/current": () => jsonResponse(200, ORGANIZATION_OVERVIEW),
    "/api/organizations": () => jsonResponse(200, ORGANIZATIONS),
    "/api/organizations/current/members": () => jsonResponse(200, MEMBERS),
    ...overrides,
  };
}

export const ERROR_401 = {
  error: { code: "UNAUTHORIZED", message: "请先登录", requestId: "req-1" },
};

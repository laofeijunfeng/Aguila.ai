import type { Mock } from "vitest";
import { vi } from "vitest";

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

/** 已登录页面共用的两组路由：会话 + 组织概览（+ 成员列表）。按需覆盖单个路径。 */
export function shellRoutes(overrides: Record<string, Route> = {}) {
  return {
    "/api/auth/me": () => jsonResponse(200, SESSION_INFO),
    "/api/organizations/current": () => jsonResponse(200, ORGANIZATION_OVERVIEW),
    "/api/organizations/current/members": () => jsonResponse(200, MEMBERS),
    ...overrides,
  };
}

export const ORGANIZATION_OVERVIEW = {
  organization: { id: "org_7fK3qQ9mZx2PwR5t", name: "li.wei 的组织" },
  role: "admin",
  spaces: [{ id: "spc_7fK3qQ9mZx2PwR5t", name: "默认空间", isDefault: true, isCurrent: true }],
};

export const MEMBERS = {
  members: [
    {
      id: "mem_7fK3qQ9mZx2PwR5t",
      user: { id: "usr_7fK3qQ9mZx2PwR5t", email: "li.wei@example.com" },
      role: "admin",
      joinedAt: "2026-12-15T08:00:00.000Z",
    },
  ],
};

export const ERROR_401 = {
  error: { code: "UNAUTHORIZED", message: "请先登录", requestId: "req-1" },
};

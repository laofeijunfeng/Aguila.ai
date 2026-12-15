import { StrictMode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import App from "@/App";
import {
  jsonError,
  jsonResponse,
  mockRoutes,
  ORGANIZATION_OVERVIEW,
  OTHER_ORGANIZATION,
  SESSION_INFO,
  shellRoutes,
  type Route,
} from "@/test/http";

const SPACE_PATH = "/api/auth/me/space";
const OTHER_SPACE = OTHER_ORGANIZATION.spaces[0]!;

const HEALTH_OK = {
  status: "ok",
  version: "0.0.1",
  timestamp: "2026-12-15T00:00:00.000Z",
  uptimeSeconds: 1,
  checks: { database: { status: "ok", latencyMs: 2 } },
};

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderAt(path: string, routes: Record<string, Route>, { strict = false } = {}) {
  const fetchMock = mockRoutes(routes);
  vi.stubGlobal("fetch", fetchMock);
  const app = (
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>
  );
  render(strict ? <StrictMode>{app}</StrictMode> : app);
  return fetchMock;
}

/** 切换成功后的会话与组织数据：落到了另一个组织的空间。 */
const SWITCHED_SESSION = {
  ...SESSION_INFO,
  organization: { id: OTHER_ORGANIZATION.id, name: OTHER_ORGANIZATION.name },
  space: { id: OTHER_SPACE.id, name: OTHER_SPACE.name },
};
const SWITCHED_OVERVIEW = {
  organization: { id: OTHER_ORGANIZATION.id, name: OTHER_ORGANIZATION.name },
  role: "member",
  spaces: [{ ...OTHER_SPACE, isCurrent: true }],
};

describe("/spaces/:spaceId", () => {
  it("切换成功：先显示「正在进入空间…」，刷新会话与概览后回到 /，切换器显示新组织与空间", async () => {
    let switched = false;
    const fetchMock = renderAt(
      `/spaces/${OTHER_SPACE.id}`,
      shellRoutes({
        "/api/health": () => jsonResponse(200, HEALTH_OK),
        [SPACE_PATH]: (init) => {
          expect(init?.method).toBe("PUT");
          expect(init?.body).toBe(JSON.stringify({ spaceId: OTHER_SPACE.id }));
          switched = true;
          return jsonResponse(200, SWITCHED_SESSION);
        },
        "/api/auth/me": () => jsonResponse(200, switched ? SWITCHED_SESSION : SESSION_INFO),
        "/api/organizations/current": () =>
          jsonResponse(200, switched ? SWITCHED_OVERVIEW : ORGANIZATION_OVERVIEW),
      }),
    );
    expect(await screen.findByTestId("enter-space")).toHaveTextContent("正在进入空间…");
    expect(screen.getByTestId("enter-space")).toHaveAttribute("role", "status");
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/");
    expect(fetchMock).toHaveBeenCalledWith(SPACE_PATH, expect.objectContaining({ method: "PUT" }));
    await waitFor(() =>
      expect(screen.getByTestId("switcher-space")).toHaveTextContent(OTHER_SPACE.name),
    );
    expect(screen.getByTestId("switcher-organization")).toHaveTextContent(OTHER_ORGANIZATION.name);
  });

  it("不是成员（NOT_A_MEMBER）：应用壳内整页「你已不在「X」」+ 返回空间首页，标题带组织名；返回后标题恢复", async () => {
    renderAt(
      `/spaces/${OTHER_SPACE.id}`,
      shellRoutes({
        [SPACE_PATH]: () =>
          jsonError(403, "NOT_A_MEMBER", `你已不在「${OTHER_ORGANIZATION.name}」`, {
            organizationName: OTHER_ORGANIZATION.name,
          }),
      }),
    );
    const page = await screen.findByTestId("not-member-page");
    expect(
      within(page).getByRole("heading", {
        level: 1,
        name: `你已不在「${OTHER_ORGANIZATION.name}」`,
      }),
    ).toBeInTheDocument();
    expect(page).toHaveTextContent("你已被移出该组织。如需重新加入，请联系该组织的管理员。");
    expect(screen.getByRole("complementary", { name: "侧边栏" })).toBeInTheDocument();
    // 标题：{进不去的组织名} · {会话里的空间名} · Aguila
    expect(document.title).toBe(`${OTHER_ORGANIZATION.name} · ${SESSION_INFO.space.name} · Aguila`);

    fireEvent.click(within(page).getByRole("button", { name: "返回空间首页" }));
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/");
    expect(document.title).toBe(`${SESSION_INFO.space.name} · Aguila`);
  });

  it("其他失败（如空间不存在）：Toast「无法切换空间」「请稍后重试」并回到 /", async () => {
    renderAt(
      `/spaces/${OTHER_SPACE.id}`,
      shellRoutes({
        "/api/health": () => jsonResponse(200, HEALTH_OK),
        [SPACE_PATH]: () => jsonError(404, "NOT_FOUND", "空间不存在"),
      }),
    );
    expect(await screen.findByText("无法切换空间")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/");
  });

  it("StrictMode（开发态会双跑 effect）下也只切一次，结论照常落地", async () => {
    const fetchMock = renderAt(
      `/spaces/${OTHER_SPACE.id}`,
      shellRoutes({
        [SPACE_PATH]: () =>
          jsonError(403, "NOT_A_MEMBER", `你已不在「${OTHER_ORGANIZATION.name}」`, {
            organizationName: OTHER_ORGANIZATION.name,
          }),
      }),
      { strict: true },
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: `你已不在「${OTHER_ORGANIZATION.name}」`,
      }),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([path]) => path === SPACE_PATH)).toHaveLength(1);
  });
});

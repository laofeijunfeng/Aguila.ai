import { act, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import App from "./App";
import { SESSION_EXPIRED_EVENT } from "./lib/api";
import {
  ERROR_401,
  jsonResponse,
  mockRoutes,
  ORGANIZATION_OVERVIEW,
  SESSION_INFO,
  shellRoutes,
} from "./test/http";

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

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const authedRoutes = () =>
  mockRoutes(
    shellRoutes({
      "/api/health": () => jsonResponse(200, HEALTH_OK),
    }),
  );

describe("App 路由与会话", () => {
  it("未登录打开任意受保护页面 → 回到登录页第 1 步", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes(
        shellRoutes({
          "/api/auth/me": () => jsonResponse(401, ERROR_401),
          "/api/health": () => jsonResponse(200, HEALTH_OK),
        }),
      ),
    );
    renderAt("/settings");
    expect(
      await screen.findByRole("heading", { level: 1, name: "登录或注册" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/login");
    expect(screen.queryByRole("complementary", { name: "侧边栏" })).not.toBeInTheDocument();
  });

  it("已登录：/ 显示布局壳与系统状态，侧栏有切换器、导航、登录邮箱与主题切换", async () => {
    vi.stubGlobal("fetch", authedRoutes());
    renderAt("/");
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "侧边栏" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "概览" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "设置" })).not.toHaveAttribute("aria-current");
    expect(screen.getByTestId("switcher-organization")).toHaveTextContent(
      SESSION_INFO.organization.name,
    );
    expect(screen.getByTestId("switcher-space")).toHaveTextContent(SESSION_INFO.space.name);
    expect(screen.getByTestId("sidebar-email")).toHaveTextContent(SESSION_INFO.user.email);
    expect(screen.getByTestId("sidebar-user")).toHaveAccessibleName(
      `${SESSION_INFO.user.email}，账户设置`,
    );
    expect(screen.getByRole("button", { name: /切换到.+主题/ })).toBeInTheDocument();
    // 侧栏不再放 logo 字标与版本号（design-system「应用壳与导航」）；版本号只在系统状态卡里
    const sidebar = screen.getByRole("complementary", { name: "侧边栏" });
    expect(within(sidebar).queryByText(/Aguila 0\.0\.1/)).not.toBeInTheDocument();
    expect(within(sidebar).queryByText("Aguila", { exact: true })).not.toBeInTheDocument();
  });

  it("浏览器标题：空间页「{空间名} · Aguila」，设置页「设置 · {空间名} · Aguila」", async () => {
    vi.stubGlobal("fetch", authedRoutes());
    renderAt("/settings/organization");
    await screen.findByRole("heading", { level: 1, name: "设置" });
    expect(document.title).toBe(`设置 · ${SESSION_INFO.space.name} · Aguila`);
  });

  it("已登录访问 /login → 回到 /", async () => {
    vi.stubGlobal("fetch", authedRoutes());
    renderAt("/login");
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/");
  });

  it("/settings 可直达：显示设置·账户，分区导航「账户」为当前页", async () => {
    vi.stubGlobal("fetch", authedRoutes());
    renderAt("/settings");
    expect(await screen.findByRole("heading", { level: 1, name: "设置" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "退出登录" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "设置" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "账户" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "组织设置" })).not.toHaveAttribute("aria-current");
  });

  it("/settings/organization 可直达：组织设置三张卡，分区导航「组织设置」为当前页", async () => {
    vi.stubGlobal("fetch", authedRoutes());
    renderAt("/settings/organization");
    expect(
      await screen.findByText("组织名称", { selector: "[data-slot=card-title]" }),
    ).toBeVisible();
    expect(screen.getByText("成员", { selector: "[data-slot=card-title]" })).toBeVisible();
    expect(screen.getByText("空间", { selector: "[data-slot=card-title]" })).toBeVisible();
    expect(screen.getByRole("link", { name: "组织设置" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "账户" })).not.toHaveAttribute("aria-current");
  });

  it("任意接口 401 → 回登录页并提示登录状态已失效", async () => {
    vi.stubGlobal("fetch", authedRoutes());
    renderAt("/");
    await screen.findByRole("heading", { level: 1, name: "系统状态" });
    act(() => window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT)));
    expect(await screen.findByText("登录状态已失效，请重新用邮箱验证码登录。")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "登录或注册" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/login");
    expect(screen.queryByRole("complementary", { name: "侧边栏" })).not.toBeInTheDocument();
  });

  it("未知路径 → 回到 /", async () => {
    vi.stubGlobal("fetch", authedRoutes());
    renderAt("/nope");
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/");
  });

  it("概览加载失败：切换器退回会话里的空间名，不白屏；系统状态照常", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes(
        shellRoutes({
          "/api/health": () => jsonResponse(200, HEALTH_OK),
          "/api/organizations/current": () =>
            jsonResponse(500, {
              error: {
                code: "INTERNAL_ERROR",
                message: "服务暂时不可用，请稍后重试",
                requestId: "r",
              },
            }),
        }),
      ),
    );
    renderAt("/");
    await waitFor(() => expect(screen.getByTestId("switcher-space")).toHaveTextContent("默认空间"));
    expect(screen.getByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByTestId("switcher-space")).not.toHaveTextContent(
      ORGANIZATION_OVERVIEW.spaces[0].id,
    );
  });
});

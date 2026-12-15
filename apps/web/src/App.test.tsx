import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import App from "./App";
import { SESSION_EXPIRED_EVENT } from "./lib/api";
import { ERROR_401, SESSION_INFO, jsonResponse, mockRoutes } from "./test/http";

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

describe("App 路由与会话", () => {
  it("未登录打开任意受保护页面 → 回到登录页第 1 步", async () => {
    vi.stubGlobal("fetch", mockRoutes({ "/api/auth/me": () => jsonResponse(401, ERROR_401) }));
    renderAt("/settings");
    expect(
      await screen.findByRole("heading", { level: 1, name: "登录或注册" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/login");
    expect(screen.queryByRole("complementary", { name: "侧边栏" })).not.toBeInTheDocument();
  });

  it("已登录：/ 显示布局壳与系统状态，侧栏带登录邮箱与「设置」导航", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(200, SESSION_INFO),
        "/api/health": () => jsonResponse(200, HEALTH_OK),
      }),
    );
    renderAt("/");
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "概览" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "设置" })).not.toHaveAttribute("aria-current");
    expect(screen.getByText(SESSION_INFO.user.email)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /切换到.+主题/ })).toBeInTheDocument();
  });

  it("已登录访问 /login → 回到 /", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(200, SESSION_INFO),
        "/api/health": () => jsonResponse(200, HEALTH_OK),
      }),
    );
    renderAt("/login");
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/");
  });

  it("/settings 可直达：显示设置·账户", async () => {
    vi.stubGlobal("fetch", mockRoutes({ "/api/auth/me": () => jsonResponse(200, SESSION_INFO) }));
    renderAt("/settings");
    expect(await screen.findByRole("heading", { level: 1, name: "设置" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "退出登录" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "设置" })).toHaveAttribute("aria-current", "page");
  });

  it("任意接口 401 → 回登录页并提示登录状态已失效", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(200, SESSION_INFO),
        "/api/health": () => jsonResponse(200, HEALTH_OK),
      }),
    );
    renderAt("/");
    await screen.findByRole("heading", { level: 1, name: "系统状态" });
    act(() => window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT)));
    expect(await screen.findByText("登录状态已失效，请重新用邮箱验证码登录。")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "登录或注册" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/login");
  });

  it("未知路径 → 回到 /", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(200, SESSION_INFO),
        "/api/health": () => jsonResponse(200, HEALTH_OK),
      }),
    );
    renderAt("/nope");
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/");
  });
});

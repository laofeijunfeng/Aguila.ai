import { render, screen } from "@testing-library/react";
import App from "./App";
import { describe, expect, it, vi } from "vitest";

const okBody = {
  status: "ok",
  version: "0.0.1",
  timestamp: "2026-12-15T00:00:00.000Z",
  uptimeSeconds: 1,
  checks: { database: { status: "ok", latencyMs: 2 } },
};

describe("App", () => {
  it("渲染布局壳：侧栏、品牌、导航与页面标题", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(okBody),
          }) as unknown as Response,
      ),
    );
    render(<App />);
    expect(screen.getByRole("complementary", { name: "侧边栏" })).toBeInTheDocument();
    expect(screen.getByText("Aguila")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "概览" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /切换到.+主题/ })).toBeInTheDocument();
    expect(await screen.findByText("正常")).toBeInTheDocument();
  });
});

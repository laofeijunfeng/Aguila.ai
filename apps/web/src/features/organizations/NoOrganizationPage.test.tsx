import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import App from "@/App";
import {
  jsonError,
  jsonResponse,
  mockRoutes,
  SESSION_INFO,
  SESSION_WITHOUT_ORGANIZATION,
  shellRoutes,
} from "@/test/http";

const HEALTH_OK = {
  status: "ok",
  version: "0.0.1",
  timestamp: "2026-12-15T00:00:00.000Z",
  uptimeSeconds: 1,
  checks: { database: { status: "ok", latencyMs: 2 } },
};

function renderNoOrganization(overrides: Record<string, Parameters<typeof mockRoutes>[0][string]>) {
  const fetchMock = mockRoutes(
    shellRoutes({
      "/api/auth/me": () => jsonResponse(200, SESSION_WITHOUT_ORGANIZATION),
      "/api/health": () => jsonResponse(200, HEALTH_OK),
      ...overrides,
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  render(
    <MemoryRouter initialEntries={["/"]}>
      <App />
    </MemoryRouter>,
  );
  return fetchMock;
}

describe("NoOrganizationPage", () => {
  it("创建成功：创建中按钮禁用并显示「创建中…」；建好后刷新会话进入应用壳，页面消失", async () => {
    let created = false;
    let resolveCreate!: (value: Response) => void;
    const fetchMock = renderNoOrganization({
      "/api/organizations": (init) => {
        expect(init?.method).toBe("POST");
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        });
      },
      "/api/auth/me": () =>
        jsonResponse(200, created ? SESSION_INFO : SESSION_WITHOUT_ORGANIZATION),
    });
    const create = await screen.findByRole("button", { name: "创建组织" });
    expect(screen.getByTestId("no-organization-page")).toHaveTextContent("你已不在任何组织");
    expect(screen.queryByRole("complementary", { name: "侧边栏" })).not.toBeInTheDocument();

    fireEvent.click(create);
    expect(await screen.findByRole("button", { name: "创建中…" })).toBeDisabled();
    expect(screen.getByText("Aguila", { exact: true })).toBeInTheDocument();
    await act(async () => {
      created = true;
      resolveCreate(jsonResponse(201, SESSION_INFO));
    });
    expect(await screen.findByRole("heading", { level: 1, name: "系统状态" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "侧边栏" })).toBeInTheDocument();
    expect(screen.queryByTestId("no-organization-page")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/organizations",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("创建失败：Toast「无法创建组织」「请稍后重试」，按钮恢复可重试，仍停在这一页", async () => {
    renderNoOrganization({
      "/api/organizations": () => jsonError(500, "INTERNAL_ERROR", "服务暂时不可用"),
    });
    fireEvent.click(await screen.findByRole("button", { name: "创建组织" }));
    expect(await screen.findByText("无法创建组织")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "创建组织" })).toBeEnabled();
    expect(screen.getByTestId("no-organization-page")).toBeInTheDocument();
    expect(document.title).toBe("Aguila");
  });
});

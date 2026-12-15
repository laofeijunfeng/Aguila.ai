import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HealthPage } from "./HealthPage";
import { describe, expect, it, vi } from "vitest";

const okBody = {
  status: "ok",
  version: "0.0.1",
  timestamp: "2026-12-15T00:00:00.000Z",
  uptimeSeconds: 12.3,
  checks: { database: { status: "ok", latencyMs: 4 } },
};

const jsonResponse = (status: number, body: unknown) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  }) as unknown as typeof fetch;

describe("HealthPage", () => {
  it("健康检查成功时显示「正常」与后端/数据库已连接", async () => {
    const fetchMock = vi.fn().mockReturnValue(jsonResponse(200, okBody));
    vi.stubGlobal("fetch", fetchMock);
    render(<HealthPage />);
    expect(await screen.findByText("正常")).toBeInTheDocument();
    expect(await screen.findAllByText("已连接")).toHaveLength(2);
    expect(screen.getByText("4 毫秒")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
  });

  it("后端不可达时显示可见错误与重试按钮，点击重试会再次请求", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);
    render(<HealthPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("无法连接后端服务");
    expect(screen.getByText("请确认后端服务已启动，然后重新检查。")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重新检查" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("后端返回 503 degraded 时提示数据库不可用", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(
        jsonResponse(503, {
          ...okBody,
          status: "degraded",
          checks: { database: { status: "error", latencyMs: 2001 } },
        }),
      ),
    );
    render(<HealthPage />);
    expect(await screen.findByText("服务状态异常")).toBeInTheDocument();
    expect(screen.getByText("不可用")).toBeInTheDocument();
    expect(screen.getByText("异常")).toBeInTheDocument();
  });

  it("加载中显示检查中与 Spinner 文案", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    render(<HealthPage />);
    expect(screen.getByText("检查中…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新检查" })).toBeDisabled();
  });

  it("响应格式不合法时按不可达处理，不白屏", async () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(jsonResponse(200, { hello: "world" })));
    render(<HealthPage />);
    expect(await screen.findByText("无法连接后端服务")).toBeInTheDocument();
  });
});

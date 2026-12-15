import { describe, expect, it, vi } from "vitest";
import { ArgumentsHost, BadRequestException, NotFoundException } from "@nestjs/common";
import type { Response } from "express";
import { ApiException } from "./api.exception.js";
import { HttpErrorFilter } from "./http-error.filter.js";

function hostFor(request: Record<string, unknown>, response: Partial<Response>): ArgumentsHost {
  return {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    switchToRpc: () => ({}) as never,
    switchToWs: () => ({}) as never,
    getArgs: () => [] as never,
    getClass: () => HttpErrorFilter,
    getHandler: () => () => undefined,
    getType: () => "http",
  } as unknown as ArgumentsHost;
}

describe("HttpErrorFilter", () => {
  const run = (
    exception: unknown,
    request: Record<string, unknown> = { method: "GET", url: "/api/x" },
  ) => {
    const json = vi.fn();
    const setHeader = vi.fn().mockReturnValue({ json });
    const status = vi.fn().mockReturnValue({ setHeader, json });
    const filter = new HttpErrorFilter();
    filter.catch(
      exception,
      hostFor({ headers: {}, ...request }, { status } as unknown as Response),
    );
    return { status, setHeader, json };
  };

  it("未知异常映射为 500 通用文案，不泄露内部信息", () => {
    const { status, json } = run(new Error("connect ECONNREFUSED postgres://u:secret@db"));
    expect(status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(json.mock.calls[0][0])).not.toContain("secret");
    expect(json.mock.calls[0][0]).toEqual({
      error: expect.objectContaining({
        code: "INTERNAL_ERROR",
        message: "服务暂时不可用，请稍后重试",
      }),
    });
  });

  it("404 生成 requestId 并写回响应头", () => {
    const { status, setHeader, json } = run(new NotFoundException("No route"), {
      method: "GET",
      url: "/api/nope",
    });
    expect(status).toHaveBeenCalledWith(404);
    const body = json.mock.calls[0][0] as { error: { code: string; requestId: string } };
    expect(body.error.code).toBe("NOT_FOUND");
    expect(setHeader).toHaveBeenCalledWith("X-Request-Id", body.error.requestId);
  });

  it("沿用请求上已有的 requestId", () => {
    const { json } = run(new NotFoundException(), { method: "GET", url: "/api/x", id: "req-123" });
    expect((json.mock.calls[0][0] as { error: { requestId: string } }).error.requestId).toBe(
      "req-123",
    );
  });

  it("ValidationPipe 的 400 保留字段错误列表", () => {
    const { status, json } = run(new BadRequestException(["name must be a string"]));
    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0][0]).toEqual({
      error: expect.objectContaining({
        code: "VALIDATION_ERROR",
        details: ["name must be a string"],
      }),
    });
  });

  it("ApiException 原样输出 code / message / details", () => {
    const { status, json } = run(
      new ApiException(409, "SPACE_LIMIT", "0.0.1 每个组织只能有一个空间", { max: 1 }),
    );
    expect(status).toHaveBeenCalledWith(409);
    expect(json.mock.calls[0][0]).toEqual({
      error: expect.objectContaining({
        code: "SPACE_LIMIT",
        message: "0.0.1 每个组织只能有一个空间",
        details: { max: 1 },
      }),
    });
  });
});

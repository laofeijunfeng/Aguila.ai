import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, api, SESSION_EXPIRED_EVENT, SESSION_PATH } from "./api";
import { jsonResponse } from "@/test/http";

const schema = z.object({ ok: z.boolean() });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api", () => {
  it("2xx：Zod 校验通过才返回；204 返回 undefined", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(200, { ok: true })));
    expect((await api("/api/x", schema)).value).toEqual({ ok: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(204, null)));
    expect((await api("/api/x", z.undefined(), { method: "POST" })).value).toBeUndefined();
  });

  it("2xx 但体不认识 → BAD_RESPONSE（不把未知形状交给调用方）", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(200, { hello: 1 })));
    await expect(api("/api/x", schema)).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });

  it("非 2xx：解析统一错误体为 ApiError；体不合法用通用文案", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(400, {
          error: { code: "OTP_INCORRECT", message: "验证码不正确", details: { x: 1 } },
        }),
      ),
    );
    const failure = await api("/api/x", schema).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 400,
      code: "OTP_INCORRECT",
      message: "验证码不正确",
      details: { x: 1 },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(502, "bad gateway")));
    await expect(api("/api/x", schema)).rejects.toMatchObject({ status: 502, code: "HTTP_ERROR" });
  });

  it("401：除当前会话接口外都广播会话失效", async () => {
    const expired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(401, { error: { code: "UNAUTHORIZED", message: "请先登录" } }),
        ),
    );
    await api(SESSION_PATH, schema).catch(() => undefined);
    expect(expired).not.toHaveBeenCalled();
    await api("/api/other", schema).catch(() => undefined);
    expect(expired).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  });

  it("网络失败 → NETWORK_ERROR，文案可直接给用户", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(api("/api/x", schema)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      message: "无法连接服务，请检查网络后重试",
    });
  });
});

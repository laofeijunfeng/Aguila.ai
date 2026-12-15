import { describe, it, expect } from "vitest";
import { resolveRequestId } from "./request-id.js";

describe("resolveRequestId", () => {
  it("接受合法的外部 ID", () => {
    expect(resolveRequestId("req-abc_123")).toBe("req-abc_123");
    expect(resolveRequestId(["req-1", "req-2"])).toBe("req-1");
  });

  it("拒绝含换行 / 空格的注入尝试并改为生成 UUID", () => {
    const id = resolveRequestId("abc\ninjected");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(resolveRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

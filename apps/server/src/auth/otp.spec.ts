import { describe, expect, it } from "vitest";
import { codeMatches, generateCode, hashCode } from "./otp.js";

const SECRET = "unit-test-secret-0123456789-0123456789-01";

describe("验证码", () => {
  it("始终是 6 位数字（含前导零）", () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateCode()).toMatch(/^\d{6}$/);
    }
  });

  it("库里只存 HMAC：哈希不是明文，且同一验证码对不同邮箱哈希不同", () => {
    const hash = hashCode(SECRET, "li.wei@example.com", "012345");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("012345");
    expect(hashCode(SECRET, "other@example.com", "012345")).not.toBe(hash);
  });

  it("常量时间比对：正确通过，错误拒绝，格式异常的存储值也拒绝", () => {
    const email = "li.wei@example.com";
    const stored = hashCode(SECRET, email, "012345");
    expect(codeMatches(SECRET, email, "012345", stored)).toBe(true);
    expect(codeMatches(SECRET, email, "012346", stored)).toBe(false);
    expect(codeMatches(SECRET, "other@example.com", "012345", stored)).toBe(false);
    expect(codeMatches(SECRET, email, "012345", "not-hex")).toBe(false);
  });
});

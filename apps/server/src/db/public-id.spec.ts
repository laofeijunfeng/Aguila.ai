import { describe, expect, it } from "vitest";
import {
  isPublicId,
  isPublicIdOf,
  newPublicId,
  PUBLIC_ID_PATTERN,
  publicIdPattern,
} from "./public-id.js";

describe("对外 id", () => {
  it("形态固定为 实体前缀 + 16 位 base62", () => {
    for (const kind of ["usr", "org", "spc", "mem"] as const) {
      const id = newPublicId(kind);
      expect(id).toMatch(new RegExp(publicIdPattern(kind)));
      expect(id.length).toBe(kind.length + 1 + 16);
    }
    expect(newPublicId("usr")).not.toBe(newPublicId("usr"));
  });

  it("按实体前缀区分，用户 id 不能冒充空间 id", () => {
    const userId = newPublicId("usr");
    expect(isPublicId(userId)).toBe(true);
    expect(isPublicIdOf("usr", userId)).toBe(true);
    expect(isPublicIdOf("spc", userId)).toBe(false);
    expect(isPublicIdOf("spc", "spc_123")).toBe(false);
    expect(isPublicId("1")).toBe(false);
    expect(isPublicId(undefined)).toBe(false);
  });

  it("入参正则与生成规则一致", () => {
    expect(new RegExp(PUBLIC_ID_PATTERN).test(newPublicId("mem"))).toBe(true);
    expect(new RegExp(PUBLIC_ID_PATTERN).test("usr_" + "a".repeat(15))).toBe(false);
    expect(new RegExp(PUBLIC_ID_PATTERN).test("xyz_" + "a".repeat(16))).toBe(false);
  });
});

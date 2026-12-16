import { describe, expect, it } from "vitest";
import { companyUrl, isValidDomain, normalizeDomain } from "./domain";

describe("normalizeDomain", () => {
  it("trim、去协议、截掉路径 / 查询 / 锚点、转小写（协议不分大小写）", () => {
    expect(normalizeDomain("  ACME.com ")).toBe("acme.com");
    expect(normalizeDomain("https://Example.com")).toBe("example.com");
    expect(normalizeDomain("HTTP://Example.com")).toBe("example.com");
    expect(normalizeDomain("https://example.com/pricing?from=crm#top")).toBe("example.com");
    expect(normalizeDomain("example.com:8080")).toBeNull();
  });

  it("空串表示没填；不是主机名格式或超过 253 字符返回 null", () => {
    expect(normalizeDomain("")).toBe("");
    expect(normalizeDomain("   ")).toBe("");
    expect(normalizeDomain("https://")).toBeNull();
    expect(normalizeDomain("not a domain")).toBeNull();
    expect(normalizeDomain("-bad.com")).toBeNull();
    expect(normalizeDomain("bad..com")).toBeNull();
    expect(normalizeDomain("x".repeat(250) + ".com")).toBeNull();
    expect(normalizeDomain("xn--fsq.com")).toBe("xn--fsq.com");
  });
});

describe("isValidDomain / companyUrl", () => {
  it("空值算有效；规范化后不合法才算无效", () => {
    expect(isValidDomain("")).toBe(true);
    expect(isValidDomain(" https://ACME.com/path ")).toBe(true);
    expect(isValidDomain("nope!")).toBe(false);
  });

  it("没写协议时补 https://，写了协议保持原样", () => {
    expect(companyUrl("acme.com")).toBe("https://acme.com");
    expect(companyUrl("http://acme.com")).toBe("http://acme.com");
  });
});

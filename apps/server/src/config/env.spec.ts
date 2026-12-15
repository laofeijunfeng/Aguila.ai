import { describe, it, expect } from "vitest";
import { parseEnv } from "./env.js";

const AUTH_SECRET = "x".repeat(32);
const valid = {
  DATABASE_URL: "postgres://user:secret@localhost:5432/aguila",
  FILE_STORAGE_DIR: "./.data/files",
  AUTH_SECRET,
  MAIL_TRANSPORT: "file",
};

describe("parseEnv", () => {
  it("缺少 DATABASE_URL 时失败并只报字段名", () => {
    expect(() =>
      parseEnv({ FILE_STORAGE_DIR: "./x", AUTH_SECRET, MAIL_TRANSPORT: "file" }),
    ).toThrow(/DATABASE_URL/);
  });

  it("DATABASE_URL 非 postgres 协议时拒绝", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: "mysql://user:secret@localhost/db" })).toThrow(
      /DATABASE_URL.*postgres/,
    );
  });

  it("错误信息不回显连接串里的密码与 AUTH_SECRET", () => {
    let message = "";
    try {
      parseEnv({ ...valid, DATABASE_URL: "not-a-url-secret", AUTH_SECRET: "short-secret" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toContain("secret");
  });

  it("合法输入返回默认端口与日志级别", () => {
    expect(parseEnv(valid)).toEqual({
      NODE_ENV: "development",
      PORT: 3000,
      LOG_LEVEL: "info",
      DATABASE_URL: valid.DATABASE_URL,
      FILE_STORAGE_DIR: valid.FILE_STORAGE_DIR,
      AUTH_SECRET,
      MAIL_TRANSPORT: "file",
      SMTP_PORT: 587,
      SMTP_SECURE: false,
    });
  });

  it("PORT 为字符串时转为数字，越界时拒绝", () => {
    expect(parseEnv({ ...valid, PORT: "4000" }).PORT).toBe(4000);
    expect(() => parseEnv({ ...valid, PORT: "70000" })).toThrow(/PORT/);
  });
});

describe("parseEnv：认证与发信", () => {
  it("AUTH_SECRET 缺失或过短时拒绝，且错误只列字段名", () => {
    expect(() => parseEnv({ ...valid, AUTH_SECRET: undefined })).toThrow(/AUTH_SECRET/);
    try {
      parseEnv({ ...valid, AUTH_SECRET: "too-short-value" });
    } catch (error) {
      expect((error as Error).message).not.toContain("too-short-value");
    }
  });

  it("MAIL_TRANSPORT=smtp 时 SMTP_HOST 与 MAIL_FROM 必填", () => {
    expect(() => parseEnv({ ...valid, MAIL_TRANSPORT: "smtp" })).toThrow(/SMTP_HOST/);
    expect(() => parseEnv({ ...valid, MAIL_TRANSPORT: "smtp" })).toThrow(/MAIL_FROM/);
    const env = parseEnv({
      ...valid,
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "465",
      SMTP_SECURE: "true",
      SMTP_USER: "u",
      SMTP_PASS: "p",
      MAIL_FROM: "Aguila <no-reply@example.com>",
    });
    expect(env.SMTP_PORT).toBe(465);
    expect(env.SMTP_SECURE).toBe(true);
  });

  it('SMTP_SECURE 只认 "true" / "1"，"false" 不会被当成 true', () => {
    expect(parseEnv({ ...valid, SMTP_SECURE: "false" }).SMTP_SECURE).toBe(false);
    expect(parseEnv({ ...valid, SMTP_SECURE: "1" }).SMTP_SECURE).toBe(true);
  });

  it("production 不允许 file 出站", () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: "production" })).toThrow(/MAIL_TRANSPORT/);
  });

  it("production 不能沿用 .env.example 里的占位 AUTH_SECRET", () => {
    const smtp = {
      ...valid,
      NODE_ENV: "production",
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.example.com",
      MAIL_FROM: "Aguila <no-reply@example.com>",
    } as const;
    expect(() =>
      parseEnv({ ...smtp, AUTH_SECRET: "change-me-to-a-random-value-of-at-least-32-chars" }),
    ).toThrow(/AUTH_SECRET/);
    expect(() => parseEnv({ ...smtp, AUTH_SECRET })).not.toThrow();
  });

  it("MAIL_TRANSPORT 缺省为 smtp", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: valid.DATABASE_URL,
        FILE_STORAGE_DIR: valid.FILE_STORAGE_DIR,
        AUTH_SECRET,
      }),
    ).toThrow(/SMTP_HOST/);
  });
});

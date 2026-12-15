import { describe, it, expect } from "vitest";
import { parseEnv } from "./env.js";

const valid = {
  DATABASE_URL: "postgres://user:secret@localhost:5432/aguila",
  FILE_STORAGE_DIR: "./.data/files",
};

describe("parseEnv", () => {
  it("缺少 DATABASE_URL 时失败并只报字段名", () => {
    expect(() => parseEnv({ FILE_STORAGE_DIR: "./x" })).toThrow(/DATABASE_URL/);
  });

  it("DATABASE_URL 非 postgres 协议时拒绝", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: "mysql://user:secret@localhost/db" })).toThrow(
      /DATABASE_URL.*postgres/,
    );
  });

  it("错误信息不回显连接串里的密码", () => {
    let message = "";
    try {
      parseEnv({ ...valid, DATABASE_URL: "not-a-url-secret" });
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
    });
  });

  it("PORT 为字符串时转为数字，越界时拒绝", () => {
    expect(parseEnv({ ...valid, PORT: "4000" }).PORT).toBe(4000);
    expect(() => parseEnv({ ...valid, PORT: "70000" })).toThrow(/PORT/);
  });
});

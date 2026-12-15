import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import type { EnvService } from "../config/env.service.js";
import { buildPinoHttpOptions } from "./logging.js";

describe("访问日志脱敏", () => {
  it("authorization / cookie 请求头与 set-cookie 响应头都不会进入日志", () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });
    const env = { logLevel: "info", nodeEnv: "test" } as EnvService;
    const logger = pino(buildPinoHttpOptions(env), stream);
    logger.info({
      req: {
        headers: { authorization: "Bearer SECRET_AUTH", cookie: "aguila_session=SECRET_COOKIE" },
      },
      res: { headers: { "set-cookie": ["aguila_session=SECRET_SESSION; Path=/"] } },
    });
    const output = lines.join("");
    expect(output).not.toContain("SECRET_AUTH");
    expect(output).not.toContain("SECRET_COOKIE");
    expect(output).not.toContain("SECRET_SESSION");
    expect(output).toContain('"req"');
  });
});

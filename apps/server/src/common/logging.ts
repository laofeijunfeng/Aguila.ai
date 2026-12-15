import type { IncomingMessage, ServerResponse } from "node:http";
import type { EnvService } from "../config/env.service.js";
import { REQUEST_ID_HEADER, resolveRequestId } from "./request-id.js";

export interface PinoHttpOptions {
  level: string;
  genReqId: (req: IncomingMessage, res: ServerResponse) => string;
  autoLogging: { ignore: (req: IncomingMessage) => boolean };
  redact: { paths: string[]; remove: boolean };
  transport?: { target: string; options: Record<string, unknown> };
}

/** 日志：生产 JSON；开发 pino-pretty；脱敏 authorization / cookie；健康检查不记访问日志。 */
export function buildPinoHttpOptions(env: EnvService): PinoHttpOptions {
  const options: PinoHttpOptions = {
    level: env.logLevel,
    genReqId: (req, res) => {
      const headers = req.headers as Record<string, string | string[] | undefined>;
      const id = resolveRequestId(headers[REQUEST_ID_HEADER]);
      res.setHeader("X-Request-Id", id);
      return id;
    },
    autoLogging: {
      ignore: (req) => (req.url ?? "").startsWith("/api/health"),
    },
    // pino 默认会记录响应头；登录响应的 Set-Cookie 带会话 token，必须和其他凭据头一样整体移除
    redact: {
      paths: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
      remove: true,
    },
  };
  if (env.nodeEnv === "development") {
    options.transport = {
      target: "pino-pretty",
      options: { colorize: true, translateTime: "SYS:HH:MM:ss.l", ignore: "pid,hostname" },
    };
  }
  return options;
}

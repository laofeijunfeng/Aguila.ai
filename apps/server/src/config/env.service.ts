import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "./env.js";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

@Injectable()
export class EnvService {
  readonly nodeEnv: Env["NODE_ENV"];
  readonly port: number;
  readonly logLevel: Env["LOG_LEVEL"];
  readonly databaseUrl: string;
  readonly fileStorageDir: string;
  readonly authSecret: string;
  readonly mailTransport: Env["MAIL_TRANSPORT"];
  readonly smtp: SmtpConfig;
  /** Express `trust proxy` 取值；未配置时不信任任何代理头。 */
  readonly trustProxy: string | undefined;

  constructor(config: ConfigService<Env, true>) {
    this.nodeEnv = config.get("NODE_ENV", { infer: true });
    this.port = config.get("PORT", { infer: true });
    this.logLevel = config.get("LOG_LEVEL", { infer: true });
    this.databaseUrl = config.get("DATABASE_URL", { infer: true });
    this.fileStorageDir = config.get("FILE_STORAGE_DIR", { infer: true });
    this.authSecret = config.get("AUTH_SECRET", { infer: true });
    this.mailTransport = config.get("MAIL_TRANSPORT", { infer: true });
    this.smtp = {
      host: config.get("SMTP_HOST", { infer: true }) ?? "",
      port: config.get("SMTP_PORT", { infer: true }),
      secure: config.get("SMTP_SECURE", { infer: true }),
      user: config.get("SMTP_USER", { infer: true }),
      pass: config.get("SMTP_PASS", { infer: true }),
      from: config.get("MAIL_FROM", { infer: true }) ?? "",
    };
    this.trustProxy = config.get("TRUST_PROXY", { infer: true });
  }
}

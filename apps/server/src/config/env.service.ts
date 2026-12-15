import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "./env.js";

@Injectable()
export class EnvService {
  readonly nodeEnv: Env["NODE_ENV"];
  readonly port: number;
  readonly logLevel: Env["LOG_LEVEL"];
  readonly databaseUrl: string;
  readonly fileStorageDir: string;

  constructor(config: ConfigService<Env, true>) {
    this.nodeEnv = config.get("NODE_ENV", { infer: true });
    this.port = config.get("PORT", { infer: true });
    this.logLevel = config.get("LOG_LEVEL", { infer: true });
    this.databaseUrl = config.get("DATABASE_URL", { infer: true });
    this.fileStorageDir = config.get("FILE_STORAGE_DIR", { infer: true });
  }
}

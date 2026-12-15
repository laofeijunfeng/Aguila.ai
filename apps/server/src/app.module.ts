import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER } from "@nestjs/core";
import { LoggerModule } from "nestjs-pino";
import { join } from "node:path";
import { HttpErrorFilter } from "./common/http-error.filter.js";
import { buildPinoHttpOptions } from "./common/logging.js";
import { EnvModule } from "./config/env.module.js";
import { parseEnv, repoRoot } from "./config/env.js";
import { EnvService } from "./config/env.service.js";
import { DbModule } from "./db/db.module.js";
import { HealthModule } from "./health/health.module.js";
import { StorageModule } from "./storage/storage.module.js";
import { WorkspaceModule } from "./workspace/workspace.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: [join(repoRoot, ".env"), join(process.cwd(), ".env")],
      validate: (raw: Record<string, unknown>) => parseEnv(raw),
    }),
    LoggerModule.forRootAsync({
      imports: [EnvModule],
      inject: [EnvService],
      useFactory: (env: EnvService) => ({ pinoHttp: buildPinoHttpOptions(env) }),
    }),
    DbModule,
    StorageModule,
    WorkspaceModule,
    HealthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: HttpErrorFilter }],
})
export class AppModule {}

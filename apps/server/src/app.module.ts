import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { LoggerModule } from "nestjs-pino";
import { join } from "node:path";
import { AuthGuard } from "./auth/auth.guard.js";
import { AuthModule } from "./auth/auth.module.js";
import { HttpErrorFilter } from "./common/http-error.filter.js";
import { buildPinoHttpOptions } from "./common/logging.js";
import { EnvModule } from "./config/env.module.js";
import { parseEnv, repoRoot } from "./config/env.js";
import { EnvService } from "./config/env.service.js";
import { ContextModule } from "./context/context.module.js";
import { CustomersModule } from "./customers/customers.module.js";
import { DbModule } from "./db/db.module.js";
import { HealthModule } from "./health/health.module.js";
import { OrgModule } from "./org/org.module.js";
import { StorageModule } from "./storage/storage.module.js";
import { TasksModule } from "./tasks/tasks.module.js";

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
    ContextModule,
    DbModule,
    StorageModule,
    AuthModule,
    HealthModule,
    OrgModule,
    CustomersModule,
    TasksModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: HttpErrorFilter },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}

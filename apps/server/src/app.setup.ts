import type { INestApplication } from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { NextFunction, Request, Response } from "express";
import { RequestContextService } from "./workspace/request-context.service.js";
import { WorkspaceMiddleware } from "./workspace/workspace.middleware.js";
import { version } from "./version.js";

/** HTTP 层装配：main.ts 与 e2e 测试共用，保证被测装配就是生产装配。 */
export function configureApp(app: INestApplication): void {
  const express = app as NestExpressApplication;
  const workspaceMiddleware = new WorkspaceMiddleware(app.get(RequestContextService));
  express.use((req: Request, res: Response, next: NextFunction) =>
    workspaceMiddleware.use(req, res, next),
  );

  app.setGlobalPrefix("api");
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.enableShutdownHooks();

  // 生产形态：同进程托管已构建的前端；开发形态由 Vite 提供。
  const webDist = resolve(import.meta.dirname, "../../../web/dist");
  if (existsSync(join(webDist, "index.html"))) {
    express.useStaticAssets(webDist, { index: "index.html" });
  }

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("Aguila API")
      .setDescription("Aguila 0.0.1 REST API")
      .setVersion(version)
      .build(),
  );
  SwaggerModule.setup("api/docs", app, document);
}

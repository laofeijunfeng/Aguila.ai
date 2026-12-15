import type { INestApplication } from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { NextFunction, Request, Response } from "express";
import { AuthMiddleware } from "./auth/auth.middleware.js";
import { EnvService } from "./config/env.service.js";
import { version } from "./version.js";

/** HTTP 层装配：main.ts 与 e2e 测试共用，保证被测装配就是生产装配。 */
export function configureApp(app: INestApplication): void {
  const express = app as NestExpressApplication;
  const env = app.get(EnvService);
  // 只有部署在反向代理之后才配置；否则 req.ip 就是真实来源。配错会让所有人共用代理 IP 的限流额度。
  if (env.trustProxy) {
    express.set("trust proxy", env.trustProxy);
  }
  const authMiddleware = app.get(AuthMiddleware);
  express.use((req: Request, res: Response, next: NextFunction) =>
    authMiddleware.use(req, res, next),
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
    // SPA 回退：前端路由（/login、/settings…）的深链与刷新都回到 index.html；/api 与非 GET 请求照常走后续路由
    express.use((req: Request, res: Response, next: NextFunction) => {
      const isPageRequest = req.method === "GET" || req.method === "HEAD";
      if (!isPageRequest || req.path.startsWith("/api")) {
        next();
        return;
      }
      res.sendFile(join(webDist, "index.html"));
    });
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

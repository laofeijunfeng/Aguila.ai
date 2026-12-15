import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module.js";
import { MailerModule } from "../mailer/mailer.module.js";
import { AuthMiddleware } from "./auth.middleware.js";
import { AuthRepository } from "./auth.repository.js";
import { AuthService } from "./auth.service.js";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { SessionService } from "./session.service.js";

@Module({
  imports: [DbModule, MailerModule],
  controllers: [AuthController],
  providers: [AuthService, AuthRepository, SessionService, AuthMiddleware, AuthGuard],
  // AGI-3：组织模块的成员管理复用成员关系查询、个人组织创建与会话改绑
  exports: [AuthMiddleware, AuthRepository, SessionService],
})
export class AuthModule {}

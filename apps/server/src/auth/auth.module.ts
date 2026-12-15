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
  exports: [AuthMiddleware],
})
export class AuthModule {}

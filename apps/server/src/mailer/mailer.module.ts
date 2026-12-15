import { Module } from "@nestjs/common";
import { EnvService } from "../config/env.service.js";
import { StorageModule } from "../storage/storage.module.js";
import { StorageService } from "../storage/storage.service.js";
import { FileMailer } from "./file.mailer.js";
import { MAILER } from "./mailer.js";
import { SmtpMailer } from "./smtp.mailer.js";

@Module({
  imports: [StorageModule],
  providers: [
    {
      provide: MAILER,
      inject: [EnvService, StorageService],
      useFactory: (env: EnvService, storage: StorageService) =>
        env.mailTransport === "smtp" ? new SmtpMailer(env.smtp) : new FileMailer(storage.root),
    },
  ],
  exports: [MAILER],
})
export class MailerModule {}

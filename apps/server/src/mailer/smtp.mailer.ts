import { createTransport, type Transporter } from "nodemailer";
import type { SmtpConfig } from "../config/env.service.js";
import type { Mailer, MailMessage } from "./mailer.js";

/** SMTP 出站（MAIL_TRANSPORT=smtp）：所有邮件服务商都提供 SMTP，不锁定供应商。 */
export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(config: SmtpConfig) {
    this.from = config.from;
    this.transport = createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user ? { user: config.user, pass: config.pass ?? "" } : undefined,
      // 发信在持有数据库连接与邮箱锁的事务里进行：SMTP 挂起必须快速失败，否则会拖垮连接池
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}

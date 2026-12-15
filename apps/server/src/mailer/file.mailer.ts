import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Mailer, MailMessage } from "./mailer.js";

/**
 * 开发 / 测试用文件出站：把邮件写成 .eml 放到 <FILE_STORAGE_DIR>/mail-outbox/，
 * 本地与 CI 不需要真实邮箱就能读出验证码走通全流程。production 在 env 校验阶段就被拒绝。
 * 这是替代 SMTP 的出站通道，不是日志：验证码不会出现在服务端日志里。
 */
export class FileMailer implements Mailer {
  readonly directory: string;

  constructor(storageRoot: string) {
    this.directory = join(storageRoot, "mail-outbox");
  }

  async send(message: MailMessage): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    const file = join(this.directory, `${Date.now()}-${sanitizeRecipient(message.to)}.eml`);
    const eml = [
      "From: Aguila <no-reply@aguila.local>",
      `To: ${message.to}`,
      `Subject: ${message.subject}`,
      `Date: ${new Date().toUTCString()}`,
      "Content-Type: text/plain; charset=utf-8",
      "",
      message.text,
      "",
    ].join("\r\n");
    await writeFile(file, eml, { encoding: "utf8", mode: 0o600 });
  }
}

/** 文件名只保留 [a-z0-9._-]：邮箱已通过 DTO 校验，这里再归一化一次，保证不可能出现路径穿越。 */
export function sanitizeRecipient(email: string): string {
  return email.replace(/[^a-z0-9._-]/g, "_");
}

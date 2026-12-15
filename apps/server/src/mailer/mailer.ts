/** 发信能力抽象：业务只依赖这个 token，测试可以替换成会失败的实现来走「发信失败」路径。 */
export const MAILER = Symbol("MAILER");

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  /** 拒绝（reject）即视为发信失败；调用方不得把邮件正文写进日志。 */
  send(message: MailMessage): Promise<void>;
}

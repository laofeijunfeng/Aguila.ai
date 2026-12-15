import { expect, type BrowserContext, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// 每个进程一个来源 IP：发码按 IP 每小时 30 次限流，本机反复跑 e2e 不能都算在 127.0.0.1 头上
// （本地 .env 的 TRUST_PROXY=loopback 让后端信任这个头）
export const rateLimitHeaders = {
  extraHTTPHeaders: { "X-Forwarded-For": `198.51.100.${Math.floor(Math.random() * 200) + 1}` },
};

/** 每个用例一个新邮箱：同一邮箱 60 秒内只能发一次，共用会互相触发冷却。 */
export function newEmail(prefix = "e2e"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

/** 本地 / CI 用 MAIL_TRANSPORT=file：验证码邮件写到 <FILE_STORAGE_DIR>/mail-outbox/，从那里读。 */
function outboxDir(): string {
  const env = readFileSync(join(process.cwd(), ".env"), "utf8");
  const dir = /^FILE_STORAGE_DIR=(.*)$/m.exec(env)?.[1]?.trim();
  if (!dir) throw new Error(".env 里没有 FILE_STORAGE_DIR");
  return join(process.cwd(), dir, "mail-outbox");
}

function outboxFiles(email: string): string[] {
  const suffix = `-${email.replace(/[^a-z0-9._-]/g, "_")}.eml`;
  return readdirSync(outboxDir())
    .filter((f) => f.endsWith(suffix))
    .sort();
}

export function outboxCount(email: string): number {
  return outboxFiles(email).length;
}

export function latestCode(email: string): string {
  const latest = outboxFiles(email).at(-1);
  const code = latest
    ? /\b(\d{6})\b/.exec(readFileSync(join(outboxDir(), latest), "utf8"))?.[1]
    : undefined;
  if (!code) throw new Error(`出站目录里没有 ${email} 的验证码邮件`);
  return code;
}

/**
 * 界面登录用：点「发送验证码」之前记下邮件数，之后等新邮件落盘再取码——
 * 同一邮箱之前登录过的旧邮件还在，直接读「最新一封」可能读到已用过的旧码。
 */
export async function nextCode(email: string, previousCount: number): Promise<string> {
  const deadline = Date.now() + 5000;
  while (outboxCount(email) <= previousCount) {
    if (Date.now() > deadline) throw new Error(`等不到 ${email} 的新验证码邮件`);
    await sleep(100);
  }
  return latestCode(email);
}

/**
 * 走接口登录（Cookie 落在浏览器上下文里）；返回 verify 的原始响应体（含组织 / 空间对外 id），调用方按需断言类型。
 * 验证通过后验证码行即删，所以同一邮箱可以立刻再登录。页面本身另有一条完整走 UI 的用例。
 */
export async function loginViaApi(context: BrowserContext, email: string): Promise<unknown> {
  const sent = await context.request.post("/api/auth/codes", { data: { email } });
  expect(sent.status()).toBe(200);
  const verified = await context.request.post("/api/auth/verify", {
    data: { email, code: latestCode(email) },
  });
  expect(verified.status()).toBe(200);
  return verified.json();
}

/** 等到页面回到应用壳（侧栏出现），用于登录后或切换空间后的跳转。 */
export async function waitForShell(page: Page): Promise<void> {
  await page.getByRole("complementary", { name: "侧边栏" }).waitFor({ state: "visible" });
}

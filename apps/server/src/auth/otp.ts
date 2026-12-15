import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const CODE_LENGTH = 6;
export const CODE_TTL_SECONDS = 600;
export const RESEND_COOLDOWN_SECONDS = 60;
/** 连续输错 5 次，该验证码作废。 */
export const MAX_ATTEMPTS = 5;
/** 限流数值（AGI-1 Q4=A 随方案拍板）。 */
export const EMAIL_HOURLY_LIMIT = 10;
export const IP_HOURLY_LIMIT = 30;
export const RATE_WINDOW_MS = 60 * 60 * 1000;
/** 会话固定 7 天有效（Q1=A）。 */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 6 位数字验证码，前导补零；用 crypto.randomInt 保证无偏。 */
export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(CODE_LENGTH, "0");
}

/** 6 位码空间只有 10^6，纯哈希挡不住离线穷举，所以用 HMAC 把安全性落在服务端密钥上（Q6=A）。 */
function hmac(secret: string, email: string, code: string): Buffer {
  return createHmac("sha256", secret).update(`${email}:${code}`).digest();
}

export function hashCode(secret: string, email: string, code: string): string {
  return hmac(secret, email, code).toString("hex");
}

export function codeMatches(
  secret: string,
  email: string,
  code: string,
  storedHex: string,
): boolean {
  const expected = hmac(secret, email, code);
  const stored = Buffer.from(storedHex, "hex");
  return stored.length === expected.length && timingSafeEqual(expected, stored);
}

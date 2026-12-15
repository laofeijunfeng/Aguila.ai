import type { CookieOptions } from "express";
import { SESSION_TTL_MS } from "./otp.js";

export const SESSION_COOKIE = "aguila_session";

/**
 * Q1=A：HttpOnly（脚本读不到）、SameSite=Lax（跨站 POST 不带 Cookie，覆盖 CSRF）、
 * 生产 Secure、Path=/、固定 7 天。清除时必须用同一组 path / sameSite / secure，否则浏览器不会删。
 */
export function sessionCookieOptions(nodeEnv: string): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: nodeEnv === "production",
    path: "/",
    maxAge: SESSION_TTL_MS,
  };
}

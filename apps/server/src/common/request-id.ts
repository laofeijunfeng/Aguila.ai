import { randomUUID } from "node:crypto";

const REQUEST_ID_PATTERN = /^[\w.-]{1,128}$/;

export const REQUEST_ID_HEADER = "x-request-id";

/** 读取合法的外部请求 ID；非法或缺失时生成新 UUID。 */
export function resolveRequestId(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && REQUEST_ID_PATTERN.test(value) ? value : randomUUID();
}

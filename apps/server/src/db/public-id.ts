import { randomInt } from "node:crypto";

/**
 * 对外 id（Eddie 2026-12-15 约定）：所有前后端交互只认对外 id，主键不出接口。
 * 形态：实体前缀 + "_" + 16 位 base62（crypto.randomInt 逐位生成，约 95 bit 随机；碰撞由 public_id 唯一索引兜底）。
 * 会话 token、验证码、内部日志这类不被前端引用的记录不需要对外 id。
 */
export const PUBLIC_ID_KINDS = ["usr", "org", "spc", "mem", "pdm", "cmp", "ctc", "tsk"] as const;
export type PublicIdKind = (typeof PUBLIC_ID_KINDS)[number];

export type PublicId<K extends PublicIdKind = PublicIdKind> = `${K}_${string}`;

/** 库内主键：bigint 自增，只在 repository 与 service 之间传递。 */
export type Pk = number & { readonly __brand: "Pk" };

export const PUBLIC_ID_BODY_LENGTH = 16;
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const BODY_PATTERN = `[0-9A-Za-z]{${PUBLIC_ID_BODY_LENGTH}}`;
const KINDS_PATTERN = PUBLIC_ID_KINDS.join("|");

/** 入参校验用：任何实体的对外 id。 */
export const PUBLIC_ID_PATTERN = `^(?:${KINDS_PATTERN})_${BODY_PATTERN}$`;
/** 入参校验用：指定实体的对外 id（防止把用户 id 传到空间参数里）。 */
export const publicIdPattern = (kind: PublicIdKind): string => `^${kind}_${BODY_PATTERN}$`;
/** 入参校验用：几种实体里任意一种的对外 id（如成员列表的行 id 可能是正式成员 mem_ 或待加入记录 pdm_）。 */
export const publicIdPatternAny = (...kinds: PublicIdKind[]): string =>
  `^(?:${kinds.join("|")})_${BODY_PATTERN}$`;

export function newPublicId<K extends PublicIdKind>(kind: K): PublicId<K> {
  let body = "";
  for (let i = 0; i < PUBLIC_ID_BODY_LENGTH; i += 1) {
    body += ALPHABET[randomInt(0, ALPHABET.length)] ?? "";
  }
  return `${kind}_${body}` as PublicId<K>;
}

export function isPublicId(value: unknown): value is PublicId {
  return typeof value === "string" && new RegExp(PUBLIC_ID_PATTERN).test(value);
}

export function isPublicIdOf<K extends PublicIdKind>(
  kind: K,
  value: unknown,
): value is PublicId<K> {
  return typeof value === "string" && new RegExp(publicIdPattern(kind)).test(value);
}

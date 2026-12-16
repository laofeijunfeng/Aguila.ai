const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;
const MAX_LENGTH = 253;

/**
 * 与服务端 normalizeDomain 同一算法（plan A2）：trim → 去掉开头的 http:// / https:// →
 * 截掉第一个 / ? # 之后的部分 → 转小写 → 必须是主机名格式且 ≤ 253 字符。
 * 返回规范化后的域名（`ACME.com` → `acme.com`）；空串表示没填；不合法返回 null。
 */
export function normalizeDomain(raw: string): string | null {
  let value = raw.trim();
  if (value === "") return "";
  value = value.replace(/^https?:\/\//i, "");
  const cut = value.search(/[/?#]/);
  if (cut !== -1) value = value.slice(0, cut);
  value = value.toLowerCase();
  return value.length <= MAX_LENGTH && HOSTNAME_PATTERN.test(value) ? value : null;
}

export function isValidDomain(raw: string): boolean {
  return normalizeDomain(raw) !== null;
}

/** 域名对应的网址：没写协议时补 https://。 */
export function companyUrl(domain: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(domain) ? domain : `https://${domain}`;
}

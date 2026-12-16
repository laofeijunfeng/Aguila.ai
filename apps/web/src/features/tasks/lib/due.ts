import type { TaskDue, TaskStatus } from "../schema";

const DAY = 86_400_000;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** 本地日历日的 YYYY-MM-DD（不上 UTC，避免时区把日期挪一天）。 */
export function todayString(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 把 YYYY-MM-DD 解析成本地零点的 Date；格式不对返回 undefined。 */
export function parseDateString(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function formatDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 两个 YYYY-MM-DD 相差的天数（用 Date.UTC 计算，跨夏令时也稳定）。 */
function dayDiff(a: string, b: string): number {
  const toDay = (value: string): number => {
    const [year, month, day] = value.split("-").map(Number);
    return Date.UTC(year!, month! - 1, day!) / DAY;
  };
  return toDay(a) - toDay(b);
}

function shiftDay(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1, day!) + days * DAY);
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

function monthDay(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${month}月${day}日`;
}

/** 「12月17日」/ 跨年「2027年1月3日」：按到期日字符本身格式化，不依赖今天。 */
function absoluteDay(date: string, now: Date): string {
  const [year] = date.split("-").map(Number);
  return year === now.getFullYear() ? monthDay(date) : `${year}年${monthDay(date)}`;
}

/** 「已逾期 N 天」/「今天」/「明天」/「12月17日」/「2027年1月3日」。 */
export function formatDueShort(due: TaskDue, now: Date = new Date()): string {
  const diff = dayDiff(due.date, todayString(now));
  if (diff < 0) return `已逾期 ${-diff} 天`;
  if (diff === 0) return "今天";
  if (diff === 1) return "明天";
  return absoluteDay(due.date, now);
}

/** 未完成且日期早于今天 = 逾期；已完成的任务永不显示逾期。 */
export function isOverdue(
  due: TaskDue | null,
  status: TaskStatus,
  now: Date = new Date(),
): boolean {
  if (due === null || status === "done") return false;
  return dayDiff(due.date, todayString(now)) < 0;
}

/** 表格单元格：未设 / 已逾期 N 天 / 今天 / 明天 / 12月17日，带时刻时补「 HH:mm」。 */
export function formatDueCell(
  due: TaskDue | null,
  status: TaskStatus,
  now: Date = new Date(),
): string {
  if (due === null) return "未设";
  if (isOverdue(due, status, now)) return formatDueShort(due, now);
  const day =
    status === "done" && due.date < todayString(now)
      ? absoluteDay(due.date, now)
      : formatDueShort(due, now);
  return due.time === null ? day : `${day} ${due.time}`;
}

/** 到期日按钮的文案：「选择日期」/「明天 · 12月17日」/「12月21日」/「2027年1月3日」。 */
export function formatDueButton(due: TaskDue | null, now: Date = new Date()): string {
  if (due === null) return "选择日期";
  const diff = dayDiff(due.date, todayString(now));
  const label =
    diff === 0 || diff === 1
      ? `${diff === 0 ? "今天" : "明天"} · ${monthDay(due.date)}`
      : absoluteDay(due.date, now);
  return due.time === null ? label : `${label} ${due.time}`;
}

export type QuickDateKind = "today" | "tomorrow" | "next_week";

/**
 * 快捷项：今天 / 明天 / 下周（取下一个周一；今天就是周一时取七天后）。
 * 返回 YYYY-MM-DD。
 */
export function quickDate(kind: QuickDateKind, now: Date = new Date()): string {
  const today = todayString(now);
  if (kind === "today") return today;
  if (kind === "tomorrow") return shiftDay(today, 1);
  const dayOfWeek = parseDateString(today)!.getDay();
  return shiftDay(today, (8 - dayOfWeek) % 7 || 7);
}

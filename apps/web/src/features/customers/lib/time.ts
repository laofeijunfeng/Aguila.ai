const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** 本地日历日的零点（按浏览器时区）。 */
function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * 最近活动时间（design-system「对象列表页与记录页通用规则」）：
 * < 60 秒「刚刚」；< 60 分钟「N 分钟前」；同一个日历日里超过 1 小时「N 小时前」；
 * 按日历日差 1 →「昨天」、2–6 →「N 天前」；更早显示 YYYY-MM-DD。
 */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "—";
  const elapsed = now.getTime() - then.getTime();
  if (elapsed < MINUTE) return "刚刚";
  if (elapsed < 60 * MINUTE) return `${Math.floor(elapsed / MINUTE)} 分钟前`;
  // 两个零点之差再按整天取整：跨夏令时的那天差 23 / 25 小时，四舍五入后仍是 1 天
  const days = Math.round((startOfDay(now) - startOfDay(then)) / DAY);
  // 设计只列了分钟 / 昨天 / 天数；同一天里几小时前的活动如果直接显示今天的日期，看起来像旧数据
  if (days <= 0) return `${Math.floor(elapsed / (60 * MINUTE))} 小时前`;
  if (days === 1) return "昨天";
  if (days >= 2 && days <= 6) return `${days} 天前`;
  return formatDate(then);
}

/** 完整时间 YYYY-MM-DD HH:mm（浏览器本地时区），放在 title 里悬停显示。 */
export function formatFullTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${formatDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

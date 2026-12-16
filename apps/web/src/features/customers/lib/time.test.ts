import { describe, expect, it } from "vitest";
import { formatFullTime, formatRelativeTime } from "./time";

// 本地时区的固定「现在」：2026-12-16 10:00
const now = new Date(2026, 11, 16, 10, 0, 0);
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
const at = (year: number, month: number, day: number, hours = 10, minutes = 0) =>
  new Date(year, month - 1, day, hours, minutes).toISOString();

describe("formatRelativeTime", () => {
  it("< 60 秒「刚刚」", () => {
    expect(formatRelativeTime(minutesAgo(0), now)).toBe("刚刚");
    expect(formatRelativeTime(minutesAgo(0.9), now)).toBe("刚刚");
    // 时钟略有偏差的「未来」也算刚刚
    expect(formatRelativeTime(new Date(now.getTime() + 5_000).toISOString(), now)).toBe("刚刚");
  });

  it("< 60 分钟「N 分钟前」，边界：60 秒是 1 分钟前，59 分钟仍是分钟", () => {
    expect(formatRelativeTime(minutesAgo(1), now)).toBe("1 分钟前");
    expect(formatRelativeTime(minutesAgo(10), now)).toBe("10 分钟前");
    expect(formatRelativeTime(minutesAgo(59), now)).toBe("59 分钟前");
  });

  it("同一个日历日超过 60 分钟「N 小时前」；跨到昨天是「昨天」，2–6 天是「N 天前」", () => {
    // 今天 00:30，离现在 9.5 小时：同一日历日按小时显示
    expect(formatRelativeTime(at(2026, 12, 16, 0, 30), now)).toBe("9 小时前");
    expect(formatRelativeTime(at(2026, 12, 16, 9, 0), now)).toBe("1 小时前");
    // 昨晚 23:30，离现在只有 10.5 小时，但已经是昨天
    expect(formatRelativeTime(at(2026, 12, 15, 23, 30), now)).toBe("昨天");
    expect(formatRelativeTime(at(2026, 12, 14), now)).toBe("2 天前");
    expect(formatRelativeTime(at(2026, 12, 10), now)).toBe("6 天前");
  });

  it("7 天及以上显示 YYYY-MM-DD；无效时间显示「—」", () => {
    expect(formatRelativeTime(at(2026, 12, 9), now)).toBe("2026-12-09");
    expect(formatRelativeTime(at(2025, 1, 5), now)).toBe("2025-01-05");
    expect(formatRelativeTime("not-a-date", now)).toBe("—");
  });
});

describe("formatFullTime", () => {
  it("YYYY-MM-DD HH:mm，本地时区，补零", () => {
    expect(formatFullTime(at(2026, 12, 16, 9, 5))).toBe("2026-12-16 09:05");
    expect(formatFullTime("not-a-date")).toBe("—");
  });
});

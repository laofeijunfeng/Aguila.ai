import { describe, expect, it } from "vitest";
import {
  formatDueButton,
  formatDueCell,
  formatDueShort,
  isOverdue,
  quickDate,
  todayString,
} from "./due";
import type { TaskDue } from "../schema";

// 本地时区的固定「现在」：2026-12-16 10:00
const now = new Date(2026, 11, 16, 10, 0, 0);
const due = (date: string, time: string | null = null): TaskDue => ({ date, time });

describe("todayString", () => {
  it("本地日历日 YYYY-MM-DD", () => {
    expect(todayString(now)).toBe("2026-12-16");
    expect(todayString(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("formatDueShort", () => {
  it("今天 / 明天 / 同年 M月D日 / 跨年 YYYY年M月D日", () => {
    expect(formatDueShort(due("2026-12-16"), now)).toBe("今天");
    expect(formatDueShort(due("2026-12-17"), now)).toBe("明天");
    expect(formatDueShort(due("2026-12-21"), now)).toBe("12月21日");
    expect(formatDueShort(due("2027-01-03"), now)).toBe("2027年1月3日");
    // 元旦看上年最后一天：已逾期 1 天
    expect(formatDueShort(due("2025-12-31"), new Date(2026, 0, 1))).toBe("已逾期 1 天");
    // 跨年显示带年份
    expect(formatDueShort(due("2027-01-03"), new Date(2026, 11, 16))).toBe("2027年1月3日");
  });

  it("逾期：date < 今天 →「已逾期 N 天」（N 用日历日差，跨月也正确）", () => {
    expect(formatDueShort(due("2026-12-15"), now)).toBe("已逾期 1 天");
    expect(formatDueShort(due("2026-12-14"), now)).toBe("已逾期 2 天");
    expect(formatDueShort(due("2026-11-30"), now)).toBe("已逾期 16 天");
    expect(formatDueShort(due("2025-12-16"), now)).toBe("已逾期 365 天");
  });
});

describe("isOverdue", () => {
  it("未完成且日期早于今天 = 逾期；今天 / 未来不逾期；已完成永不逾期", () => {
    expect(isOverdue(due("2026-12-15"), "not_started", now)).toBe(true);
    expect(isOverdue(due("2026-12-15"), "in_progress", now)).toBe(true);
    expect(isOverdue(due("2026-12-15"), "done", now)).toBe(false);
    expect(isOverdue(due("2026-12-16"), "not_started", now)).toBe(false);
    expect(isOverdue(due("2026-12-17"), "not_started", now)).toBe(false);
    expect(isOverdue(null, "not_started", now)).toBe(false);
    // 测试要点 13：到期日带时刻设为今天 09:00，15:00 打开仍不算逾期（时刻只用于同日内排序与显示）
    const afternoon = new Date(2026, 11, 16, 15, 0, 0);
    expect(isOverdue(due("2026-12-16", "09:00"), "not_started", afternoon)).toBe(false);
    expect(formatDueCell(due("2026-12-16", "09:00"), "not_started", afternoon)).toBe("今天 09:00");
  });
});

describe("formatDueCell", () => {
  it("未设 / 今天 / 明天 / 日期；带时刻在后面加空格与 HH:mm", () => {
    expect(formatDueCell(null, "not_started", now)).toBe("未设");
    expect(formatDueCell(due("2026-12-16"), "not_started", now)).toBe("今天");
    expect(formatDueCell(due("2026-12-16", "09:00"), "in_progress", now)).toBe("今天 09:00");
    expect(formatDueCell(due("2026-12-17", "09:00"), "not_started", now)).toBe("明天 09:00");
    expect(formatDueCell(due("2026-12-21", "09:00"), "not_started", now)).toBe("12月21日 09:00");
  });

  it("未完成逾期显示「已逾期 N 天」不带时刻；已完成不标逾期（显示日期 + 时刻）", () => {
    expect(formatDueCell(due("2026-12-14", "09:00"), "not_started", now)).toBe("已逾期 2 天");
    expect(formatDueCell(due("2026-12-14", "09:00"), "done", now)).toBe("12月14日 09:00");
    expect(formatDueCell(due("2026-12-16", "09:00"), "done", now)).toBe("今天 09:00");
    // 已完成且日期已过：只显示日期，不标逾期
    expect(formatDueCell(due("2026-12-01"), "done", now)).toBe("12月1日");
  });
});

describe("formatDueButton", () => {
  it("选择日期 / 明天 · 12月17日 / 今天 · 12月16日 / 12月21日 / 跨年 YYYY年M月D日；有 time 补 空格 HH:mm", () => {
    expect(formatDueButton(null, now)).toBe("选择日期");
    expect(formatDueButton(due("2026-12-16"), now)).toBe("今天 · 12月16日");
    expect(formatDueButton(due("2026-12-17"), now)).toBe("明天 · 12月17日");
    expect(formatDueButton(due("2026-12-21"), now)).toBe("12月21日");
    expect(formatDueButton(due("2027-01-03"), now)).toBe("2027年1月3日");
    expect(formatDueButton(due("2026-12-17", "09:00"), now)).toBe("明天 · 12月17日 09:00");
    // 过去日期按钮仍按日期显示，不写「已逾期」（逾期提示由表格与警示负责）
    expect(formatDueButton(due("2026-12-10"), now)).toBe("12月10日");
  });
});

describe("quickDate", () => {
  it("今天 / 明天 / 下周（下一个周一；今天就是周一时取七天后）", () => {
    // 2026-12-16 是周三 → 下周一 2026-12-21
    expect(quickDate("today", now)).toBe("2026-12-16");
    expect(quickDate("tomorrow", now)).toBe("2026-12-17");
    expect(quickDate("next_week", now)).toBe("2026-12-21");
    // 2026-12-21 本身是周一 → 跳过+7 天到 2026-12-28
    expect(quickDate("next_week", new Date(2026, 11, 21, 8))).toBe("2026-12-28");
    // 2026-12-20 是周日 → 次日周一 2026-12-21
    expect(quickDate("next_week", new Date(2026, 11, 20, 8))).toBe("2026-12-21");
    // 跨年：2026-12-31（周四）→ 2027-01-04
    expect(quickDate("next_week", new Date(2026, 11, 31, 8))).toBe("2027-01-04");
  });
});

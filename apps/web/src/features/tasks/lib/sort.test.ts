import { describe, expect, it } from "vitest";
import { compareTasks, sortTasks } from "./sort";
import type { Task } from "../schema";

const base: Task = {
  id: "tsk_0000000000000001",
  title: "T",
  status: "not_started",
  due: null,
  priority: "normal",
  assignee: null,
  source: "user",
  links: [],
  notes: "",
  createdBy: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  completedBy: null,
  completedAt: null,
  updatedBy: null,
  updatedAt: "2026-12-01T00:00:00.000Z",
};

function task(overrides: Partial<Task> & { id: string }): Task {
  return { ...base, ...overrides };
}

/** 从排序结果里抽取 id，便于断言顺序。 */
function order(tasks: Task[]): string[] {
  return sortTasks(tasks).map((t) => t.id);
}

describe("sortTasks / compareTasks（与后端 SQL 同序）", () => {
  it("未完成在前；到期日升序、无到期日最后；同日有时刻在前按时刻升序；再 createdAt / id 升序", () => {
    const noDue = task({ id: "tsk_a", due: null, createdAt: "2026-12-01T00:00:00.000Z" });
    const later = task({ id: "tsk_b", due: { date: "2026-12-20", time: null } });
    const sameDayTime = task({ id: "tsk_c", due: { date: "2026-12-18", time: "09:00" } });
    const sameDayNoTime = task({ id: "tsk_d", due: { date: "2026-12-18", time: null } });
    const earlier = task({ id: "tsk_e", due: { date: "2026-12-17", time: null } });
    // 同日同一时刻：按 createdAt 升序，再按 id
    const tieEarly = task({
      id: "tsk_f",
      due: { date: "2026-12-18", time: "09:00" },
      createdAt: "2026-11-30T00:00:00.000Z",
    });
    const tieLate = task({
      id: "tsk_g",
      due: { date: "2026-12-18", time: "09:00" },
      createdAt: "2026-12-02T00:00:00.000Z",
    });
    expect(order([noDue, later, sameDayNoTime, sameDayTime, earlier, tieLate, tieEarly])).toEqual([
      "tsk_e", // 12-17
      "tsk_f", // 12-18 09:00 更早创建
      "tsk_c", // 12-18 09:00
      "tsk_g", // 12-18 09:00 更晚创建
      "tsk_d", // 12-18 无时刻
      "tsk_b", // 12-20
      "tsk_a", // 无到期日最后
    ]);
  });

  it("已完成一律排在后：completedAt 降序（null 最后）、createdAt 升序、id 升序", () => {
    const doneNewest = task({
      id: "tsk_done1",
      status: "done",
      completedAt: "2026-12-16T09:00:00.000Z",
    });
    const doneOlder = task({
      id: "tsk_done2",
      status: "done",
      completedAt: "2026-12-15T09:00:00.000Z",
    });
    const doneNoCompletedAt = task({ id: "tsk_done3", status: "done", completedAt: null });
    const open = task({ id: "tsk_open", status: "in_progress", due: null });

    expect(order([doneNoCompletedAt, doneOlder, open, doneNewest])).toEqual([
      "tsk_open",
      "tsk_done1",
      "tsk_done2",
      "tsk_done3",
    ]);
  });

  it("比较函数对同对象返回 0，且排序不改动原数组", () => {
    const rows = [
      task({ id: "tsk_b", due: { date: "2026-12-20", time: null } }),
      task({ id: "tsk_a", due: { date: "2026-12-17", time: null } }),
    ];
    const copy = [...rows];
    expect(compareTasks(rows[0]!, rows[0]!)).toBe(0);
    expect(order(rows)).toEqual(["tsk_a", "tsk_b"]);
    expect(rows).toEqual(copy);
  });
});

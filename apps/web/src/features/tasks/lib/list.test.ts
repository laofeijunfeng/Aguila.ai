import { describe, expect, it } from "vitest";
import { applyTask, computeCounts, computeFacets, removeTask } from "./list";
import { sortTasks } from "./sort";
import type { Task, TaskList } from "../schema";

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

const self = { id: "usr_7fK3qQ9mZx2PwR5t", email: "li.wei@example.com", removed: false };
const other = { id: "usr_4mPqXsKdLcVbNw7y", email: "chenmo@example.com", removed: false };
const removed = { id: "usr_2bVcXzLkJhGfDs6q", email: "suqing@example.com", removed: true };

function task(overrides: Partial<Task> & { id: string }): Task {
  return { ...base, ...overrides };
}

function list(tasks: Task[]): TaskList {
  const sorted = sortTasks(tasks);
  return { tasks: sorted, counts: computeCounts(sorted), facets: computeFacets(sorted) };
}

describe("computeCounts / computeFacets", () => {
  it("计数按状态；facets 列出成员（按 id 升序）、助理、未指派、已移出", () => {
    const rows = [
      task({ id: "tsk_a", status: "not_started", assignee: { kind: "member", user: self } }),
      task({ id: "tsk_b", status: "in_progress", assignee: { kind: "assistant" } }),
      task({ id: "tsk_c", status: "done", assignee: { kind: "member", user: other } }),
      task({ id: "tsk_d", status: "not_started", assignee: { kind: "member", user: removed } }),
      task({ id: "tsk_e", status: "not_started", assignee: null }),
    ];
    expect(computeCounts(rows)).toEqual({ all: 5, notStarted: 3, inProgress: 1, done: 1 });
    expect(computeFacets(rows)).toEqual({
      memberIds: [other.id, self.id].sort(),
      assistant: true,
      unassigned: true,
      removed: true,
    });
  });
});

describe("applyTask", () => {
  it("就地替换同一行（按 id），按排序重排并重算 counts / facets", () => {
    const a = task({ id: "tsk_a", status: "not_started", due: { date: "2026-12-20", time: null } });
    const b = task({
      id: "tsk_b",
      status: "not_started",
      due: { date: "2026-12-17", time: null },
      assignee: { kind: "member", user: self },
    });
    const original = list([a, b]);
    expect(original.tasks.map((t) => t.id)).toEqual(["tsk_b", "tsk_a"]);

    // a 变成已完成：移到已完成区，counts 更新；b 仍在前
    const next = applyTask(original, {
      ...a,
      status: "done",
      completedAt: "2026-12-16T09:00:00.000Z",
    });
    expect(next.tasks.map((t) => t.id)).toEqual(["tsk_b", "tsk_a"]);
    expect(next.tasks[1]!.status).toBe("done");
    expect(next.counts).toEqual({ all: 2, notStarted: 1, inProgress: 0, done: 1 });
    expect(next.facets.memberIds).toEqual([self.id]);
  });

  it("换到期日会改变未完成内的位置；不认识的 id 视为插入", () => {
    const a = task({ id: "tsk_a", due: { date: "2026-12-17", time: null } });
    const b = task({ id: "tsk_b", due: { date: "2026-12-20", time: null } });
    const original = list([a, b]);
    const moved = applyTask(original, { ...a, due: { date: "2026-12-25", time: null } });
    expect(moved.tasks.map((t) => t.id)).toEqual(["tsk_b", "tsk_a"]);

    const added = applyTask(
      original,
      task({ id: "tsk_c", due: { date: "2026-12-18", time: null } }),
    );
    expect(added.tasks.map((t) => t.id)).toEqual(["tsk_a", "tsk_c", "tsk_b"]);
    expect(added.counts.all).toBe(3);
  });
});

describe("removeTask", () => {
  it("删除一行后重排并重算 counts / facets；不存在的 id 原样", () => {
    const a = task({ id: "tsk_a", assignee: { kind: "assistant" } });
    const b = task({ id: "tsk_b", assignee: { kind: "member", user: self } });
    const original = list([a, b]);
    const after = removeTask(original, "tsk_a");
    expect(after.tasks.map((t) => t.id)).toEqual(["tsk_b"]);
    expect(after.counts).toEqual({ all: 1, notStarted: 1, inProgress: 0, done: 0 });
    expect(after.facets).toEqual({
      memberIds: [self.id],
      assistant: false,
      unassigned: false,
      removed: false,
    });
    expect(removeTask(original, "tsk_missing").tasks).toHaveLength(2);
  });
});

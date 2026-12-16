import type { Task } from "../schema";

/** 简单字符串升序比较（与 SQL 的 collation 无关的稳定兜底；时间均为 ISO）。 */
function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 有值在前，null 最后；两边都有值才比较。 */
function nullsLast<T>(a: T | null, b: T | null, compare: (x: T, y: T) => number): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return compare(a, b);
}

/**
 * 与后端 SQL 同序：
 * 未完成在前；到期日升序、无到期日最后；同日有时刻在前按时刻升序；
 * 再 createdAt 升序、id 升序。已完成在后：completedAt 降序（null 最后）、createdAt 升序、id 升序。
 */
export function compareTasks(a: Task, b: Task): number {
  const aDone = a.status === "done";
  const bDone = b.status === "done";
  if (aDone !== bDone) return aDone ? 1 : -1;

  if (!aDone) {
    const byDue = nullsLast(a.due, b.due, (x, y) => {
      if (x.date !== y.date) return cmp(x.date, y.date);
      return nullsLast(x.time, y.time, cmp);
    });
    if (byDue !== 0) return byDue;
  } else {
    const byCompleted = nullsLast(a.completedAt, b.completedAt, (x, y) =>
      x === y ? 0 : x > y ? -1 : 1,
    );
    if (byCompleted !== 0) return byCompleted;
  }

  return cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id);
}

export function sortTasks(rows: readonly Task[]): Task[] {
  return [...rows].sort(compareTasks);
}

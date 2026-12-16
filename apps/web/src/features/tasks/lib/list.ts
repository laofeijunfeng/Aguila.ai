import {
  ASSIGNEE_ASSISTANT,
  ASSIGNEE_NONE,
  ASSIGNEE_REMOVED,
  type Task,
  type TaskCounts,
  type TaskFacets,
  type TaskList,
} from "../schema";
import { sortTasks } from "./sort";

/** 按全部行重算计数与筛选面（facets 只反映「范围内出现过的指派人」，仍按未删除行算）。 */
export function computeCounts(rows: readonly Task[]): TaskCounts {
  let notStarted = 0;
  let inProgress = 0;
  let done = 0;
  for (const task of rows) {
    if (task.status === "done") done += 1;
    else if (task.status === "in_progress") inProgress += 1;
    else notStarted += 1;
  }
  return { all: rows.length, notStarted, inProgress, done };
}

export function computeFacets(rows: readonly Task[]): TaskFacets {
  const memberIds = new Set<string>();
  let assistant = false;
  let unassigned = false;
  let removed = false;
  for (const task of rows) {
    if (task.assignee === null) {
      unassigned = true;
    } else if (task.assignee.kind === "assistant") {
      assistant = true;
    } else if (task.assignee.user.removed) {
      removed = true;
    } else {
      memberIds.add(task.assignee.user.id);
    }
  }
  return {
    memberIds: [...memberIds].sort(),
    assistant,
    unassigned,
    removed,
  };
}

function bucketOf(task: Task): string {
  if (task.assignee === null) return ASSIGNEE_NONE;
  if (task.assignee.kind === "assistant") return ASSIGNEE_ASSISTANT;
  return task.assignee.user.removed ? ASSIGNEE_REMOVED : task.assignee.user.id;
}

/**
 * 就地把一行换成接口返回的新值（同 id 或新 id 都可；调用方传 prevId 给删除用）。
 * 重排 + 重算计数与 facets；不会改变列表原有范围（范围过滤由请求负责）。
 */
export function applyTask(list: TaskList, next: Task): TaskList {
  const rows = list.tasks.some((task) => task.id === next.id)
    ? list.tasks.map((task) => (task.id === next.id ? next : task))
    : [...list.tasks, next];
  return {
    tasks: sortTasks(rows),
    counts: computeCounts(rows),
    facets: computeFacets(rows),
  };
}

/** 删除一行后重排、重算计数与 facets。 */
export function removeTask(list: TaskList, id: string): TaskList {
  const rows = list.tasks.filter((task) => task.id !== id);
  return {
    tasks: rows,
    counts: computeCounts(rows),
    facets: computeFacets(rows),
  };
}

/** 一行属于哪个筛选桶：任务页据此判断变更后的行是否仍匹配当前指派人筛选。 */
export { bucketOf };

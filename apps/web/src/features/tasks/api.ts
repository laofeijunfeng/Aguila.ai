import { api } from "@/lib/api";
import {
  NEXT_DUE_MAX_IDS,
  NEXT_DUE_PATH,
  TASKS_PATH,
  taskEnvelopeSchema,
  taskListSchema,
  nextDueMapSchema,
  type CreateTaskInput,
  type NextDueItem,
  type Task,
  type TaskList,
  type TaskStatus,
  type UpdateTaskInput,
} from "./schema";

export interface TaskFilter {
  /** 空串 / 缺省 = 全部。 */
  status?: TaskStatus | "";
  /** usr_… / assistant / none / removed；空串 / 缺省 = 全部。 */
  assignee?: string;
  /** cmp_… / ctc_…：只取直接关联该记录的任务；缺省 = 全部。 */
  record?: string;
}

/** 把非空参数接到路径后面；空串不传（服务端把缺省与空串都当作「不过滤」）。 */
function withTaskQuery(path: string, params: Record<string, string>): string {
  const pairs = Object.entries(params)
    .filter(([, value]) => value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return pairs.length > 0 ? `${path}?${pairs.join("&")}` : path;
}

/** GET /api/tasks?status=&assignee=&record=：空值不传。 */
export function fetchTasks(filter: TaskFilter = {}, signal?: AbortSignal): Promise<TaskList> {
  const path = withTaskQuery(TASKS_PATH, {
    status: filter.status ?? "",
    assignee: filter.assignee ?? "",
    record: filter.record ?? "",
  });
  return api(path, taskListSchema, { signal }).then(({ value }) => value);
}

/** GET /api/tasks/:id：不在本空间 → 404。 */
export function fetchTask(id: string): Promise<Task> {
  return api(`${TASKS_PATH}/${id}`, taskEnvelopeSchema).then(({ value }) => value.task);
}

/** POST /api/tasks → 201。 */
export function createTask(input: CreateTaskInput): Promise<Task> {
  return api(TASKS_PATH, taskEnvelopeSchema, { method: "POST", body: input }).then(
    ({ value }) => value.task,
  );
}

/** PATCH /api/tasks/:id：至少一个字段；未提供的字段不动。 */
export function updateTask(id: string, patch: UpdateTaskInput): Promise<Task> {
  return api(`${TASKS_PATH}/${id}`, taskEnvelopeSchema, { method: "PATCH", body: patch }).then(
    ({ value }) => value.task,
  );
}

/** DELETE /api/tasks/:id → 204（空体）。 */
export function deleteTask(id: string): Promise<void> {
  return api(`${TASKS_PATH}/${id}`, taskEnvelopeSchema, { method: "DELETE" }).then(() => undefined);
}

/** next-due 的 URL：按前缀拆成 companies / contacts；单 id 与 tests 里登记的形式一致。 */
function nextDuePath(ids: string[]): string {
  const companies = ids.filter((id) => id.startsWith("cmp_"));
  const contacts = ids.filter((id) => id.startsWith("ctc_"));
  return withTaskQuery(NEXT_DUE_PATH, {
    companies: companies.join(","),
    contacts: contacts.join(","),
  });
}

/**
 * GET /api/tasks/next-due?companies=…&contacts=…：按前缀拆组、每批 ≤ 100 个 id；
 * 返回 { [id]: { id, title, due, assignee } | null }（接口的 `{ task }` 包层在此展平）。
 */
export async function fetchNextDue(
  ids: string[],
  signal?: AbortSignal,
): Promise<Record<string, NextDueItem | null>> {
  const seen = new Set<string>();
  const unique = ids.filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  if (unique.length === 0) return {};
  const batches: string[][] = [];
  for (let start = 0; start < unique.length; start += NEXT_DUE_MAX_IDS) {
    batches.push(unique.slice(start, start + NEXT_DUE_MAX_IDS));
  }
  const results = await Promise.all(
    batches.map((batch) =>
      api(nextDuePath(batch), nextDueMapSchema, { signal }).then(({ value }) => value.items),
    ),
  );
  const merged: Record<string, NextDueItem | null> = {};
  for (const batch of results) {
    for (const [id, value] of Object.entries(batch)) {
      merged[id] = value === null ? null : value.task;
    }
  }
  return merged;
}

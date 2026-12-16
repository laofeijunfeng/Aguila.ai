import { z } from "zod";
import { publicId } from "@/lib/public-id";

export const TASKS_PATH = "/api/tasks";
export const NEXT_DUE_PATH = `${TASKS_PATH}/next-due`;

/** 与服务端一致：标题 trim 后 1–200；备注不 trim、≤ 2000。 */
export const TITLE_MAX_LENGTH = 200;
export const NOTES_MAX_LENGTH = 2000;
/** 一次 next-due 请求最多查多少个记录。 */
export const NEXT_DUE_MAX_IDS = 100;

export const TASK_STATUSES = ["not_started", "in_progress", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["high", "normal", "low"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_SOURCES = ["user", "assistant", "workflow", "import"] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

export const TASK_LINK_TYPES = ["company", "contact"] as const;
export type TaskLinkType = (typeof TASK_LINK_TYPES)[number];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: "未开始",
  in_progress: "进行中",
  done: "已完成",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: "高",
  normal: "普通",
  low: "低",
};

export const SOURCE_LABELS: Record<TaskSource, string> = {
  user: "手工",
  assistant: "助理",
  workflow: "工作流",
  import: "导入",
};

/** 指派人筛选 / 未指派三项的特殊取值（与接口约定一致）。 */
export const ASSIGNEE_NONE = "none";
export const ASSIGNEE_ASSISTANT = "assistant";
export const ASSIGNEE_REMOVED = "removed";

/** 任务与记录上显示的用户：removed = 已不是本组织正式成员。 */
export const userRefSchema = z.object({
  id: publicId("usr"),
  email: z.string(),
  removed: z.boolean(),
});
export type UserRef = z.infer<typeof userRefSchema>;

export const taskDueSchema = z.object({
  /** YYYY-MM-DD（本地日历日，不参与时区换算）。 */
  date: z.string(),
  /** HH:mm；null = 只有日期。 */
  time: z.string().nullable(),
});
export type TaskDue = z.infer<typeof taskDueSchema>;

export const taskAssigneeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("member"), user: userRefSchema }),
  z.object({ kind: z.literal("assistant") }),
]);
export type TaskAssignee = z.infer<typeof taskAssigneeSchema>;

export const taskLinkSchema = z.object({
  type: z.enum(TASK_LINK_TYPES),
  id: z.string(),
  name: z.string(),
});
export type TaskLink = z.infer<typeof taskLinkSchema>;

const completedBySchema = z.object({
  user: userRefSchema.nullable(),
  source: z.enum(["user", "assistant", "workflow"]),
});

export const taskSchema = z.object({
  id: publicId("tsk"),
  title: z.string(),
  status: z.enum(TASK_STATUSES),
  due: taskDueSchema.nullable(),
  priority: z.enum(TASK_PRIORITIES),
  assignee: taskAssigneeSchema.nullable(),
  source: z.enum(TASK_SOURCES),
  links: z.array(taskLinkSchema),
  notes: z.string(),
  createdBy: userRefSchema.nullable(),
  createdAt: z.string(),
  completedBy: completedBySchema.nullable(),
  completedAt: z.string().nullable(),
  updatedBy: userRefSchema.nullable(),
  updatedAt: z.string(),
});
export type Task = z.infer<typeof taskSchema>;

export const taskEnvelopeSchema = z.object({ task: taskSchema });

export const taskCountsSchema = z.object({
  all: z.number(),
  notStarted: z.number(),
  inProgress: z.number(),
  done: z.number(),
});
export type TaskCounts = z.infer<typeof taskCountsSchema>;

export const taskFacetsSchema = z.object({
  /** 仍是成员、且在任务里出现过的指派人（usr_，按邮箱升序）。 */
  memberIds: z.array(z.string()),
  assistant: z.boolean(),
  unassigned: z.boolean(),
  removed: z.boolean(),
});
export type TaskFacets = z.infer<typeof taskFacetsSchema>;

export const taskListSchema = z.object({
  tasks: z.array(taskSchema),
  counts: taskCountsSchema,
  facets: taskFacetsSchema,
});
export type TaskList = z.infer<typeof taskListSchema>;

/** next-due 的单个值：任务只是渲染需要的几个字段。 */
export const nextDueItemSchema = z.object({
  id: publicId("tsk"),
  title: z.string(),
  due: taskDueSchema,
  assignee: taskAssigneeSchema.nullable(),
});
export type NextDueItem = z.infer<typeof nextDueItemSchema>;

/** 接口把每条包在 `{ task }` 里；值为 null 表示这个记录没有到期任务。 */
export const nextDueMapSchema = z.object({
  items: z.record(z.string(), z.object({ task: nextDueItemSchema }).nullable()),
});
export type NextDueMap = z.infer<typeof nextDueMapSchema>;

/** 入参：`time` 缺省 / null 表示只定日期。 */
export interface TaskDueInput {
  date: string;
  time?: string | null;
}

export type AssigneeInput = { kind: "assistant" } | { kind: "member"; userId: string } | null;

export interface TaskLinkRef {
  type: TaskLinkType;
  id: string;
}

export interface CreateTaskInput {
  title: string;
  due?: TaskDueInput | null;
  priority?: TaskPriority;
  assignee?: AssigneeInput;
  links?: TaskLinkRef[];
  notes?: string;
}

export interface UpdateTaskInput {
  title?: string;
  status?: TaskStatus;
  due?: TaskDueInput | null;
  priority?: TaskPriority;
  assignee?: AssigneeInput;
  notes?: string;
  links?: { add?: TaskLinkRef[]; remove?: TaskLinkRef[] };
}

/** 成员目录里的一个人（新建 / 改派用），与客户档案共用。 */
export type { Person } from "@/features/customers/schema";

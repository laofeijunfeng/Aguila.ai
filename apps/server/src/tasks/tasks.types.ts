import type { PublicId } from "../db/public-id.js";
import type { Pk } from "../db/public-id.js";

export type TaskStatus = "not_started" | "in_progress" | "done";
export type TaskPriority = "high" | "normal" | "low";
export type TaskSource = "user" | "assistant" | "workflow" | "import";
export type TaskCompletedSource = "user" | "assistant" | "workflow";

/** 用户引用：对外 id + 邮箱；removed = 已不是当前组织的正式成员（读时判断）。 */
export interface UserRef {
  id: PublicId<"usr">;
  email: string;
  removed: boolean;
}

/** 到期日：date 为 YYYY-MM-DD，time 为 HH:mm 或 null。 */
export interface TaskDue {
  date: string;
  time: string | null;
}

export type TaskAssignee = { kind: "member"; user: UserRef } | { kind: "assistant" };

export type TaskLinkType = "company" | "contact";

export interface TaskLink {
  type: TaskLinkType;
  id: string;
  name: string;
}

export interface Task {
  id: PublicId<"tsk">;
  title: string;
  status: TaskStatus;
  due: TaskDue | null;
  priority: TaskPriority;
  /** null = 未指派；用户被删的 member 任务按 null 输出。 */
  assignee: TaskAssignee | null;
  source: TaskSource;
  /** 只含仍存在且同空间的记录；按 created_at, id 升序。 */
  links: TaskLink[];
  notes: string;
  /** 创建人被删 → null。 */
  createdBy: UserRef | null;
  createdAt: Date;
  /** 未完成 → null。 */
  completedBy: { user: UserRef | null; source: TaskCompletedSource } | null;
  completedAt: Date | null;
  updatedBy: UserRef | null;
  updatedAt: Date;
}

export interface TaskEnvelope {
  task: Task;
}

export interface TaskCounts {
  all: number;
  notStarted: number;
  inProgress: number;
  done: number;
}

export interface TaskFacets {
  /** 仍是成员且在任务里出现过的指派人，按邮箱升序。 */
  memberIds: PublicId<"usr">[];
  assistant: boolean;
  unassigned: boolean;
  removed: boolean;
}

export interface TaskList {
  tasks: Task[];
  counts: TaskCounts;
  facets: TaskFacets;
}

export interface NextDueTask {
  id: PublicId<"tsk">;
  title: string;
  due: TaskDue;
  assignee: TaskAssignee | null;
}

export interface NextDueItem {
  task: NextDueTask;
}

export type NextDueMap = Record<string, NextDueItem | null>;

/** `assignee` 查询过滤：usr_ / assistant / none / removed。 */
export type AssigneeFilter =
  | { kind: "member"; userId: PublicId<"usr"> }
  | { kind: "assistant" }
  | { kind: "none" }
  | { kind: "removed" };

/** 记录引用（公司或联系人）。 */
export interface TaskLinkRef {
  type: TaskLinkType;
  id: PublicId<"cmp"> | PublicId<"ctc">;
}

/** `record` 查询过滤。 */
export interface RecordFilter {
  type: TaskLinkType;
  id: PublicId<"cmp"> | PublicId<"ctc">;
}

/** 指派人入参：null = 未指派；member 的 userId 必须是本组织正式成员。 */
export type AssigneeInput =
  { kind: "assistant" } | { kind: "member"; userId?: PublicId<"usr"> } | null;

/** 到期日入参：null = 未设；date 必须 YYYY-MM-DD 且真实日历日，time 可空。 */
export interface TaskDueInput {
  date: string;
  time?: string | null;
}

/** 新建任务的入参（不含 status；初始状态恒 not_started）。 */
export interface CreateTaskInput {
  title: string;
  due?: TaskDueInput | null;
  priority?: TaskPriority;
  assignee?: AssigneeInput;
  links?: TaskLinkRef[];
  notes?: string;
}

/** 修改任务的入参；只带要改的字段，undefined = 不动。 */
export interface UpdateTaskInput {
  title?: string;
  status?: TaskStatus;
  due?: TaskDueInput | null;
  priority?: TaskPriority;
  assignee?: AssigneeInput;
  notes?: string;
  links?: {
    add?: TaskLinkRef[];
    remove?: TaskLinkRef[];
  };
}

/**
 * 任务来源（服务层接缝）：user 恒手工；assistant / workflow 必须带批准人的用户主键，
 * 写入时 source = origin.source、createdByUserId = approvedByUserId。
 */
export type TaskOrigin =
  { source: "user" } | { source: "assistant" | "workflow"; approvedByUserId: Pk };

export type NonUserTaskOrigin = Exclude<TaskOrigin, { source: "user" }>;

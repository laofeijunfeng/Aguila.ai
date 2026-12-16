import { desc, sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  time,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { Pk, PublicId } from "../public-id.js";

// Drizzle schema。0001_auth：账号 / 组织 / 空间 / 验证码 / 会话（AGI-1，Q1–Q8 全 A）；0002_rename_hint：一次性提示已看过（AGI-2，Q1=A）；0003_members：待加入记录、无组织会话、上次使用的空间（AGI-3，Q1=A Q2=A Q3=A）；0004_customers：公司 / 联系人 / 活动事件（AGI-4，Q1–Q6 全 A）；0005_tasks：任务 / 任务关联记录 / 活动事件加 task_deleted（AGI-5，Q1–Q7 全 A）。
// 约定：实体表主键 bigint identity 只在库内用；public_id 是唯一出口（docs/adr/0001-public-ids.md）。
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** 库内主键列：bigint identity。 */
const pk = () =>
  bigint("id", { mode: "number" }).$type<Pk>().primaryKey().generatedAlwaysAsIdentity();

export const users = pgTable("users", {
  id: pk(),
  publicId: text("public_id").$type<PublicId<"usr">>().notNull().unique(),
  email: text("email").notNull().unique(),
  createdAt: createdAt(),
  /** AGI-2 Q1=A：「组织名和空间名都可以修改」提示是否已看过；服务端记录，换设备不再出现。 */
  renameHintSeen: boolean("rename_hint_seen").notNull().default(false),
  /** AGI-3 Q3=A：上次使用的空间；登录落点与「你已不在「X」」提示都靠它。空间删除时置空。 */
  lastSpaceId: bigint("last_space_id", { mode: "number" })
    .$type<Pk>()
    .references(() => spaces.id, { onDelete: "set null" }),
});

export const organizations = pgTable("organizations", {
  id: pk(),
  publicId: text("public_id").$type<PublicId<"org">>().notNull().unique(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const organizationMembers = pgTable(
  "organization_members",
  {
    id: pk(),
    publicId: text("public_id").$type<PublicId<"mem">>().notNull().unique(),
    organizationId: bigint("organization_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["admin", "member"] }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("organization_members_organization_user_key").on(
      table.organizationId,
      table.userId,
    ),
  ],
);

/**
 * AGI-3 Q1=A：待加入记录——邮箱已定、人还没来。对方用该邮箱登录时转成 organization_members 并删除本行。
 * 「已是成员」按本组织的正式成员 + 待加入记录一起判断；同一邮箱在别的组织不影响添加。
 */
export const organizationPendingMembers = pgTable(
  "organization_pending_members",
  {
    id: pk(),
    publicId: text("public_id").$type<PublicId<"pdm">>().notNull().unique(),
    organizationId: bigint("organization_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role", { enum: ["admin", "member"] }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("organization_pending_members_organization_email_key").on(
      table.organizationId,
      table.email,
    ),
    // 登录时按邮箱找待加入记录
    index("organization_pending_members_email_idx").on(table.email),
  ],
);

export const spaces = pgTable(
  "spaces",
  {
    id: pk(),
    publicId: text("public_id").$type<PublicId<"spc">>().notNull().unique(),
    organizationId: bigint("organization_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [
    // Q17=A：每个组织恰一个默认空间
    uniqueIndex("spaces_one_default_per_organization")
      .on(table.organizationId)
      .where(sql`${table.isDefault}`),
  ],
);

export const emailVerificationCodes = pgTable("email_verification_codes", {
  email: text("email").primaryKey(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const authSendEvents = pgTable(
  "auth_send_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    email: text("email").notNull(),
    ip: text("ip").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("auth_send_events_email_created_idx").on(table.email, table.createdAt),
    index("auth_send_events_ip_created_idx").on(table.ip, table.createdAt),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: pk(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: bigint("user_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** AGI-3 Q2=A：可空（drizzle 列默认可空）——登录了但一个组织都不剩的会话；组织路由由 AuthGuard 拒绝。 */
    organizationId: bigint("organization_id", { mode: "number" })
      .$type<Pk>()
      .references(() => organizations.id, { onDelete: "cascade" }),
    spaceId: bigint("space_id", { mode: "number" })
      .$type<Pk>()
      .references(() => spaces.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("sessions_expires_at_idx").on(table.expiresAt)],
);

/**
 * AGI-4：公司（客户档案的上层）。public_id 前缀 cmp_；space_id 是租户列，repository 层统一过滤。
 * owner_user_id 存用户主键：负责人被移出组织后公司保留，读时再判断他是否仍是成员；用户被删时置空。
 * last_activity_at 是「最近活动时间」的冗余列，与 activities 里本公司最新一条事件的 occurred_at 始终相等（同一事务写入）。
 */
export const companies = pgTable(
  "companies",
  {
    id: pk(),
    publicId: text("public_id").$type<PublicId<"cmp">>().notNull().unique(),
    spaceId: bigint("space_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** 规范化后的小写主机名；没填是空串。 */
    domain: text("domain").notNull().default(""),
    ownerUserId: bigint("owner_user_id", { mode: "number" })
      .$type<Pk>()
      .references(() => users.id, { onDelete: "set null" }),
    notes: text("notes").notNull().default(""),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [
    // 列表按名称排序与 q 搜索
    index("companies_space_name_idx").on(table.spaceId, table.name),
    // 列表按最近活动时间排序
    index("companies_space_last_activity_at_idx").on(table.spaceId, table.lastActivityAt),
  ],
);

/** AGI-4：联系人（客户档案的下层，一级对象）。可以不属于任何公司（company_id 为 null）。 */
export const contacts = pgTable(
  "contacts",
  {
    id: pk(),
    publicId: text("public_id").$type<PublicId<"ctc">>().notNull().unique(),
    spaceId: bigint("space_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    companyId: bigint("company_id", { mode: "number" })
      .$type<Pk>()
      .references(() => companies.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    jobTitle: text("job_title").notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [
    // 列表按名称排序与 q 搜索
    index("contacts_space_name_idx").on(table.spaceId, table.name),
    // 公司页联系人 tab 按公司取
    index("contacts_company_id_idx").on(table.companyId),
  ],
);

/** activities.changes 的一行：哪个字段、从什么改成什么（owner / company 存对外 id，其余存原值）。 */
export interface ActivityChange {
  field: string;
  from: string | null;
  to: string | null;
}

/**
 * AGI-4 Q2=A：每次写入的事件流水——活动时间线（AGI-7）的数据来源，「所有写入带来源」从这里成立；本期任何接口都不读它。
 * 条目没有对外 id：前端不单独引用某一条活动（docs/adr/0001-public-ids.md），需要时再加列。
 */
export const activities = pgTable(
  "activities",
  {
    id: pk(),
    spaceId: bigint("space_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    companyId: bigint("company_id", { mode: "number" })
      .$type<Pk>()
      .references(() => companies.id, { onDelete: "cascade" }),
    contactId: bigint("contact_id", { mode: "number" })
      .$type<Pk>()
      .references(() => contacts.id, { onDelete: "cascade" }),
    // AGI-5 Q6=A：删除任务时在每条关联记录上留一条事件；不动列（text），只扩 TS 枚举
    action: text("action", { enum: ["created", "updated", "task_deleted"] }).notNull(),
    /** 改了哪些字段；created 事件为 null。 */
    changes: jsonb("changes").$type<ActivityChange[]>(),
    /** 写入来源：用户手工（本期唯一来源）/ 助理 / 工作流 / 导入。 */
    source: text("source", { enum: ["user", "assistant", "workflow", "import"] })
      .notNull()
      .default("user"),
    actorUserId: bigint("actor_user_id", { mode: "number" })
      .$type<Pk>()
      .references(() => users.id, { onDelete: "set null" }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // 活动时间线按公司 / 联系人取，最新在前
    index("activities_company_id_occurred_at_idx").on(table.companyId, desc(table.occurredAt)),
    index("activities_contact_id_occurred_at_idx").on(table.contactId, desc(table.occurredAt)),
  ],
);

/**
 * AGI-5 Q2=A：任务的到期日 = date + 可选 time 两列，原样存用户填的「12月17日 09:00」，
 * 不换算时区；逾期只看日期（带时刻的任务当天结束前不算逾期），时刻只用于同日内排序与显示。
 * due_date 为空时 due_time 也为空；有日期时时刻可空。
 *
 * AGI-5 Q3=A：指派人 = 类型 + 成员列：assignee_kind null = 未指派，assistant = 助理（不指成员），
 * member = 某个用户（assignee_user_id）。被指派成员移出组织时任务保留，读时按成员关系判断 removed；
 * 用户被删时置空（assignee_kind 保留 member，读时按 null 处理成「未指派」）。
 *
 * 完成：status = done 时写 completed_by_user_id / completed_source / completed_at；
 * 改到任何非完成状态时三者清空（取消完成固定回到 not_started）。已完成任务仍可改其他字段。
 */
export const tasks = pgTable(
  "tasks",
  {
    id: pk(),
    publicId: text("public_id").$type<PublicId<"tsk">>().notNull().unique(),
    spaceId: bigint("space_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    status: text("status", { enum: ["not_started", "in_progress", "done"] })
      .notNull()
      .default("not_started"),
    dueDate: date("due_date"),
    dueTime: time("due_time"),
    priority: text("priority", { enum: ["high", "normal", "low"] })
      .notNull()
      .default("normal"),
    assigneeKind: text("assignee_kind", { enum: ["member", "assistant"] }),
    assigneeUserId: bigint("assignee_user_id", { mode: "number" })
      .$type<Pk>()
      .references(() => users.id, { onDelete: "set null" }),
    notes: text("notes").notNull().default(""),
    source: text("source", { enum: ["user", "assistant", "workflow", "import"] })
      .notNull()
      .default("user"),
    createdByUserId: bigint("created_by_user_id", { mode: "number" })
      .$type<Pk>()
      .references(() => users.id, { onDelete: "set null" }),
    completedByUserId: bigint("completed_by_user_id", { mode: "number" })
      .$type<Pk>()
      .references(() => users.id, { onDelete: "set null" }),
    completedSource: text("completed_source", { enum: ["user", "assistant", "workflow"] }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    updatedByUserId: bigint("updated_by_user_id", { mode: "number" })
      .$type<Pk>()
      .references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // 列表固定排序与到期视图：空间内按状态、到期日、时刻、创建时间
    index("tasks_space_status_due_idx").on(
      table.spaceId,
      table.status,
      table.dueDate,
      table.dueTime,
    ),
  ],
);

/**
 * AGI-5 Q4=A：任务 ↔ 记录的多态关联（不建外键；记录存在性、同空间、是否已删除由 service 校验，读取时再剔除）。
 * record_type 目前只登记 company / contact；模板对象（AGI-11）落地时在登记表加类型，不改表。
 * 条目没有对外 id：前端通过「任务 + 记录」引用它（docs/adr/0001-public-ids.md）。
 */
export const taskRecordLinks = pgTable(
  "task_record_links",
  {
    id: pk(),
    spaceId: bigint("space_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    taskId: bigint("task_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    recordType: text("record_type", { enum: ["company", "contact"] }).notNull(),
    recordId: bigint("record_id", { mode: "number" }).$type<Pk>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    // 同一记录只关联一次
    uniqueIndex("task_record_links_task_record_key").on(
      table.taskId,
      table.recordType,
      table.recordId,
    ),
    // 记录页任务 tab 与「下一个到期任务」：按记录找任务
    index("task_record_links_space_record_idx").on(table.spaceId, table.recordType, table.recordId),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type OrganizationRow = typeof organizations.$inferSelect;
export type OrganizationMemberRow = typeof organizationMembers.$inferSelect;
export type SpaceRow = typeof spaces.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type OrganizationPendingMemberRow = typeof organizationPendingMembers.$inferSelect;
export type EmailVerificationCodeRow = typeof emailVerificationCodes.$inferSelect;
export type CompanyRow = typeof companies.$inferSelect;
export type ContactRow = typeof contacts.$inferSelect;
export type TaskRow = typeof tasks.$inferSelect;
export type TaskRecordLinkRow = typeof taskRecordLinks.$inferSelect;
export type ActivityRow = typeof activities.$inferSelect;

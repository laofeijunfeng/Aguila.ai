import { and, asc, count, eq, inArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { AppExecutor } from "../db/db.service.js";
import { newPublicId, type Pk, type PublicId } from "../db/public-id.js";
import {
  activities,
  companies,
  contacts,
  organizationMembers,
  taskRecordLinks,
  tasks,
  users,
  type ActivityRow,
} from "../db/schema/index.js";
import type {
  AssigneeFilter,
  NextDueMap,
  NextDueTask,
  RecordFilter,
  Task,
  TaskCounts,
  TaskDue,
  TaskFacets,
  TaskLink,
  TaskLinkType,
  TaskPriority,
  TaskSource,
  TaskStatus,
} from "./tasks.types.js";

/**
 * 数据的租户范围：业务行按 spaceId 过滤；成员关系（指派人 / 创建人 / 完成人的 removed）按 organizationId 判断。
 * 与 customers.repository.ts 的同名接口结构一致，service 直接把调用者传进来。
 */
export interface Tenant {
  spaceId: Pk;
  organizationId: Pk;
}

/** 落库的任务字段（service 已完成规范化与校验）。 */
export interface TaskInsert {
  spaceId: Pk;
  title: string;
  status: TaskStatus;
  dueDate: string | null;
  dueTime: string | null;
  priority: TaskPriority;
  assigneeKind: "member" | "assistant" | null;
  assigneeUserId: Pk | null;
  notes: string;
  source: TaskSource;
  createdByUserId: Pk | null;
  completedByUserId: Pk | null;
  completedSource: "user" | "assistant" | "workflow" | null;
  completedAt: Date | null;
  updatedByUserId: Pk | null;
  createdAt: Date;
  updatedAt: Date;
}

/** PATCH 时真正要落的字段：只有确实变了的才会进来。 */
export interface TaskPatch {
  title?: string;
  status?: TaskStatus;
  dueDate?: string | null;
  dueTime?: string | null;
  priority?: TaskPriority;
  assigneeKind?: "member" | "assistant" | null;
  assigneeUserId?: Pk | null;
  notes?: string;
  completedByUserId?: Pk | null;
  completedSource?: "user" | "assistant" | "workflow" | null;
  completedAt?: Date | null;
}

/** 任务行 + 库内主键：改动只认主键。 */
export interface TaskRecord {
  pk: Pk;
  task: Task;
}

/** 一条已解析的记录关联：事件写入与响应都要用。 */
export interface ResolvedLink {
  type: TaskLinkType;
  recordPk: Pk;
  publicId: PublicId<"cmp"> | PublicId<"ctc">;
  name: string;
  /** 联系人所属公司的库内主键（公司链接为 null）。 */
  companyPk: Pk | null;
}

/** 列表筛选：三组条件可叠加；scopeTaskIds 是 record 范围的任务主键。 */
export interface TaskListFilter {
  status?: TaskStatus;
  assignee?: AssigneeFilter;
  scopeTaskIds?: Pk[];
}

/** 列表一次取全：任务、计数、筛选下拉的候选项。 */
export interface TaskListPage {
  tasks: Task[];
  counts: TaskCounts;
  facets: TaskFacets;
}

/** 事件写入的形状（id 由库生成）。 */
export type ActivityEventInput = Omit<ActivityRow, "id">;

const assigneeUser = alias(users, "task_assignee_user");
const creatorUser = alias(users, "task_creator_user");
const completerUser = alias(users, "task_completer_user");
const editorUser = alias(users, "task_editor_user");
const assigneeMember = alias(organizationMembers, "task_assignee_member");
const creatorMember = alias(organizationMembers, "task_creator_member");
const completerMember = alias(organizationMembers, "task_completer_member");
const editorMember = alias(organizationMembers, "task_editor_member");

/**
 * 任务行 + 四种用户（指派人 / 创建人 / 完成人 / 最后修改人）与各自在本组织的成员行。
 * removed 读时判断：用户被移出组织后任务保留，连不上当前组织的成员行就是 removed。
 * due_date / due_time 用 ::text 取回：pg 会把 date 解析成本地时区的 Date，直接读会差一天。
 */
const taskViewColumns = {
  id: tasks.id,
  publicId: tasks.publicId,
  title: tasks.title,
  status: tasks.status,
  dueDate: sql<string | null>`${tasks.dueDate}::text`,
  dueTime: sql<string | null>`${tasks.dueTime}::text`,
  priority: tasks.priority,
  assigneeKind: tasks.assigneeKind,
  assigneeUserId: tasks.assigneeUserId,
  assigneePublicId: assigneeUser.publicId,
  assigneeEmail: assigneeUser.email,
  assigneeMembershipId: assigneeMember.id,
  notes: tasks.notes,
  source: tasks.source,
  createdByUserId: tasks.createdByUserId,
  createdByPublicId: creatorUser.publicId,
  createdByEmail: creatorUser.email,
  createdByMembershipId: creatorMember.id,
  completedByUserId: tasks.completedByUserId,
  completedByPublicId: completerUser.publicId,
  completedByEmail: completerUser.email,
  completedByMembershipId: completerMember.id,
  completedSource: tasks.completedSource,
  completedAt: tasks.completedAt,
  updatedByUserId: tasks.updatedByUserId,
  updatedByPublicId: editorUser.publicId,
  updatedByEmail: editorUser.email,
  updatedByMembershipId: editorMember.id,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt,
};

interface TaskViewRow {
  id: Pk;
  publicId: PublicId<"tsk">;
  title: string;
  status: TaskStatus;
  dueDate: string | null;
  dueTime: string | null;
  priority: TaskPriority;
  assigneeKind: "member" | "assistant" | null;
  assigneeUserId: Pk | null;
  assigneePublicId: PublicId<"usr"> | null;
  assigneeEmail: string | null;
  assigneeMembershipId: Pk | null;
  notes: string;
  source: TaskSource;
  createdByUserId: Pk | null;
  createdByPublicId: PublicId<"usr"> | null;
  createdByEmail: string | null;
  createdByMembershipId: Pk | null;
  completedByUserId: Pk | null;
  completedByPublicId: PublicId<"usr"> | null;
  completedByEmail: string | null;
  completedByMembershipId: Pk | null;
  completedSource: "user" | "assistant" | "workflow" | null;
  completedAt: Date | null;
  updatedByUserId: Pk | null;
  updatedByPublicId: PublicId<"usr"> | null;
  updatedByEmail: string | null;
  updatedByMembershipId: Pk | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * 固定排序（前端 lib/sort.ts 同序）：未完成在前；到期日升序、无到期日在后；同日按时刻、无时刻在后；
 * 再按创建时间；已完成在后按完成时间倒序（没有完成时间的最后），最后按主键兜底稳定。
 */
const taskOrder = sql`
  (${tasks.status} = 'done') asc,
  case when ${tasks.status} = 'done' then null else ${tasks.dueDate} end asc nulls last,
  case when ${tasks.status} = 'done' then null else ${tasks.dueTime} end asc nulls last,
  case when ${tasks.status} = 'done' then ${tasks.completedAt} end desc nulls last,
  ${tasks.createdAt} asc,
  ${tasks.id} asc
`;

function toUserRef(
  publicId: PublicId<"usr"> | null,
  email: string | null,
  membershipId: Pk | null,
): { id: PublicId<"usr">; email: string; removed: boolean } | null {
  if (publicId === null || email === null) return null;
  return { id: publicId, email, removed: membershipId === null };
}

function toDue(date: string | null, time: string | null): TaskDue | null {
  if (date === null) return null;
  return { date, time: time === null ? null : time.slice(0, 5) };
}

/** 一行任务 + 它的关联记录 → 对外形状。 */
function toTask(row: TaskViewRow, links: TaskLink[]): Task {
  const memberAssignee =
    row.assigneeKind === "member" && row.assigneePublicId !== null && row.assigneeEmail !== null
      ? {
          kind: "member" as const,
          user: {
            id: row.assigneePublicId,
            email: row.assigneeEmail,
            removed: row.assigneeMembershipId === null,
          },
        }
      : null;
  const assignee =
    row.assigneeKind === "assistant" ? ({ kind: "assistant" } as const) : memberAssignee;
  return {
    id: row.publicId,
    title: row.title,
    status: row.status,
    due: toDue(row.dueDate, row.dueTime),
    priority: row.priority,
    assignee,
    source: row.source,
    links,
    notes: row.notes,
    createdBy: toUserRef(row.createdByPublicId, row.createdByEmail, row.createdByMembershipId),
    createdAt: row.createdAt,
    completedBy:
      row.completedAt === null
        ? null
        : {
            user: toUserRef(
              row.completedByPublicId,
              row.completedByEmail,
              row.completedByMembershipId,
            ),
            // 已完成的事务里恒写 source；历史行缺省按手工
            source: row.completedSource ?? "user",
          },
    completedAt: row.completedAt,
    updatedBy: toUserRef(row.updatedByPublicId, row.updatedByEmail, row.updatedByMembershipId),
    updatedAt: row.updatedAt,
  };
}

/** 关联条目排序：按写入顺序（created_at, id）稳定。 */
function compareLinkOrder(a: { createdAt: Date; id: Pk }, b: { createdAt: Date; id: Pk }) {
  const byTime = a.createdAt.getTime() - b.createdAt.getTime();
  return byTime !== 0 ? byTime : a.id - b.id;
}

/**
 * 任务 / 任务关联记录 / 删除事件的数据访问。只认主键；对外 id 只在入参解析（public_id → 主键）
 * 与随行返回时出现。每个方法都要求调用方传 Tenant：任务行在 SQL 层就按 space_id 过滤。
 */
export class TasksRepository {
  /** 任务行 + 四个用户 + 成员关系（见 taskViewColumns）。 */
  private taskQuery(db: AppExecutor, tenant: Tenant, ...conditions: (SQL | undefined)[]) {
    return db
      .select(taskViewColumns)
      .from(tasks)
      .leftJoin(assigneeUser, eq(tasks.assigneeUserId, assigneeUser.id))
      .leftJoin(
        assigneeMember,
        and(
          eq(assigneeMember.userId, tasks.assigneeUserId),
          eq(assigneeMember.organizationId, tenant.organizationId),
        ),
      )
      .leftJoin(creatorUser, eq(tasks.createdByUserId, creatorUser.id))
      .leftJoin(
        creatorMember,
        and(
          eq(creatorMember.userId, tasks.createdByUserId),
          eq(creatorMember.organizationId, tenant.organizationId),
        ),
      )
      .leftJoin(completerUser, eq(tasks.completedByUserId, completerUser.id))
      .leftJoin(
        completerMember,
        and(
          eq(completerMember.userId, tasks.completedByUserId),
          eq(completerMember.organizationId, tenant.organizationId),
        ),
      )
      .leftJoin(editorUser, eq(tasks.updatedByUserId, editorUser.id))
      .leftJoin(
        editorMember,
        and(
          eq(editorMember.userId, tasks.updatedByUserId),
          eq(editorMember.organizationId, tenant.organizationId),
        ),
      )
      .where(and(eq(tasks.spaceId, tenant.spaceId), ...conditions));
  }

  /** 直接关联某条记录的任务主键（record 筛选与范围计数用）。 */
  async tasksLinkedTo(
    db: AppExecutor,
    tenant: Tenant,
    record: { type: TaskLinkType; recordPk: Pk },
  ): Promise<Pk[]> {
    const rows = await db
      .select({ taskId: taskRecordLinks.taskId })
      .from(taskRecordLinks)
      .where(
        and(
          eq(taskRecordLinks.spaceId, tenant.spaceId),
          eq(taskRecordLinks.recordType, record.type),
          eq(taskRecordLinks.recordId, record.recordPk),
        ),
      );
    return rows.map((row) => row.taskId);
  }

  /**
   * 按筛选取一页（不分页，仓库约定）：status / assignee 叠加，scopeTaskIds 限定 record 范围。
   * counts 与 facets 只受 record 范围影响，不随 status / assignee 变化。
   */
  async listTasks(db: AppExecutor, tenant: Tenant, filter: TaskListFilter): Promise<TaskListPage> {
    const scope =
      filter.scopeTaskIds === undefined
        ? undefined
        : filter.scopeTaskIds.length === 0
          ? sql`false`
          : inArray(tasks.id, filter.scopeTaskIds);
    const conditions: (SQL | undefined)[] = [scope, this.assigneeCondition(filter.assignee)];
    if (filter.status !== undefined) {
      conditions.push(eq(tasks.status, filter.status));
    }
    const rows = await this.taskQuery(db, tenant, ...conditions).orderBy(taskOrder);
    const records = await this.withLinks(
      db,
      tenant,
      rows.map((row) => ({ pk: row.id, task: toTask(row, []) })),
    );
    const [counts, facets] = await Promise.all([
      this.countByStatus(db, tenant, scope),
      this.facets(db, tenant, scope),
    ]);
    return { tasks: records.map((record) => record.task), counts, facets };
  }

  /** assignee 过滤（usr_ / assistant / none / removed）；未给不筛。 */
  private assigneeCondition(filter: AssigneeFilter | undefined): SQL | undefined {
    if (filter === undefined) return undefined;
    switch (filter.kind) {
      case "member":
        return and(eq(tasks.assigneeKind, "member"), eq(assigneeUser.publicId, filter.userId));
      case "assistant":
        return eq(tasks.assigneeKind, "assistant");
      case "none":
        // 未指派：类型为空，或类型是成员但用户已被删（assignee_user_id 置空）
        return sql`(${tasks.assigneeKind} is null or (${tasks.assigneeKind} = 'member' and ${tasks.assigneeUserId} is null))`;
      case "removed":
        // 已移出成员：指了成员、用户还在，但连不上本组织的成员行
        return and(
          eq(tasks.assigneeKind, "member"),
          sql`${tasks.assigneeUserId} is not null`,
          sql`${assigneeMember.id} is null`,
        );
    }
  }

  /** 状态计数（record 范围内全量，不分状态 / 指派人）。 */
  private async countByStatus(
    db: AppExecutor,
    tenant: Tenant,
    scope: SQL | undefined,
  ): Promise<TaskCounts> {
    const rows = await db
      .select({ status: tasks.status, total: count() })
      .from(tasks)
      .where(and(eq(tasks.spaceId, tenant.spaceId), scope))
      .groupBy(tasks.status);
    const counts: TaskCounts = { all: 0, notStarted: 0, inProgress: 0, done: 0 };
    for (const row of rows) {
      const total = Number(row.total);
      counts.all += total;
      if (row.status === "not_started") counts.notStarted = total;
      if (row.status === "in_progress") counts.inProgress = total;
      if (row.status === "done") counts.done = total;
    }
    return counts;
  }

  /** 指派人下拉的候选项（record 范围内出现过的指派人）。 */
  private async facets(
    db: AppExecutor,
    tenant: Tenant,
    scope: SQL | undefined,
  ): Promise<TaskFacets> {
    const rows = await db
      .select({
        kind: tasks.assigneeKind,
        userId: tasks.assigneeUserId,
        publicId: assigneeUser.publicId,
        email: assigneeUser.email,
        membershipId: assigneeMember.id,
      })
      .from(tasks)
      .leftJoin(assigneeUser, eq(tasks.assigneeUserId, assigneeUser.id))
      .leftJoin(
        assigneeMember,
        and(
          eq(assigneeMember.userId, tasks.assigneeUserId),
          eq(assigneeMember.organizationId, tenant.organizationId),
        ),
      )
      .where(and(eq(tasks.spaceId, tenant.spaceId), scope));
    const members = new Map<string, { id: PublicId<"usr">; email: string }>();
    let assistant = false;
    let unassigned = false;
    let removed = false;
    for (const row of rows) {
      if (row.kind === "assistant") assistant = true;
      if (row.kind === null || (row.kind === "member" && row.userId === null)) unassigned = true;
      if (row.kind !== "member" || row.userId === null) continue;
      if (row.membershipId === null) removed = true;
      if (row.publicId !== null && row.email !== null && row.membershipId !== null) {
        members.set(row.publicId, { id: row.publicId, email: row.email });
      }
    }
    const memberIds = [...members.values()]
      .sort((a, b) => a.email.localeCompare(b.email))
      .map((member) => member.id);
    return { memberIds, assistant, unassigned, removed };
  }

  /** 按对外 id 在本空间内定位任务；不在本空间（或不存在）返回 undefined，调用方按 404 处理。 */
  async findTaskRecord(
    db: AppExecutor,
    tenant: Tenant,
    publicId: PublicId<"tsk">,
    /** PATCH / DELETE 传 true：锁住这一行，并发改动在这里排成串。 */
    lock = false,
  ): Promise<TaskRecord | undefined> {
    const query = this.taskQuery(db, tenant, eq(tasks.publicId, publicId)).limit(1);
    const rows = await (lock ? query.for("update", { of: tasks }) : query);
    const row = rows[0];
    if (row === undefined) return undefined;
    const [record] = await this.withLinks(db, tenant, [{ pk: row.id, task: toTask(row, []) }]);
    return record;
  }

  /** 写入后按主键读回，给接口响应；行必须存在，否则说明写入出了问题。 */
  async taskRecordByPk(db: AppExecutor, tenant: Tenant, taskId: Pk): Promise<TaskRecord> {
    const rows = await this.taskQuery(db, tenant, eq(tasks.id, taskId)).limit(1);
    const row = rows[0];
    if (row === undefined) throw new Error("写入 tasks 后没有返回行");
    const [record] = await this.withLinks(db, tenant, [{ pk: row.id, task: toTask(row, []) }]);
    if (record === undefined) throw new Error("写入 tasks 后没有返回行");
    return record;
  }

  /** 按主键批量补齐关联记录（只含仍存在的记录；被删记录的关联读取时剔除）。 */
  private async withLinks(
    db: AppExecutor,
    tenant: Tenant,
    records: TaskRecord[],
  ): Promise<TaskRecord[]> {
    if (records.length === 0) return records;
    const taskPks = records.map((record) => record.pk);
    const [companyRows, contactRows] = await Promise.all([
      db
        .select({
          id: taskRecordLinks.id,
          taskId: taskRecordLinks.taskId,
          recordId: taskRecordLinks.recordId,
          publicId: companies.publicId,
          name: companies.name,
          createdAt: taskRecordLinks.createdAt,
        })
        .from(taskRecordLinks)
        .innerJoin(
          companies,
          and(
            eq(companies.id, taskRecordLinks.recordId),
            eq(companies.spaceId, taskRecordLinks.spaceId),
          ),
        )
        .where(
          and(
            eq(taskRecordLinks.spaceId, tenant.spaceId),
            eq(taskRecordLinks.recordType, "company"),
            inArray(taskRecordLinks.taskId, taskPks),
          ),
        ),
      db
        .select({
          id: taskRecordLinks.id,
          taskId: taskRecordLinks.taskId,
          recordId: taskRecordLinks.recordId,
          publicId: contacts.publicId,
          name: contacts.name,
          createdAt: taskRecordLinks.createdAt,
        })
        .from(taskRecordLinks)
        .innerJoin(
          contacts,
          and(
            eq(contacts.id, taskRecordLinks.recordId),
            eq(contacts.spaceId, taskRecordLinks.spaceId),
          ),
        )
        .where(
          and(
            eq(taskRecordLinks.spaceId, tenant.spaceId),
            eq(taskRecordLinks.recordType, "contact"),
            inArray(taskRecordLinks.taskId, taskPks),
          ),
        ),
    ]);
    const linksByTask = new Map<Pk, { link: TaskLink; createdAt: Date; id: Pk }[]>();
    const add = (
      taskId: Pk,
      type: TaskLinkType,
      row: { id: Pk; recordId: Pk; publicId: string; name: string; createdAt: Date },
    ) => {
      const bucket = linksByTask.get(taskId) ?? [];
      bucket.push({
        link: { type, id: row.publicId, name: row.name },
        createdAt: row.createdAt,
        id: row.id,
      });
      linksByTask.set(taskId, bucket);
    };
    for (const row of companyRows) add(row.taskId, "company", row);
    for (const row of contactRows) add(row.taskId, "contact", row);
    return records.map((record) => {
      const bucket = (linksByTask.get(record.pk) ?? []).sort(compareLinkOrder);
      return { pk: record.pk, task: { ...record.task, links: bucket.map((item) => item.link) } };
    });
  }

  async insertTask(db: AppExecutor, input: TaskInsert): Promise<Pk> {
    const rows = await db
      .insert(tasks)
      .values({ publicId: newPublicId("tsk"), ...input })
      .returning({ id: tasks.id });
    const row = rows[0];
    if (row === undefined) throw new Error("tasks 写入没有返回行");
    return row.id;
  }

  /** 改任务；只会被「确有字段变化」的调用用到。 */
  async updateTask(
    db: AppExecutor,
    tenant: Tenant,
    taskId: Pk,
    patch: TaskPatch,
    updatedByUserId: Pk,
    updatedAt: Date,
  ): Promise<void> {
    const rows = await db
      .update(tasks)
      .set({ ...patch, updatedByUserId, updatedAt })
      .where(and(eq(tasks.spaceId, tenant.spaceId), eq(tasks.id, taskId)))
      .returning({ id: tasks.id });
    if (rows[0] === undefined) throw new Error("写入 tasks 后没有返回行");
  }

  async deleteTask(db: AppExecutor, tenant: Tenant, taskId: Pk): Promise<void> {
    await db.delete(tasks).where(and(eq(tasks.spaceId, tenant.spaceId), eq(tasks.id, taskId)));
  }

  /** 解析一批关联记录：只认本空间里仍存在的公司 / 联系人。 */
  async resolveLinks(
    db: AppExecutor,
    tenant: Tenant,
    refs: { type: TaskLinkType; id: PublicId<"cmp"> | PublicId<"ctc"> }[],
  ): Promise<ResolvedLink[]> {
    if (refs.length === 0) return [];
    const companyIds = refs
      .filter((ref) => ref.type === "company")
      .map((ref) => ref.id as PublicId<"cmp">);
    const contactIds = refs
      .filter((ref) => ref.type === "contact")
      .map((ref) => ref.id as PublicId<"ctc">);
    const [companyRows, contactRows] = await Promise.all([
      companyIds.length === 0
        ? Promise.resolve([])
        : db
            .select({ pk: companies.id, publicId: companies.publicId, name: companies.name })
            .from(companies)
            .where(
              and(eq(companies.spaceId, tenant.spaceId), inArray(companies.publicId, companyIds)),
            ),
      contactIds.length === 0
        ? Promise.resolve([])
        : db
            .select({
              pk: contacts.id,
              publicId: contacts.publicId,
              name: contacts.name,
              companyPk: contacts.companyId,
            })
            .from(contacts)
            .where(
              and(eq(contacts.spaceId, tenant.spaceId), inArray(contacts.publicId, contactIds)),
            ),
    ]);
    const resolved: ResolvedLink[] = [];
    for (const row of companyRows) {
      resolved.push({
        type: "company",
        recordPk: row.pk,
        publicId: row.publicId,
        name: row.name,
        companyPk: null,
      });
    }
    for (const row of contactRows) {
      resolved.push({
        type: "contact",
        recordPk: row.pk,
        publicId: row.publicId,
        name: row.name,
        companyPk: row.companyPk,
      });
    }
    return resolved;
  }

  /** 加关联；已存在的（唯一键）忽略。 */
  async insertLinks(
    db: AppExecutor,
    tenant: Tenant,
    taskId: Pk,
    links: ResolvedLink[],
  ): Promise<void> {
    if (links.length === 0) return;
    await db
      .insert(taskRecordLinks)
      .values(
        links.map((link) => ({
          spaceId: tenant.spaceId,
          taskId,
          recordType: link.type,
          recordId: link.recordPk,
        })),
      )
      .onConflictDoNothing();
  }

  /** 删关联（按类型 + 主键）；不存在的忽略。 */
  async deleteLinks(
    db: AppExecutor,
    tenant: Tenant,
    taskId: Pk,
    links: ResolvedLink[],
  ): Promise<void> {
    for (const link of links) {
      await db
        .delete(taskRecordLinks)
        .where(
          and(
            eq(taskRecordLinks.spaceId, tenant.spaceId),
            eq(taskRecordLinks.taskId, taskId),
            eq(taskRecordLinks.recordType, link.type),
            eq(taskRecordLinks.recordId, link.recordPk),
          ),
        );
    }
  }

  /** 任务的全部关联（删除任务前取出来写事件；已经按仍存在的记录解析好）。 */
  async linksOfTask(db: AppExecutor, tenant: Tenant, taskId: Pk): Promise<ResolvedLink[]> {
    const [companyRows, contactRows] = await Promise.all([
      db
        .select({ pk: companies.id, publicId: companies.publicId, name: companies.name })
        .from(taskRecordLinks)
        .innerJoin(companies, eq(companies.id, taskRecordLinks.recordId))
        .where(
          and(
            eq(taskRecordLinks.spaceId, tenant.spaceId),
            eq(taskRecordLinks.taskId, taskId),
            eq(taskRecordLinks.recordType, "company"),
            eq(companies.spaceId, tenant.spaceId),
          ),
        ),
      db
        .select({
          pk: contacts.id,
          publicId: contacts.publicId,
          name: contacts.name,
          companyPk: contacts.companyId,
        })
        .from(taskRecordLinks)
        .innerJoin(contacts, eq(contacts.id, taskRecordLinks.recordId))
        .where(
          and(
            eq(taskRecordLinks.spaceId, tenant.spaceId),
            eq(taskRecordLinks.taskId, taskId),
            eq(taskRecordLinks.recordType, "contact"),
            eq(contacts.spaceId, tenant.spaceId),
          ),
        ),
    ]);
    return [
      ...companyRows.map((row): ResolvedLink => ({
        type: "company",
        recordPk: row.pk,
        publicId: row.publicId,
        name: row.name,
        companyPk: null,
      })),
      ...contactRows.map((row): ResolvedLink => ({
        type: "contact",
        recordPk: row.pk,
        publicId: row.publicId,
        name: row.name,
        companyPk: row.companyPk,
      })),
    ];
  }

  /**
   * 「下一个到期任务」批量取数。
   * 公司：直接关联该公司的任务 + 关联到该公司联系人的任务；联系人：只取直接关联的。
   * 只算未完成且有到期日的，按到期日、时刻、创建时间、主键取最早一条。
   */
  async nextDue(
    db: AppExecutor,
    tenant: Tenant,
    targets: {
      companies: { pk: Pk; publicId: PublicId<"cmp"> }[];
      contacts: { pk: Pk; publicId: PublicId<"ctc"> }[];
    },
  ): Promise<NextDueMap> {
    const result: NextDueMap = {};
    for (const company of targets.companies) result[company.publicId] = null;
    for (const contact of targets.contacts) result[contact.publicId] = null;
    const companyPks = targets.companies.map((target) => target.pk);
    const contactPks = targets.contacts.map((target) => target.pk);
    if (companyPks.length === 0 && contactPks.length === 0) return result;

    const candidates: { key: string; taskPk: Pk }[] = [];
    if (companyPks.length > 0) {
      const direct = await db
        .select({ recordPk: taskRecordLinks.recordId, taskPk: taskRecordLinks.taskId })
        .from(taskRecordLinks)
        .where(
          and(
            eq(taskRecordLinks.spaceId, tenant.spaceId),
            eq(taskRecordLinks.recordType, "company"),
            inArray(taskRecordLinks.recordId, companyPks),
          ),
        );
      const viaContacts = await db
        .select({ recordPk: contacts.companyId, taskPk: taskRecordLinks.taskId })
        .from(taskRecordLinks)
        .innerJoin(
          contacts,
          and(
            eq(contacts.id, taskRecordLinks.recordId),
            eq(contacts.spaceId, taskRecordLinks.spaceId),
          ),
        )
        .where(
          and(
            eq(taskRecordLinks.spaceId, tenant.spaceId),
            eq(taskRecordLinks.recordType, "contact"),
            inArray(contacts.companyId, companyPks),
          ),
        );
      for (const row of direct) {
        candidates.push({ key: `company:${row.recordPk}`, taskPk: row.taskPk });
      }
      for (const row of viaContacts) {
        if (row.recordPk === null) continue;
        candidates.push({ key: `company:${row.recordPk}`, taskPk: row.taskPk });
      }
    }
    if (contactPks.length > 0) {
      const direct = await db
        .select({ recordPk: taskRecordLinks.recordId, taskPk: taskRecordLinks.taskId })
        .from(taskRecordLinks)
        .where(
          and(
            eq(taskRecordLinks.spaceId, tenant.spaceId),
            eq(taskRecordLinks.recordType, "contact"),
            inArray(taskRecordLinks.recordId, contactPks),
          ),
        );
      for (const row of direct) {
        candidates.push({ key: `contact:${row.recordPk}`, taskPk: row.taskPk });
      }
    }
    if (candidates.length === 0) return result;

    const taskPks = [...new Set(candidates.map((candidate) => candidate.taskPk))];
    const rows = await db
      .select({
        id: tasks.id,
        publicId: tasks.publicId,
        title: tasks.title,
        dueDate: sql<string | null>`${tasks.dueDate}::text`,
        dueTime: sql<string | null>`${tasks.dueTime}::text`,
        assigneeKind: tasks.assigneeKind,
        assigneePublicId: assigneeUser.publicId,
        assigneeEmail: assigneeUser.email,
        assigneeMembershipId: assigneeMember.id,
        createdAt: tasks.createdAt,
      })
      .from(tasks)
      .leftJoin(assigneeUser, eq(tasks.assigneeUserId, assigneeUser.id))
      .leftJoin(
        assigneeMember,
        and(
          eq(assigneeMember.userId, tasks.assigneeUserId),
          eq(assigneeMember.organizationId, tenant.organizationId),
        ),
      )
      .where(
        and(
          eq(tasks.spaceId, tenant.spaceId),
          inArray(tasks.id, taskPks),
          sql`${tasks.status} <> 'done'`,
          sql`${tasks.dueDate} is not null`,
        ),
      );
    const byPk = new Map(rows.map((row) => [row.id, row]));
    const publicIds = new Map<string, string>();
    for (const target of targets.companies) {
      publicIds.set(`company:${target.pk}`, target.publicId);
    }
    for (const target of targets.contacts) {
      publicIds.set(`contact:${target.pk}`, target.publicId);
    }
    interface Choice {
      task: NextDueTask;
      dueDate: string;
      dueTime: string | null;
      createdAt: Date;
      pk: Pk;
    }
    const best = new Map<string, Choice>();
    for (const candidate of candidates) {
      const row = byPk.get(candidate.taskPk);
      if (row === undefined || row.dueDate === null) continue;
      const current = best.get(candidate.key);
      if (
        current !== undefined &&
        compareNextDue(
          { dueDate: row.dueDate, dueTime: row.dueTime, createdAt: row.createdAt, pk: row.id },
          {
            dueDate: current.dueDate,
            dueTime: current.dueTime,
            createdAt: current.createdAt,
            pk: current.pk,
          },
        ) >= 0
      ) {
        continue;
      }
      const assignee =
        row.assigneeKind === "assistant"
          ? ({ kind: "assistant" } as const)
          : row.assigneeKind === "member" &&
              row.assigneePublicId !== null &&
              row.assigneeEmail !== null
            ? {
                kind: "member" as const,
                user: {
                  id: row.assigneePublicId,
                  email: row.assigneeEmail,
                  removed: row.assigneeMembershipId === null,
                },
              }
            : null;
      best.set(candidate.key, {
        task: {
          id: row.publicId,
          title: row.title,
          due: { date: row.dueDate, time: row.dueTime === null ? null : row.dueTime.slice(0, 5) },
          assignee,
        },
        dueDate: row.dueDate,
        dueTime: row.dueTime,
        createdAt: row.createdAt,
        pk: row.id,
      });
    }
    for (const [key, value] of best) {
      const publicId = publicIds.get(key);
      if (publicId !== undefined) result[publicId] = { task: value.task };
    }
    return result;
  }

  // ── 事件与最近活动时间 ──

  /** 写一条事件；调用方保证与业务写入在同一事务里。 */
  async insertActivity(db: AppExecutor, input: ActivityEventInput): Promise<void> {
    await db.insert(activities).values(input);
  }

  /** 事件挂在某家公司上时把最近活动时间推到事件时间（只往前推，并发写入不会用旧时间盖掉新时间）。 */
  async touchCompany(
    db: AppExecutor,
    tenant: Tenant,
    companyId: Pk,
    occurredAt: Date,
  ): Promise<void> {
    const rows = await db
      .update(companies)
      .set({ lastActivityAt: sql`greatest(${companies.lastActivityAt}, ${occurredAt})` })
      .where(and(eq(companies.spaceId, tenant.spaceId), eq(companies.id, companyId)))
      .returning({ id: companies.id });
    if (rows[0] === undefined) throw new Error("刷新 companies 最近活动时间后没有返回行");
  }

  // ── 成员（指派人校验）与记录解析 ──

  /** usr_ 对外 id → 用户主键与邮箱。 */
  async findUserByPublicId(
    db: AppExecutor,
    publicId: PublicId<"usr">,
  ): Promise<{ id: Pk; email: string } | undefined> {
    const rows = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.publicId, publicId))
      .limit(1);
    return rows[0];
  }

  /** 该用户在本组织的正式成员行（待加入记录不算）；不是成员返回 undefined。 */
  async findActiveMember(
    db: AppExecutor,
    ids: { organizationId: Pk; userId: Pk },
  ): Promise<{ id: Pk } | undefined> {
    const rows = await db
      .select({ id: organizationMembers.id })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, ids.organizationId),
          eq(organizationMembers.userId, ids.userId),
        ),
      )
      .limit(1);
    return rows[0];
  }

  /** 按对外 id 在本空间内定位记录（公司 / 联系人），供 record 筛选与关联解析。 */
  async findRecordLink(
    db: AppExecutor,
    tenant: Tenant,
    ref: { type: TaskLinkType; id: PublicId<"cmp"> | PublicId<"ctc"> },
  ): Promise<{ pk: Pk } | undefined> {
    if (ref.type === "company") {
      const rows = await db
        .select({ pk: companies.id })
        .from(companies)
        .where(
          and(
            eq(companies.spaceId, tenant.spaceId),
            eq(companies.publicId, ref.id as PublicId<"cmp">),
          ),
        )
        .limit(1);
      return rows[0];
    }
    const rows = await db
      .select({ pk: contacts.id })
      .from(contacts)
      .where(
        and(eq(contacts.spaceId, tenant.spaceId), eq(contacts.publicId, ref.id as PublicId<"ctc">)),
      )
      .limit(1);
    return rows[0];
  }

  /** 按对外 id 批量解析公司 / 联系人（next-due 用）；不在本空间的忽略。 */
  async resolveNextDueTargets(
    db: AppExecutor,
    tenant: Tenant,
    ids: { companies: PublicId<"cmp">[]; contacts: PublicId<"ctc">[] },
  ): Promise<{
    companies: { pk: Pk; publicId: PublicId<"cmp"> }[];
    contacts: { pk: Pk; publicId: PublicId<"ctc"> }[];
  }> {
    const [companyRows, contactRows] = await Promise.all([
      ids.companies.length === 0
        ? Promise.resolve([])
        : db
            .select({ pk: companies.id, publicId: companies.publicId })
            .from(companies)
            .where(
              and(
                eq(companies.spaceId, tenant.spaceId),
                inArray(companies.publicId, ids.companies),
              ),
            )
            .orderBy(asc(companies.id)),
      ids.contacts.length === 0
        ? Promise.resolve([])
        : db
            .select({ pk: contacts.id, publicId: contacts.publicId })
            .from(contacts)
            .where(
              and(eq(contacts.spaceId, tenant.spaceId), inArray(contacts.publicId, ids.contacts)),
            )
            .orderBy(asc(contacts.id)),
    ]);
    return { companies: companyRows, contacts: contactRows };
  }
}

/** 下一个到期任务的比较：到期日 → 时刻（无时刻在后）→ 创建时间 → 主键。 */
function compareNextDue(
  a: { dueDate: string; dueTime: string | null; createdAt: Date; pk: Pk },
  b: { dueDate: string; dueTime: string | null; createdAt: Date; pk: Pk },
): number {
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
  if (a.dueTime !== b.dueTime) {
    if (a.dueTime === null) return 1;
    if (b.dueTime === null) return -1;
    return a.dueTime < b.dueTime ? -1 : 1;
  }
  const byTime = a.createdAt.getTime() - b.createdAt.getTime();
  return byTime !== 0 ? byTime : a.pk - b.pk;
}

export type { RecordFilter };

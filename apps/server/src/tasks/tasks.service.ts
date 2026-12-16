import { HttpStatus, Injectable } from "@nestjs/common";
import { ApiException } from "../common/api.exception.js";
import { DbService, type AppExecutor } from "../db/db.service.js";
import type { Pk, PublicId } from "../db/public-id.js";
import type { ResolvedLink, TaskPatch, Tenant } from "./tasks.repository.js";
import { TasksRepository } from "./tasks.repository.js";
import type {
  AssigneeFilter,
  AssigneeInput,
  CreateTaskInput,
  NextDueMap,
  RecordFilter,
  TaskEnvelope,
  TaskLinkRef,
  TaskList,
  TaskOrigin,
  TaskSource,
  TaskStatus,
  UpdateTaskInput,
} from "./tasks.types.js";

/** 标题与备注上限（PRD §2）。 */
export const TITLE_MAX_LENGTH = 200;
export const NOTES_MAX_LENGTH = 2000;
/** 「下一个到期任务」一次最多查询的记录数。 */
export const NEXT_DUE_LIMIT = 100;

/** 接口拒绝时直接给用户看的中文文案（前端原样显示，e2e 钉住）。 */
export const TITLE_EMPTY_MESSAGE = "请填写标题";
export const TITLE_TOO_LONG_MESSAGE = `标题最多 ${TITLE_MAX_LENGTH} 个字符`;
export const NOTES_TOO_LONG_MESSAGE = `备注最多 ${NOTES_MAX_LENGTH} 个字符`;
export const DUE_INVALID_MESSAGE = "到期日格式不正确";
export const PATCH_EMPTY_MESSAGE = "至少提供一项要修改的字段";
export const ASSIGNEE_NOT_MEMBER_MESSAGE = "指派人必须是当前空间的成员";
export const LINKED_RECORD_NOT_FOUND_MESSAGE = "关联的记录不存在";
export const NEXT_DUE_TOO_MANY_MESSAGE = `一次最多查询 ${NEXT_DUE_LIMIT} 个记录`;
export const RECORD_FILTER_REQUIRED_MESSAGE = "record 必须是公司或联系人的对外 id";
export const NEXT_DUE_BAD_ID_MESSAGE = "查询参数必须是公司或联系人的对外 id";

const NOT_FOUND_MESSAGE = "请求的资源不存在";

/** 调用者（会话派生）：租户与成员判断用；OrgAuthContext 结构上满足它。 */
export interface Actor extends Tenant {
  userId: Pk;
  info: { user: { id: PublicId<"usr"> } };
}

const badRequest = (message: string, code = "VALIDATION_ERROR") =>
  new ApiException(HttpStatus.BAD_REQUEST, code, message);

/** 不在本空间（或不存在）一律 404，不区分这两种情况。 */
function requireFound<T>(record: T | undefined, message = NOT_FOUND_MESSAGE): T {
  if (record === undefined) {
    throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", message);
  }
  return record;
}

/** 去首尾空白；空标题与超长标题拒绝。 */
function normalizeTitle(rawTitle: string): string {
  const title = rawTitle.trim();
  if (title.length === 0) throw badRequest(TITLE_EMPTY_MESSAGE);
  if (title.length > TITLE_MAX_LENGTH) throw badRequest(TITLE_TOO_LONG_MESSAGE);
  return title;
}

/** 备注：不 trim，只限长度。 */
function normalizeNotes(rawNotes: string | undefined): string {
  const notes = rawNotes ?? "";
  if (notes.length > NOTES_MAX_LENGTH) throw badRequest(NOTES_TOO_LONG_MESSAGE);
  return notes;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * 到期日：必须是真实日历日（2026-02-30 拒），时刻可空、HH:mm。
 * 不校验过去日期——过去日期允许保存，进到期视图的「逾期」栏（PRD §8）。
 */
function normalizeDue(due: NonNullable<CreateTaskInput["due"]>): {
  dueDate: string;
  dueTime: string | null;
} {
  const { date, time } = due;
  if (!DATE_PATTERN.test(date)) throw badRequest(DUE_INVALID_MESSAGE);
  const parsed = new Date(`${date}T00:00:00Z`);
  // 回读不一致 = 不是真实日历日（JS 会把 2026-02-30 进位到 3 月）
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw badRequest(DUE_INVALID_MESSAGE);
  }
  if (time === undefined || time === null) return { dueDate: date, dueTime: null };
  if (!TIME_PATTERN.test(time)) throw badRequest(DUE_INVALID_MESSAGE);
  return { dueDate: date, dueTime: `${time}:00` };
}

/** `record` 查询参数 → 记录引用；不是 cmp_ / ctc_ 就 400。 */
function parseRecordFilter(raw: string): RecordFilter {
  if (/^cmp_[0-9A-Za-z]{16}$/.test(raw)) {
    return { type: "company", id: raw as PublicId<"cmp"> };
  }
  if (/^ctc_[0-9A-Za-z]{16}$/.test(raw)) {
    return { type: "contact", id: raw as PublicId<"ctc"> };
  }
  throw badRequest(RECORD_FILTER_REQUIRED_MESSAGE);
}

/** `assignee` 查询参数 → 过滤条件。 */
function parseAssigneeFilter(raw: string): AssigneeFilter {
  if (raw === "assistant") return { kind: "assistant" };
  if (raw === "none") return { kind: "none" };
  if (raw === "removed") return { kind: "removed" };
  return { kind: "member", userId: raw as PublicId<"usr"> };
}

/** 去重（同一条记录只关联一次）；保持首次出现的顺序。 */
function dedupeLinks(refs: TaskLinkRef[]): TaskLinkRef[] {
  const seen = new Set<string>();
  const unique: TaskLinkRef[] = [];
  for (const ref of refs) {
    const key = `${ref.type}:${ref.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(ref);
  }
  return unique;
}

/** 逗号分隔的 id 列表：去空白、去空段、去重。 */
function splitIds(raw: string | undefined): string[] {
  if (raw === undefined) return [];
  const parts = raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return [...new Set(parts)];
}

/**
 * 任务的业务规则：入参规范化、指派人 / 关联记录校验、状态迁移与完成字段、事务边界、
 * 删除事件与最近活动时间。数据访问在 TasksRepository。
 */
@Injectable()
export class TasksService {
  constructor(
    private readonly db: DbService,
    private readonly repository: TasksRepository,
  ) {}

  /**
   * 列表（不分页）：status / assignee 叠加筛选，record 限定在直接关联该记录的任务里。
   * counts 与 facets 只受 record 范围影响（与 final-09 的计数口径一致）。
   */
  async listTasks(
    actor: Actor,
    query: { status?: TaskStatus; assignee?: string; record?: string },
  ): Promise<TaskList> {
    const record = query.record === undefined ? undefined : parseRecordFilter(query.record);
    let scopeTaskIds: Pk[] | undefined;
    if (record !== undefined) {
      // 记录必须在本空间：解析失败与「记录不存在」同为 404
      const found = requireFound(await this.repository.findRecordLink(this.db.db, actor, record));
      scopeTaskIds = await this.repository.tasksLinkedTo(this.db.db, actor, {
        type: record.type,
        recordPk: found.pk,
      });
    }
    return this.repository.listTasks(this.db.db, actor, {
      status: query.status,
      assignee:
        query.assignee === undefined || query.assignee === ""
          ? undefined
          : parseAssigneeFilter(query.assignee),
      scopeTaskIds,
    });
  }

  /** 「下一个到期任务」：公司 = 直接关联 + 关联到其联系人的任务；联系人 = 直接关联。每个 id 都有键。 */
  async nextDue(
    actor: Actor,
    query: { companies?: string; contacts?: string },
  ): Promise<{ items: NextDueMap }> {
    const companies = splitIds(query.companies);
    const contacts = splitIds(query.contacts);
    for (const id of companies) {
      if (!/^cmp_[0-9A-Za-z]{16}$/.test(id)) throw badRequest(NEXT_DUE_BAD_ID_MESSAGE);
    }
    for (const id of contacts) {
      if (!/^ctc_[0-9A-Za-z]{16}$/.test(id)) throw badRequest(NEXT_DUE_BAD_ID_MESSAGE);
    }
    if (companies.length + contacts.length > NEXT_DUE_LIMIT) {
      throw badRequest(NEXT_DUE_TOO_MANY_MESSAGE);
    }
    const targets = await this.repository.resolveNextDueTargets(this.db.db, actor, {
      companies: companies as PublicId<"cmp">[],
      contacts: contacts as PublicId<"ctc">[],
    });
    if (
      targets.companies.length !== companies.length ||
      targets.contacts.length !== contacts.length
    ) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", NOT_FOUND_MESSAGE);
    }
    return { items: await this.repository.nextDue(this.db.db, actor, targets) };
  }

  async getTask(actor: Actor, id: PublicId<"tsk">): Promise<TaskEnvelope> {
    const record = requireFound(await this.repository.findTaskRecord(this.db.db, actor, id));
    return { task: record.task };
  }

  /** 新建任务：只填标题即可；来源缺省手工，自动化来源带批准人（AGI-9 / AGI-19 的接缝）。 */
  create(
    actor: Actor,
    input: CreateTaskInput,
    origin: TaskOrigin = { source: "user" },
  ): Promise<TaskEnvelope> {
    const title = normalizeTitle(input.title);
    const notes = normalizeNotes(input.notes);
    const due = input.due === undefined || input.due === null ? null : normalizeDue(input.due);
    const priority = input.priority ?? "normal";
    const linkRefs = dedupeLinks(input.links ?? []);
    return this.db.db.transaction(async (tx) => {
      const assignee = await this.resolveAssignee(tx, actor, input.assignee);
      const links = await this.resolveLinks(tx, actor, linkRefs);
      const occurredAt = new Date();
      const source: TaskSource = origin.source;
      const createdByUserId = origin.source === "user" ? actor.userId : origin.approvedByUserId;
      const taskPk = await this.repository.insertTask(tx, {
        spaceId: actor.spaceId,
        title,
        status: "not_started",
        dueDate: due?.dueDate ?? null,
        dueTime: due?.dueTime ?? null,
        priority,
        assigneeKind: assignee.kind,
        assigneeUserId: assignee.userId,
        notes,
        source,
        createdByUserId,
        completedByUserId: null,
        completedSource: null,
        completedAt: null,
        updatedByUserId: actor.userId,
        createdAt: occurredAt,
        updatedAt: occurredAt,
      });
      await this.repository.insertLinks(tx, actor, taskPk, links);
      return { task: (await this.repository.taskRecordByPk(tx, actor, taskPk)).task };
    });
  }

  /**
   * 改任务：至少带一项；值没变的字段不算变化。改到已完成写完成人 / 完成时间 / 完成来源，
   * 改到任何非完成态清空这三项（取消完成固定回到「未开始」由调用方传 status）。
   */
  async updateTask(
    actor: Actor,
    id: PublicId<"tsk">,
    input: UpdateTaskInput,
  ): Promise<TaskEnvelope> {
    const hasLinks = input.links !== undefined;
    if (
      input.title === undefined &&
      input.status === undefined &&
      input.due === undefined &&
      input.priority === undefined &&
      input.assignee === undefined &&
      input.notes === undefined &&
      !hasLinks
    ) {
      throw badRequest(PATCH_EMPTY_MESSAGE);
    }
    const title = input.title === undefined ? undefined : normalizeTitle(input.title);
    const notes = input.notes === undefined ? undefined : normalizeNotes(input.notes);
    const due =
      input.due === undefined ? undefined : input.due === null ? null : normalizeDue(input.due);
    const addedLinks = dedupeLinks(input.links?.add ?? []);
    const removedLinks = dedupeLinks(input.links?.remove ?? []);
    return this.db.db.transaction(async (tx) => {
      const current = requireFound(await this.repository.findTaskRecord(tx, actor, id, true));
      const task = current.task;
      const patch: TaskPatch = {};
      if (title !== undefined && title !== task.title) patch.title = title;
      if (input.priority !== undefined && input.priority !== task.priority) {
        patch.priority = input.priority;
      }
      if (notes !== undefined && notes !== task.notes) patch.notes = notes;
      if (due !== undefined) {
        const nextDate = due?.dueDate ?? null;
        const nextTime = due?.dueTime ?? null;
        const unchanged =
          task.due === null
            ? nextDate === null
            : nextDate === task.due.date && nextTime === task.due.time;
        if (!unchanged) {
          patch.dueDate = nextDate;
          patch.dueTime = nextTime;
        }
      }
      if (input.assignee !== undefined) {
        const assignee = await this.resolveAssignee(tx, actor, input.assignee);
        const unchanged =
          task.assignee === null
            ? assignee.kind === null
            : assignee.kind === "assistant"
              ? task.assignee.kind === "assistant"
              : assignee.kind === "member" && task.assignee.kind === "member"
                ? task.assignee.user.id === assignee.publicId
                : false;
        if (!unchanged) {
          patch.assigneeKind = assignee.kind;
          patch.assigneeUserId = assignee.userId;
        }
      }
      if (input.status !== undefined && input.status !== task.status) {
        patch.status = input.status;
        if (input.status === "done") {
          patch.completedByUserId = actor.userId;
          patch.completedSource = "user";
          patch.completedAt = new Date();
        } else {
          patch.completedByUserId = null;
          patch.completedSource = null;
          patch.completedAt = null;
        }
      }
      const added = hasLinks ? await this.resolveLinks(tx, actor, addedLinks) : [];
      // remove 里已不存在的记录直接忽略（被删记录的关联读取时本就不返回）
      const removed = hasLinks ? await this.repository.resolveLinks(tx, actor, removedLinks) : [];
      if (hasLinks) {
        await this.repository.insertLinks(tx, actor, current.pk, added);
        await this.repository.deleteLinks(tx, actor, current.pk, removed);
      }
      if (Object.keys(patch).length > 0) {
        await this.repository.updateTask(tx, actor, current.pk, patch, actor.userId, new Date());
      }
      return { task: (await this.repository.taskRecordByPk(tx, actor, current.pk)).task };
    });
  }

  /** 删除任务：同一事务删关联、删任务、在每条仍存在的关联记录上写一条「删除任务」事件。 */
  remove(
    actor: Actor,
    id: PublicId<"tsk">,
    origin: TaskOrigin = { source: "user" },
  ): Promise<void> {
    return this.db.db.transaction(async (tx) => {
      const current = requireFound(await this.repository.findTaskRecord(tx, actor, id, true));
      const occurredAt = new Date();
      const links = await this.repository.linksOfTask(tx, actor, current.pk);
      await this.repository.deleteTask(tx, actor, current.pk);
      const touchedCompanies = new Set<Pk>();
      for (const link of links) {
        const event = {
          spaceId: actor.spaceId,
          companyId: link.type === "company" ? link.recordPk : link.companyPk,
          contactId: link.type === "contact" ? link.recordPk : null,
          action: "task_deleted" as const,
          changes: [
            { field: "task", from: current.task.id, to: null },
            { field: "title", from: current.task.title, to: null },
          ],
          source: origin.source,
          actorUserId: actor.userId,
          occurredAt,
        };
        await this.repository.insertActivity(tx, event);
        if (event.companyId !== null) touchedCompanies.add(event.companyId);
      }
      for (const companyPk of touchedCompanies) {
        await this.repository.touchCompany(tx, actor, companyPk, occurredAt);
      }
    });
  }

  /** 指派人入参解析：null = 未指派；缺省 = 当前用户；member 必须是本组织正式成员。 */
  private async resolveAssignee(
    db: AppExecutor,
    actor: Actor,
    assignee: AssigneeInput | undefined,
  ): Promise<{
    kind: "member" | "assistant" | null;
    userId: Pk | null;
    publicId: PublicId<"usr"> | null;
  }> {
    if (assignee === undefined) {
      return { kind: "member", userId: actor.userId, publicId: actor.info.user.id };
    }
    if (assignee === null) return { kind: null, userId: null, publicId: null };
    if (assignee.kind === "assistant") return { kind: "assistant", userId: null, publicId: null };
    if (assignee.userId === undefined) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        "ASSIGNEE_NOT_MEMBER",
        ASSIGNEE_NOT_MEMBER_MESSAGE,
      );
    }
    const user = await this.repository.findUserByPublicId(db, assignee.userId);
    const member = user
      ? await this.repository.findActiveMember(db, {
          organizationId: actor.organizationId,
          userId: user.id,
        })
      : undefined;
    if (!user || !member) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        "ASSIGNEE_NOT_MEMBER",
        ASSIGNEE_NOT_MEMBER_MESSAGE,
      );
    }
    return { kind: "member", userId: user.id, publicId: assignee.userId };
  }

  /** 关联记录入参解析：必须在本空间存在，否则 400 LINKED_RECORD_NOT_FOUND（整批拒绝，不部分写）。 */
  private async resolveLinks(
    db: AppExecutor,
    actor: Actor,
    refs: TaskLinkRef[],
  ): Promise<ResolvedLink[]> {
    if (refs.length === 0) return [];
    const resolved = await this.repository.resolveLinks(db, actor, refs);
    if (resolved.length !== refs.length) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        "LINKED_RECORD_NOT_FOUND",
        LINKED_RECORD_NOT_FOUND_MESSAGE,
      );
    }
    return resolved;
  }
}

import { HttpStatus, Injectable } from "@nestjs/common";
import { isEmail } from "class-validator";
import { ApiException } from "../common/api.exception.js";
import { DbService, type AppExecutor } from "../db/db.service.js";
import type { Pk, PublicId } from "../db/public-id.js";
import type { ActivityChange } from "../db/schema/index.js";
import {
  CustomersRepository,
  type CompanyPatch,
  type ContactPatch,
  type Tenant,
} from "./customers.repository.js";
import type {
  ActivityAction,
  CompanyDuplicates,
  CompanyEnvelope,
  CompanyList,
  ContactEnvelope,
  ContactList,
  CreateCompanyInput,
  CreateContactInput,
  UpdateCompanyInput,
  UpdateContactInput,
} from "./customers.types.js";

/** 名称上限（公司与联系人），同组织名 / 空间名。 */
export const NAME_MAX_LENGTH = 64;
export const DOMAIN_MAX_LENGTH = 253;
export const NOTES_MAX_LENGTH = 2000;
export const PHONE_MAX_LENGTH = 32;
export const JOB_TITLE_MAX_LENGTH = 64;

/** AGI-4：接口拒绝时直接给用户看的中文文案（前端原样显示，不再改写；e2e 钉住）。 */
export const COMPANY_NAME_EMPTY_MESSAGE = "公司名称不能为空";
export const COMPANY_NAME_TOO_LONG_MESSAGE = `公司名称最多 ${NAME_MAX_LENGTH} 个字符`;
export const CONTACT_NAME_EMPTY_MESSAGE = "联系人姓名不能为空";
export const CONTACT_NAME_TOO_LONG_MESSAGE = `联系人姓名最多 ${NAME_MAX_LENGTH} 个字符`;
export const DOMAIN_INVALID_MESSAGE = "域名格式不正确，例如 example.com";
export const OWNER_NOT_MEMBER_MESSAGE = "负责人必须是当前空间的成员";
export const NOTES_TOO_LONG_MESSAGE = `备注最多 ${NOTES_MAX_LENGTH} 个字符`;
export const PATCH_EMPTY_MESSAGE = "至少提供一项要修改的字段";
export const CONTACT_EMAIL_INVALID_MESSAGE = "邮箱格式不正确";
export const CONTACT_PHONE_TOO_LONG_MESSAGE = `电话最多 ${PHONE_MAX_LENGTH} 个字符`;
export const CONTACT_JOB_TITLE_TOO_LONG_MESSAGE = `职位最多 ${JOB_TITLE_MAX_LENGTH} 个字符`;
/** Q6=A：公司与联系人是核心对象，删除恒被拒绝；仓库里也没有删除路径。 */
export const CANNOT_DELETE_MESSAGE = "客户是核心对象，不能删除。";

const COMPANY_NAME_RULES = {
  empty: COMPANY_NAME_EMPTY_MESSAGE,
  tooLong: COMPANY_NAME_TOO_LONG_MESSAGE,
};
const CONTACT_NAME_RULES = {
  empty: CONTACT_NAME_EMPTY_MESSAGE,
  tooLong: CONTACT_NAME_TOO_LONG_MESSAGE,
};

const NOT_FOUND_MESSAGE = "请求的资源不存在";

const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

/**
 * 调用者（会话派生）：主键用来写事件、过滤租户；info.user.id 是负责人的缺省值。
 * OrgAuthContext 在结构上满足它，controller 直接把 @CurrentUser() 的结果传进来。
 */
export interface Actor extends Tenant {
  userId: Pk;
  info: { user: { id: PublicId<"usr"> } };
}

/** 一条事件的归属与内容；source / 操作人 / 时间由 CustomersService.recordActivity 统一补。 */
interface ActivityEvent {
  companyId: Pk | null;
  contactId: Pk | null;
  action: ActivityAction;
  changes: ActivityChange[] | null;
}

const badRequest = (message: string, code = "VALIDATION_ERROR") =>
  new ApiException(HttpStatus.BAD_REQUEST, code, message);

/** 不在本空间（或不存在）一律 404，不区分这两种情况：不暴露别家空间有没有这条记录。 */
function requireFound<T>(record: T | undefined): T {
  if (record === undefined) {
    throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", NOT_FOUND_MESSAGE);
  }
  return record;
}

/** 去首尾空白；空名与超长名拒绝（重名允许、不合并）。 */
function normalizeName(rawName: string, rules: typeof COMPANY_NAME_RULES): string {
  const name = rawName.trim();
  if (name.length === 0) {
    throw badRequest(rules.empty);
  }
  if (name.length > NAME_MAX_LENGTH) {
    throw badRequest(rules.tooLong);
  }
  return name;
}

/** 可空的短文本（备注 / 电话 / 职位）：没给就是空串；不 trim，只限长度。 */
function optionalText(rawText: string | undefined, maxLength: number, tooLong: string): string {
  const text = rawText ?? "";
  if (text.length > maxLength) {
    throw badRequest(tooLong);
  }
  return text;
}

/** 联系人邮箱：去首尾空白并转小写；空串合法，非空必须是合法邮箱。 */
function normalizeEmail(rawEmail: string | undefined): string {
  const email = rawEmail?.trim().toLowerCase() ?? "";
  if (email !== "" && !isEmail(email)) {
    throw badRequest(CONTACT_EMAIL_INVALID_MESSAGE);
  }
  return email;
}

/**
 * 域名规范化（与前端 lib/domain.ts 同一算法）：去首尾空白 → 去掉开头的 http:// / https:// → 截掉第一个 / ? # 之后的部分
 * → 转小写 → 必须是主机名格式且不超过 253 字符，否则 400。空串表示「没有域名」，原样返回。库里存的就是这个值。
 */
export function normalizeDomain(rawDomain: string): string {
  let domain = rawDomain.trim();
  if (domain === "") {
    return "";
  }
  domain = domain.replace(/^https?:\/\//i, "");
  const cut = domain.search(/[/?#]/);
  if (cut !== -1) {
    domain = domain.slice(0, cut);
  }
  domain = domain.toLowerCase();
  if (domain.length > DOMAIN_MAX_LENGTH || !HOSTNAME_PATTERN.test(domain)) {
    throw badRequest(DOMAIN_INVALID_MESSAGE);
  }
  return domain;
}

/** 公司 / 联系人的业务规则：入参规范化、负责人与所属公司校验、事务边界、事件与最近活动时间。数据访问在 CustomersRepository。 */
@Injectable()
export class CustomersService {
  constructor(
    private readonly db: DbService,
    private readonly repository: CustomersRepository,
  ) {}

  // ── 公司 ──

  /** 本空间全部公司（不分页）；q 去空白后为空 = 不过滤。 */
  async listCompanies(actor: Actor, rawQuery?: string): Promise<CompanyList> {
    const q = rawQuery?.trim();
    return {
      companies: await this.repository.listCompanies(this.db.db, actor, q ? q : undefined),
    };
  }

  /**
   * 同名 / 同域名提示（只提示不拦）：名称去首尾空白后完全相同（区分大小写）；域名去首尾空白并转小写后与库里的值完全相同。
   * 这里不做完整规范化也不报错——值不规范只是匹配不到；缺省或空白 → 对应空数组。
   */
  findDuplicates(
    actor: Actor,
    query: { name?: string; domain?: string },
  ): Promise<CompanyDuplicates> {
    return this.repository.findDuplicates(this.db.db, actor, {
      name: query.name?.trim() || null,
      domain: query.domain?.trim().toLowerCase() || null,
    });
  }

  async getCompany(actor: Actor, id: PublicId<"cmp">): Promise<CompanyEnvelope> {
    const record = requireFound(await this.repository.findCompanyRecord(this.db.db, actor, id));
    return { company: record.company };
  }

  /**
   * 新建公司：只需名称。负责人缺省是当前用户，给了就必须是本组织的正式成员。
   * 同一事务：写公司行（last_activity_at = 事件时间）+ 一条 created 事件。
   */
  async createCompany(actor: Actor, input: CreateCompanyInput): Promise<CompanyEnvelope> {
    const name = normalizeName(input.name, COMPANY_NAME_RULES);
    const domain = normalizeDomain(input.domain ?? "");
    const notes = optionalText(input.notes, NOTES_MAX_LENGTH, NOTES_TOO_LONG_MESSAGE);
    const ownerUserId = input.ownerUserId ?? actor.info.user.id;
    return this.db.db.transaction(async (tx) => {
      const ownerUserPk = await this.resolveOwner(tx, actor, ownerUserId);
      const occurredAt = new Date();
      const company = await this.repository.insertCompany(tx, {
        spaceId: actor.spaceId,
        name,
        domain,
        ownerUserId: ownerUserPk,
        notes,
        lastActivityAt: occurredAt,
      });
      await this.recordActivity(
        tx,
        actor,
        { companyId: company.id, contactId: null, action: "created", changes: null },
        occurredAt,
      );
      return { company: (await this.repository.companyRecordByPk(tx, actor, company.id)).company };
    });
  }

  /**
   * 改公司：至少带一项；提供的字段与现值相同（按规范化后的值比）不算变化。
   * 一个字段都没变 → 不写事件、不刷新最近活动时间，原样返回。
   */
  async updateCompany(
    actor: Actor,
    id: PublicId<"cmp">,
    input: UpdateCompanyInput,
  ): Promise<CompanyEnvelope> {
    if (
      input.name === undefined &&
      input.domain === undefined &&
      input.ownerUserId === undefined &&
      input.notes === undefined
    ) {
      throw badRequest(PATCH_EMPTY_MESSAGE);
    }
    const name =
      input.name === undefined ? undefined : normalizeName(input.name, COMPANY_NAME_RULES);
    const domain = input.domain === undefined ? undefined : normalizeDomain(input.domain);
    const notes =
      input.notes === undefined
        ? undefined
        : optionalText(input.notes, NOTES_MAX_LENGTH, NOTES_TOO_LONG_MESSAGE);
    return this.db.db.transaction(async (tx) => {
      const current = requireFound(await this.repository.findCompanyRecord(tx, actor, id, true));
      const changes: ActivityChange[] = [];
      const patch: CompanyPatch = {};
      // 负责人先解析：不是成员就在比对任何字段之前拒绝
      const nextOwner =
        input.ownerUserId === undefined
          ? undefined
          : {
              publicId: input.ownerUserId,
              pk: await this.resolveOwner(tx, actor, input.ownerUserId),
            };
      const diff = (field: "name" | "domain" | "notes", from: string, to: string | undefined) => {
        if (to !== undefined && to !== from) {
          changes.push({ field, from, to });
          patch[field] = to;
        }
      };
      // changes 按字段在对象里的先后记：name / domain / owner / notes
      diff("name", current.company.name, name);
      diff("domain", current.company.domain, domain);
      if (nextOwner !== undefined && nextOwner.pk !== current.ownerUserId) {
        changes.push({ field: "owner", from: current.ownerPublicId, to: nextOwner.publicId });
        patch.ownerUserId = nextOwner.pk;
      }
      diff("notes", current.company.notes, notes);
      if (changes.length === 0) {
        return { company: current.company };
      }
      const occurredAt = new Date();
      await this.repository.updateCompany(tx, actor, current.pk, patch, occurredAt);
      await this.recordActivity(
        tx,
        actor,
        { companyId: current.pk, contactId: null, action: "updated", changes },
        occurredAt,
      );
      return { company: (await this.repository.companyRecordByPk(tx, actor, current.pk)).company };
    });
  }

  // ── 联系人 ──

  /** 本空间全部联系人（不分页）；q 匹配姓名 / 邮箱 / 所属公司名；companyId 过滤，公司不在本空间 → 404。 */
  async listContacts(
    actor: Actor,
    filter: { q?: string; companyId?: PublicId<"cmp"> },
  ): Promise<ContactList> {
    const q = filter.q?.trim();
    const companyId =
      filter.companyId === undefined
        ? undefined
        : await this.requireCompanyPk(this.db.db, actor, filter.companyId);
    return {
      contacts: await this.repository.listContacts(this.db.db, actor, {
        q: q ? q : undefined,
        companyId,
      }),
    };
  }

  async getContact(actor: Actor, id: PublicId<"ctc">): Promise<ContactEnvelope> {
    const record = requireFound(await this.repository.findContactRecord(this.db.db, actor, id));
    return { contact: record.contact };
  }

  /**
   * 新建联系人：只需姓名。同一事务：写联系人行 + 一条 created 事件（挂在所属公司上）；
   * 有所属公司时把该公司的最近活动时间推到事件时间。
   */
  async createContact(actor: Actor, input: CreateContactInput): Promise<ContactEnvelope> {
    const name = normalizeName(input.name, CONTACT_NAME_RULES);
    const email = normalizeEmail(input.email);
    const phone = optionalText(input.phone, PHONE_MAX_LENGTH, CONTACT_PHONE_TOO_LONG_MESSAGE);
    const jobTitle = optionalText(
      input.jobTitle,
      JOB_TITLE_MAX_LENGTH,
      CONTACT_JOB_TITLE_TOO_LONG_MESSAGE,
    );
    return this.db.db.transaction(async (tx) => {
      const companyPk =
        input.companyId === undefined
          ? null
          : await this.requireCompanyPk(tx, actor, input.companyId);
      const occurredAt = new Date();
      const contact = await this.repository.insertContact(tx, {
        spaceId: actor.spaceId,
        companyId: companyPk,
        name,
        email,
        phone,
        jobTitle,
      });
      await this.recordActivity(
        tx,
        actor,
        { companyId: companyPk, contactId: contact.id, action: "created", changes: null },
        occurredAt,
      );
      await this.touchCompany(tx, actor, companyPk, occurredAt);
      return { contact: (await this.repository.contactRecordByPk(tx, actor, contact.id)).contact };
    });
  }

  /**
   * 改联系人：至少带一项；无变化不写事件。事件挂在联系人**改后**所属的公司上，
   * 改了所属公司时只刷新新公司的最近活动时间（旧公司的最新事件没有变）。
   */
  async updateContact(
    actor: Actor,
    id: PublicId<"ctc">,
    input: UpdateContactInput,
  ): Promise<ContactEnvelope> {
    if (
      input.name === undefined &&
      input.email === undefined &&
      input.phone === undefined &&
      input.jobTitle === undefined &&
      input.companyId === undefined
    ) {
      throw badRequest(PATCH_EMPTY_MESSAGE);
    }
    const name =
      input.name === undefined ? undefined : normalizeName(input.name, CONTACT_NAME_RULES);
    const email = input.email === undefined ? undefined : normalizeEmail(input.email);
    const phone =
      input.phone === undefined
        ? undefined
        : optionalText(input.phone, PHONE_MAX_LENGTH, CONTACT_PHONE_TOO_LONG_MESSAGE);
    const jobTitle =
      input.jobTitle === undefined
        ? undefined
        : optionalText(input.jobTitle, JOB_TITLE_MAX_LENGTH, CONTACT_JOB_TITLE_TOO_LONG_MESSAGE);
    return this.db.db.transaction(async (tx) => {
      const current = requireFound(await this.repository.findContactRecord(tx, actor, id, true));
      const changes: ActivityChange[] = [];
      const patch: ContactPatch = {};
      const diff = (
        field: "name" | "email" | "phone" | "jobTitle",
        from: string,
        to: string | undefined,
      ) => {
        if (to !== undefined && to !== from) {
          changes.push({ field, from, to });
          patch[field] = to;
        }
      };
      diff("name", current.contact.name, name);
      diff("email", current.contact.email, email);
      diff("phone", current.contact.phone, phone);
      diff("jobTitle", current.contact.jobTitle, jobTitle);
      let companyPk = current.companyPk;
      if (input.companyId !== undefined) {
        const nextCompanyPk =
          input.companyId === null ? null : await this.requireCompanyPk(tx, actor, input.companyId);
        if (nextCompanyPk !== current.companyPk) {
          changes.push({
            field: "company",
            from: current.contact.company?.id ?? null,
            to: input.companyId,
          });
          patch.companyId = nextCompanyPk;
          companyPk = nextCompanyPk;
        }
      }
      if (changes.length === 0) {
        return { contact: current.contact };
      }
      const occurredAt = new Date();
      await this.repository.updateContact(tx, actor, current.pk, patch);
      await this.recordActivity(
        tx,
        actor,
        { companyId: companyPk, contactId: current.pk, action: "updated", changes },
        occurredAt,
      );
      await this.touchCompany(tx, actor, companyPk, occurredAt);
      return { contact: (await this.repository.contactRecordByPk(tx, actor, current.pk)).contact };
    });
  }

  /**
   * Q6=A：公司与联系人不能删除。接口存在只为给出口径一致的拒绝（同 POST /api/spaces 恒 409 的先例）。
   * 不查库：405 与 id 是否存在无关，也不暴露是否存在。
   */
  async refuseDelete(): Promise<never> {
    throw new ApiException(HttpStatus.METHOD_NOT_ALLOWED, "CANNOT_DELETE", CANNOT_DELETE_MESSAGE);
  }

  /** 负责人入参解析：usr_ 对外 id → 主键，且必须是本组织的正式成员（待加入不算）。 */
  private async resolveOwner(
    db: AppExecutor,
    actor: Actor,
    ownerUserId: PublicId<"usr">,
  ): Promise<Pk> {
    const user = await this.repository.findUserByPublicId(db, ownerUserId);
    const member = user
      ? await this.repository.findActiveMember(db, {
          organizationId: actor.organizationId,
          userId: user.id,
        })
      : undefined;
    if (!user || !member) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "OWNER_NOT_MEMBER", OWNER_NOT_MEMBER_MESSAGE);
    }
    return user.id;
  }

  /** companyId 入参解析：公司必须在本空间。 */
  private requireCompanyPk(db: AppExecutor, actor: Actor, companyId: PublicId<"cmp">): Promise<Pk> {
    return this.repository.findCompanyId(db, actor, companyId).then(requireFound);
  }

  /** 写事件：来源恒为用户手工，操作人是当前用户，时间与调用方的业务写入是同一个值。 */
  private recordActivity(
    db: AppExecutor,
    actor: Actor,
    event: ActivityEvent,
    occurredAt: Date,
  ): Promise<void> {
    return this.repository.insertActivity(db, {
      spaceId: actor.spaceId,
      ...event,
      source: "user",
      actorUserId: actor.userId,
      occurredAt,
    });
  }

  /** 事件挂在某家公司上时刷新它的最近活动时间；没有所属公司就什么都不动。 */
  private async touchCompany(
    db: AppExecutor,
    actor: Actor,
    companyId: Pk | null,
    occurredAt: Date,
  ): Promise<void> {
    if (companyId !== null) {
      await this.repository.touchCompany(db, actor, companyId, occurredAt);
    }
  }
}

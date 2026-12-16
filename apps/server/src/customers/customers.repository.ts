import { and, asc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import type { AppExecutor } from "../db/db.service.js";
import { newPublicId, type Pk, type PublicId } from "../db/public-id.js";
import {
  activities,
  companies,
  contacts,
  organizationMembers,
  users,
  type ActivityRow,
  type CompanyRow,
  type ContactRow,
} from "../db/schema/index.js";
import type { Company, CompanyDuplicates, CompanyRef, Contact } from "./customers.types.js";

/**
 * 客户数据的租户范围：业务行按 spaceId 过滤；成员关系（负责人校验、owner.removed）按 organizationId 判断。
 * 两者来自同一个会话（0.0.1 每个组织一个空间），所以 service 直接把调用者传进来。
 */
export interface Tenant {
  spaceId: Pk;
  organizationId: Pk;
}

/** 一行公司及其库内主键：改动只认主键；ownerUserId / ownerPublicId 用来判断「负责人是否变化」并给事件写 from。 */
export interface CompanyRecord {
  pk: Pk;
  company: Company;
  ownerUserId: Pk | null;
  ownerPublicId: PublicId<"usr"> | null;
}

/** 一行联系人及其库内主键；companyPk 是所属公司主键（不属于任何公司时为 null）。 */
export interface ContactRecord {
  pk: Pk;
  contact: Contact;
  companyPk: Pk | null;
}

/** PATCH 时真正要落的字段：只有确实变了的才会进来。 */
export interface CompanyPatch {
  name?: string;
  domain?: string;
  ownerUserId?: Pk;
  notes?: string;
}

export interface ContactPatch {
  name?: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
  companyId?: Pk | null;
}

/** 同名 / 同域名提示的查询：null 表示没问这一项。 */
export interface CompanyDuplicatesQuery {
  /** 已去首尾空白。 */
  name: string | null;
  /** 已去首尾空白并转小写。 */
  domain: string | null;
}

/** like / ilike 的通配与转义字符按字面匹配：先转义 \ % _，再包成两端任意的模式。 */
const contains = (text: string): string => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

/** 公司查询结果（drizzle select 的形状，写明类型避免依赖表选择器类型工具）。 */
interface CompanyViewRow {
  id: Pk;
  publicId: PublicId<"cmp">;
  name: string;
  domain: string;
  notes: string;
  lastActivityAt: Date;
  createdAt: Date;
  /** 负责人的用户主键；没设负责人或用户已被删时为 null。 */
  ownerUserId: Pk | null;
  ownerPublicId: PublicId<"usr"> | null;
  ownerEmail: string | null;
  /** 负责人在当前组织的成员行主键；已被移出时为 null。 */
  ownerMembershipId: Pk | null;
}

/** 联系人查询结果（同上）。 */
interface ContactViewRow {
  id: Pk;
  publicId: PublicId<"ctc">;
  name: string;
  email: string;
  phone: string;
  jobTitle: string;
  createdAt: Date;
  companyId: Pk | null;
  companyPublicId: PublicId<"cmp"> | null;
  companyName: string | null;
  companyDomain: string | null;
}

const companyViewColumns = {
  id: companies.id,
  publicId: companies.publicId,
  name: companies.name,
  domain: companies.domain,
  notes: companies.notes,
  lastActivityAt: companies.lastActivityAt,
  createdAt: companies.createdAt,
  ownerUserId: users.id,
  ownerPublicId: users.publicId,
  ownerEmail: users.email,
  ownerMembershipId: organizationMembers.id,
};

const contactViewColumns = {
  id: contacts.id,
  publicId: contacts.publicId,
  name: contacts.name,
  email: contacts.email,
  phone: contacts.phone,
  jobTitle: contacts.jobTitle,
  createdAt: contacts.createdAt,
  companyId: contacts.companyId,
  companyPublicId: companies.publicId,
  companyName: companies.name,
  companyDomain: companies.domain,
};

const companyRefColumns = {
  id: companies.publicId,
  name: companies.name,
  domain: companies.domain,
};

/**
 * 公司 + 负责人 + 负责人在本组织的成员行。owner.removed 在读的时候判断：
 * 负责人被移出组织后公司保留，这里只连得到当前组织的成员行，连不上就是 removed。
 */
function companyQuery(db: AppExecutor, tenant: Tenant, ...conditions: (SQL | undefined)[]) {
  return db
    .select(companyViewColumns)
    .from(companies)
    .leftJoin(users, eq(companies.ownerUserId, users.id))
    .leftJoin(
      organizationMembers,
      and(
        eq(organizationMembers.userId, companies.ownerUserId),
        eq(organizationMembers.organizationId, tenant.organizationId),
      ),
    )
    .where(and(eq(companies.spaceId, tenant.spaceId), ...conditions));
}

/** 联系人 + 所属公司。公司必须同在一个空间：跨空间的 company_id 在这里就连不上，读不出来。 */
function contactQuery(db: AppExecutor, tenant: Tenant, ...conditions: (SQL | undefined)[]) {
  return db
    .select(contactViewColumns)
    .from(contacts)
    .leftJoin(
      companies,
      and(eq(contacts.companyId, companies.id), eq(companies.spaceId, contacts.spaceId)),
    )
    .where(and(eq(contacts.spaceId, tenant.spaceId), ...conditions));
}

const toCompanyRecord = (row: CompanyViewRow): CompanyRecord => ({
  pk: row.id,
  company: {
    id: row.publicId,
    name: row.name,
    domain: row.domain,
    notes: row.notes,
    owner:
      row.ownerPublicId === null || row.ownerEmail === null
        ? null
        : {
            id: row.ownerPublicId,
            email: row.ownerEmail,
            removed: row.ownerMembershipId === null,
          },
    lastActivityAt: row.lastActivityAt,
    createdAt: row.createdAt,
  },
  ownerUserId: row.ownerUserId,
  ownerPublicId: row.ownerPublicId,
});

const toContactRecord = (row: ContactViewRow): ContactRecord => ({
  pk: row.id,
  contact: {
    id: row.publicId,
    name: row.name,
    email: row.email,
    phone: row.phone,
    jobTitle: row.jobTitle,
    company:
      row.companyPublicId !== null && row.companyName !== null && row.companyDomain !== null
        ? { id: row.companyPublicId, name: row.companyName, domain: row.companyDomain }
        : null,
    createdAt: row.createdAt,
  },
  companyPk: row.companyId,
});

/**
 * 公司 / 联系人 / 活动事件的数据访问。只认主键；对外 id 只在入参解析（public_id → 主键）与随行返回时出现。
 * 每个方法都要求调用方传 Tenant：业务行在 SQL 层就按 space_id 过滤，跨空间访问不可能发生。
 * 没有任何删除公司与联系人的方法——它们不能删除（AGI-4 Q6=A）。
 */
export class CustomersRepository {
  // ── 公司 ──

  /** 本空间全部公司；q 是去完空白的搜索词，按名称不分大小写子串。库内按 name, id 排序（前端再按拼音排）。 */
  listCompanies(db: AppExecutor, tenant: Tenant, q: string | undefined): Promise<Company[]> {
    return companyQuery(
      db,
      tenant,
      q === undefined ? undefined : ilike(companies.name, contains(q)),
    )
      .orderBy(asc(companies.name), asc(companies.id))
      .then((rows) => rows.map((row) => toCompanyRecord(row).company));
  }

  /** 同名 / 同域名提示：名称区分大小写完全相同，域名与库里的小写值完全相同；没问的那一项不查，给空数组。 */
  async findDuplicates(
    db: AppExecutor,
    tenant: Tenant,
    query: CompanyDuplicatesQuery,
  ): Promise<CompanyDuplicates> {
    const refs = async (condition: SQL | undefined): Promise<CompanyRef[]> => {
      if (condition === undefined) {
        return [];
      }
      return db
        .select(companyRefColumns)
        .from(companies)
        .where(and(eq(companies.spaceId, tenant.spaceId), condition))
        .orderBy(asc(companies.name), asc(companies.id));
    };
    const [byName, byDomain] = await Promise.all([
      refs(query.name === null ? undefined : eq(companies.name, query.name)),
      refs(query.domain === null ? undefined : eq(companies.domain, query.domain)),
    ]);
    return { byName, byDomain };
  }

  /** 按对外 id 在本空间内定位公司；不在本空间（或不存在）返回 undefined，调用方按 404 处理。 */
  findCompanyRecord(
    db: AppExecutor,
    tenant: Tenant,
    publicId: PublicId<"cmp">,
    /** PATCH 传 true：锁住这一行，并发改动在这里排成串，比对与写入不会交错。 */
    lock = false,
  ): Promise<CompanyRecord | undefined> {
    const query = companyQuery(db, tenant, eq(companies.publicId, publicId)).limit(1);
    return (lock ? query.for("update", { of: companies }) : query).then(
      (rows) => rows[0] && toCompanyRecord(rows[0]),
    );
  }

  /** 写入后按主键读回，给接口响应；行必须存在，否则说明写入出了问题。 */
  async companyRecordByPk(db: AppExecutor, tenant: Tenant, companyId: Pk): Promise<CompanyRecord> {
    return requireOne(
      await companyQuery(db, tenant, eq(companies.id, companyId))
        .limit(1)
        .then((rows) => rows.map(toCompanyRecord)),
      "companies",
    );
  }

  /** 只取主键：companyId 过滤与联系人挂公司之前，先确认这家公司在本空间。 */
  findCompanyId(
    db: AppExecutor,
    tenant: Tenant,
    publicId: PublicId<"cmp">,
  ): Promise<Pk | undefined> {
    return db
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.spaceId, tenant.spaceId), eq(companies.publicId, publicId)))
      .limit(1)
      .then((rows) => rows[0]?.id);
  }

  async insertCompany(
    db: AppExecutor,
    input: {
      spaceId: Pk;
      name: string;
      domain: string;
      ownerUserId: Pk | null;
      notes: string;
      /** 与 created 事件同一个时间。 */
      lastActivityAt: Date;
    },
  ): Promise<CompanyRow> {
    return requireOne(
      await db
        .insert(companies)
        .values({ publicId: newPublicId("cmp"), ...input })
        .returning(),
      "companies",
    );
  }

  /** 改公司并把最近活动时间推到事件时间；只会被「确有字段变化」的调用用到。 */
  async updateCompany(
    db: AppExecutor,
    tenant: Tenant,
    companyId: Pk,
    patch: CompanyPatch,
    occurredAt: Date,
  ): Promise<void> {
    requireOne(
      await db
        .update(companies)
        // 只往前推：并发写入时先取时间、后拿到行锁的事务不会用旧时间把新时间盖回去
        .set({
          ...patch,
          lastActivityAt: sql`greatest(${companies.lastActivityAt}, ${occurredAt})`,
        })
        .where(and(eq(companies.spaceId, tenant.spaceId), eq(companies.id, companyId)))
        .returning({ id: companies.id }),
      "companies",
    );
  }

  /**
   * 联系人有写入且挂在这家公司时，把它的最近活动时间推到事件时间；与事件在同一事务里。
   * 只往前推（greatest）：联系人的并发修改各锁各的行，先取时间、后拿到公司行锁的事务不会用旧时间盖掉新时间，
   * 这样 last_activity_at 始终等于这家公司最新一条事件的时间。
   */
  async touchCompany(
    db: AppExecutor,
    tenant: Tenant,
    companyId: Pk,
    occurredAt: Date,
  ): Promise<void> {
    requireOne(
      await db
        .update(companies)
        .set({ lastActivityAt: sql`greatest(${companies.lastActivityAt}, ${occurredAt})` })
        .where(and(eq(companies.spaceId, tenant.spaceId), eq(companies.id, companyId)))
        .returning({ id: companies.id }),
      "companies",
    );
  }

  // ── 联系人 ──

  /** 本空间全部联系人；q 按姓名 / 邮箱 / 所属公司名不分大小写子串。库内按 name, id 排序。 */
  listContacts(
    db: AppExecutor,
    tenant: Tenant,
    filter: { q?: string; companyId?: Pk },
  ): Promise<Contact[]> {
    const pattern = filter.q === undefined ? undefined : contains(filter.q);
    return contactQuery(
      db,
      tenant,
      pattern === undefined
        ? undefined
        : or(
            ilike(contacts.name, pattern),
            ilike(contacts.email, pattern),
            ilike(companies.name, pattern),
          ),
      filter.companyId === undefined ? undefined : eq(contacts.companyId, filter.companyId),
    )
      .orderBy(asc(contacts.name), asc(contacts.id))
      .then((rows) => rows.map((row) => toContactRecord(row).contact));
  }

  /** 按对外 id 在本空间内定位联系人；不在本空间（或不存在）返回 undefined。lock 同 findCompanyRecord。 */
  findContactRecord(
    db: AppExecutor,
    tenant: Tenant,
    publicId: PublicId<"ctc">,
    lock = false,
  ): Promise<ContactRecord | undefined> {
    const query = contactQuery(db, tenant, eq(contacts.publicId, publicId)).limit(1);
    return (lock ? query.for("update", { of: contacts }) : query).then(
      (rows) => rows[0] && toContactRecord(rows[0]),
    );
  }

  /** 写入后按主键读回，给接口响应。 */
  async contactRecordByPk(db: AppExecutor, tenant: Tenant, contactId: Pk): Promise<ContactRecord> {
    return requireOne(
      await contactQuery(db, tenant, eq(contacts.id, contactId))
        .limit(1)
        .then((rows) => rows.map(toContactRecord)),
      "contacts",
    );
  }

  async insertContact(
    db: AppExecutor,
    input: {
      spaceId: Pk;
      companyId: Pk | null;
      name: string;
      email: string;
      phone: string;
      jobTitle: string;
    },
  ): Promise<ContactRow> {
    return requireOne(
      await db
        .insert(contacts)
        .values({ publicId: newPublicId("ctc"), ...input })
        .returning(),
      "contacts",
    );
  }

  /** 改联系人；只会被「确有字段变化」的调用用到。 */
  async updateContact(
    db: AppExecutor,
    tenant: Tenant,
    contactId: Pk,
    patch: ContactPatch,
  ): Promise<void> {
    requireOne(
      await db
        .update(contacts)
        .set(patch)
        .where(and(eq(contacts.spaceId, tenant.spaceId), eq(contacts.id, contactId)))
        .returning({ id: contacts.id }),
      "contacts",
    );
  }

  // ── 事件 ──

  /** 写一条事件；调用方保证与业务写入在同一事务里，occurredAt 与 last_activity_at 是同一个值。 */
  async insertActivity(db: AppExecutor, input: Omit<ActivityRow, "id">): Promise<void> {
    await db.insert(activities).values(input);
  }

  // ── 成员（负责人解析） ──

  /** usr_ 对外 id → 用户主键与邮箱。 */
  findUserByPublicId(
    db: AppExecutor,
    publicId: PublicId<"usr">,
  ): Promise<{ id: Pk; email: string } | undefined> {
    return db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.publicId, publicId))
      .limit(1)
      .then((rows) => rows[0]);
  }

  /** 该用户在本组织的正式成员行（待加入记录不算）；不是成员返回 undefined。 */
  findActiveMember(
    db: AppExecutor,
    ids: { organizationId: Pk; userId: Pk },
  ): Promise<{ id: Pk } | undefined> {
    return db
      .select({ id: organizationMembers.id })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, ids.organizationId),
          eq(organizationMembers.userId, ids.userId),
        ),
      )
      .limit(1)
      .then((rows) => rows[0]);
  }
}

function requireOne<T>(rows: T[], table: string): T {
  const row = rows[0];
  if (!row) {
    throw new Error(`写入 ${table} 后没有返回行`);
  }
  return row;
}

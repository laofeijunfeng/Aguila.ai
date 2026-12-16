import { and, asc, count, desc, eq } from "drizzle-orm";
import type { AppExecutor } from "../db/db.service.js";
import { newPublicId, type Pk, type PublicId } from "../db/public-id.js";
import {
  organizationMembers,
  organizationPendingMembers,
  organizations,
  sessions,
  spaces,
  users,
  type OrganizationPendingMemberRow,
  type OrganizationRow,
  type SpaceRow,
} from "../db/schema/index.js";
import type { OrgRole } from "../auth/auth.types.js";
import type { MemberItem, Person } from "./org.types.js";

/** 成员列表行的对外 id：正式成员 mem_ 或待加入记录 pdm_（AGI-3 Q1=A）。 */
export type MemberItemId = PublicId<"mem"> | PublicId<"pdm">;

/** 按前缀区分待加入记录与正式成员；前缀是对外 id 自带的类型信息（docs/adr/0001-public-ids.md）。 */
export const isPendingMemberId = (id: MemberItemId): id is PublicId<"pdm"> => id.startsWith("pdm_");

/** 一行成员及其库内主键：改动与删除只认主键；userPk 用于「不能移除自己」与删会话。 */
export interface MemberRecord {
  pk: Pk;
  /** 正式成员的用户主键；待加入时为 null。 */
  userPk: Pk | null;
  item: MemberItem;
}

const toPendingItem = (row: OrganizationPendingMemberRow): MemberItem => ({
  id: row.publicId,
  status: "pending",
  email: row.email,
  userId: null,
  role: row.role,
  createdAt: row.createdAt,
  joinedAt: null,
});

/** 正式成员行的查询结果（drizzle select 的形状，写明类型避免依赖表选择器类型工具）。 */
interface ActiveRow {
  pk: Pk;
  userPk: Pk;
  id: PublicId<"mem">;
  userId: PublicId<"usr">;
  email: string;
  role: OrgRole;
  createdAt: Date;
}

const activeColumns = {
  pk: organizationMembers.id,
  userPk: users.id,
  id: organizationMembers.publicId,
  userId: users.publicId,
  email: users.email,
  role: organizationMembers.role,
  createdAt: organizationMembers.createdAt,
};
const toActiveRecord = (row: ActiveRow | undefined): MemberRecord | undefined =>
  row && {
    pk: row.pk,
    userPk: row.userPk,
    item: {
      id: row.id,
      status: "active",
      email: row.email,
      userId: row.userId,
      role: row.role,
      createdAt: row.createdAt,
      joinedAt: row.createdAt,
    },
  };

/**
 * 组织 / 空间 / 成员的数据访问。只认主键；对外 id 只在入参解析（public_id → 主键）与随行返回时出现。
 * 所有方法都要求调用方传 organizationId 并作为过滤条件——跨组织访问在 SQL 层就不可能发生。
 */
export class OrgRepository {
  findOrganization(db: AppExecutor, organizationId: Pk): Promise<OrganizationRow | undefined> {
    return db
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1)
      .then((rows) => rows[0]);
  }

  listSpaces(db: AppExecutor, organizationId: Pk): Promise<SpaceRow[]> {
    return db
      .select()
      .from(spaces)
      .where(eq(spaces.organizationId, organizationId))
      .orderBy(asc(spaces.id));
  }

  /** 按对外 id 在当前组织内解析空间；不在本组织（或不存在）返回 undefined，调用方按 404 处理。 */
  findSpaceByPublicId(
    db: AppExecutor,
    organizationId: Pk,
    publicId: PublicId<"spc">,
  ): Promise<SpaceRow | undefined> {
    return db
      .select()
      .from(spaces)
      .where(and(eq(spaces.organizationId, organizationId), eq(spaces.publicId, publicId)))
      .limit(1)
      .then((rows) => rows[0]);
  }

  async updateSpaceName(
    db: AppExecutor,
    ids: { organizationId: Pk; spaceId: Pk },
    name: string,
  ): Promise<SpaceRow> {
    const rows = await db
      .update(spaces)
      .set({ name })
      .where(and(eq(spaces.organizationId, ids.organizationId), eq(spaces.id, ids.spaceId)))
      .returning();
    return requireOne(rows, "spaces");
  }

  async updateOrganizationName(
    db: AppExecutor,
    organizationId: Pk,
    name: string,
  ): Promise<OrganizationRow> {
    const rows = await db
      .update(organizations)
      .set({ name })
      .where(eq(organizations.id, organizationId))
      .returning();
    return requireOne(rows, "organizations");
  }

  async findRole(
    db: AppExecutor,
    ids: { organizationId: Pk; userId: Pk },
  ): Promise<OrgRole | undefined> {
    const rows = await db
      .select({ role: organizationMembers.role })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, ids.organizationId),
          eq(organizationMembers.userId, ids.userId),
        ),
      )
      .limit(1);
    return rows[0]?.role;
  }

  /** 成员列表：待加入在前（按添加时间倒序），已加入按加入时间倒序；邮箱来自 users（没有显示名列）。 */
  async listMemberItems(db: AppExecutor, organizationId: Pk): Promise<MemberItem[]> {
    const [pending, active] = await Promise.all([
      db
        .select()
        .from(organizationPendingMembers)
        .where(eq(organizationPendingMembers.organizationId, organizationId))
        .orderBy(desc(organizationPendingMembers.createdAt), desc(organizationPendingMembers.id)),
      db
        .select(activeColumns)
        .from(organizationMembers)
        .innerJoin(users, eq(organizationMembers.userId, users.id))
        .where(eq(organizationMembers.organizationId, organizationId))
        .orderBy(desc(organizationMembers.createdAt), desc(organizationMembers.id)),
    ]);
    return [
      ...pending.map(toPendingItem),
      ...active.flatMap((row) => {
        const record = toActiveRecord(row);
        return record ? [record.item] : [];
      }),
    ];
  }

  /** AGI-4 Q3=A：成员目录——本组织全部正式成员，只给对外 id 与邮箱，按邮箱升序；不含待加入记录。 */
  listPeople(db: AppExecutor, organizationId: Pk): Promise<Person[]> {
    return db
      .select({ id: users.publicId, email: users.email })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(eq(organizationMembers.organizationId, organizationId))
      .orderBy(asc(users.email));
  }

  /** 按对外 id 取一行（待加入或正式成员）及其库内主键；不在本组织返回 undefined。 */
  findMemberRecord(
    db: AppExecutor,
    organizationId: Pk,
    id: MemberItemId,
  ): Promise<MemberRecord | undefined> {
    if (isPendingMemberId(id)) {
      return db
        .select()
        .from(organizationPendingMembers)
        .where(
          and(
            eq(organizationPendingMembers.organizationId, organizationId),
            eq(organizationPendingMembers.publicId, id),
          ),
        )
        .limit(1)
        .then((rows) => rows[0] && { pk: rows[0].id, userPk: null, item: toPendingItem(rows[0]) });
    }
    return db
      .select(activeColumns)
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          eq(organizationMembers.publicId, id),
        ),
      )
      .limit(1)
      .then((rows) => toActiveRecord(rows[0]));
  }

  /** 本组织里已经是正式成员的那个邮箱（「已是成员」只按本组织判断）。 */
  findMemberByEmail(
    db: AppExecutor,
    ids: { organizationId: Pk; email: string },
  ): Promise<{ userId: Pk } | undefined> {
    return db
      .select({ userId: users.id })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(
        and(eq(organizationMembers.organizationId, ids.organizationId), eq(users.email, ids.email)),
      )
      .limit(1)
      .then((rows) => rows[0]);
  }

  findPendingByEmail(
    db: AppExecutor,
    ids: { organizationId: Pk; email: string },
  ): Promise<OrganizationPendingMemberRow | undefined> {
    return db
      .select()
      .from(organizationPendingMembers)
      .where(
        and(
          eq(organizationPendingMembers.organizationId, ids.organizationId),
          eq(organizationPendingMembers.email, ids.email),
        ),
      )
      .limit(1)
      .then((rows) => rows[0]);
  }

  async insertPendingMember(
    db: AppExecutor,
    input: { organizationId: Pk; email: string; role: OrgRole },
  ): Promise<MemberRecord> {
    const row = requireOne(
      await db
        .insert(organizationPendingMembers)
        .values({ publicId: newPublicId("pdm"), ...input })
        .returning(),
      "organization_pending_members",
    );
    return { pk: row.id, userPk: null, item: toPendingItem(row) };
  }

  async updatePendingRole(
    db: AppExecutor,
    ids: { organizationId: Pk; id: Pk },
    role: OrgRole,
  ): Promise<void> {
    await db
      .update(organizationPendingMembers)
      .set({ role })
      .where(
        and(
          eq(organizationPendingMembers.organizationId, ids.organizationId),
          eq(organizationPendingMembers.id, ids.id),
        ),
      );
  }

  async updateMemberRole(
    db: AppExecutor,
    ids: { organizationId: Pk; id: Pk },
    role: OrgRole,
  ): Promise<void> {
    await db
      .update(organizationMembers)
      .set({ role })
      .where(
        and(
          eq(organizationMembers.organizationId, ids.organizationId),
          eq(organizationMembers.id, ids.id),
        ),
      );
  }

  async deletePending(db: AppExecutor, ids: { organizationId: Pk; id: Pk }): Promise<void> {
    await db
      .delete(organizationPendingMembers)
      .where(
        and(
          eq(organizationPendingMembers.organizationId, ids.organizationId),
          eq(organizationPendingMembers.id, ids.id),
        ),
      );
  }

  async deleteMember(db: AppExecutor, ids: { organizationId: Pk; id: Pk }): Promise<void> {
    await db
      .delete(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, ids.organizationId),
          eq(organizationMembers.id, ids.id),
        ),
      );
  }

  /** AGI-3 Q5=A：被移除的人在本组织的会话全部作废；别的组织的会话不动。 */
  async deleteSessionsOfMember(
    db: AppExecutor,
    ids: { userId: Pk; organizationId: Pk },
  ): Promise<void> {
    await db
      .delete(sessions)
      .where(and(eq(sessions.userId, ids.userId), eq(sessions.organizationId, ids.organizationId)));
  }

  async countAdmins(db: AppExecutor, organizationId: Pk): Promise<number> {
    const rows = await db
      .select({ value: count() })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          eq(organizationMembers.role, "admin"),
        ),
      );
    return Number(rows[0]?.value ?? 0);
  }

  async countSpaces(db: AppExecutor, organizationId: Pk): Promise<number> {
    const rows = await db
      .select({ value: count() })
      .from(spaces)
      .where(eq(spaces.organizationId, organizationId));
    return Number(rows[0]?.value ?? 0);
  }
}

function requireOne<T>(rows: T[], table: string): T {
  const row = rows[0];
  if (!row) {
    throw new Error(`写入 ${table} 后没有返回行`);
  }
  return row;
}

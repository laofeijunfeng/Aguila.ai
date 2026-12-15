import { and, asc, count, eq } from "drizzle-orm";
import type { AppExecutor } from "../db/db.service.js";
import type { Pk, PublicId } from "../db/public-id.js";
import {
  organizationMembers,
  organizations,
  spaces,
  users,
  type OrganizationRow,
  type SpaceRow,
} from "../db/schema/index.js";
import type { OrgRole } from "./org.types.js";

export interface MemberRow {
  id: PublicId<"mem">;
  userId: PublicId<"usr">;
  email: string;
  role: OrgRole;
  createdAt: Date;
}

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

  /** 成员列表按加入时间升序；邮箱来自 users（没有显示名列）。 */
  listMembers(db: AppExecutor, organizationId: Pk): Promise<MemberRow[]> {
    return db
      .select({
        id: organizationMembers.publicId,
        userId: users.publicId,
        email: users.email,
        role: organizationMembers.role,
        createdAt: organizationMembers.createdAt,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(eq(organizationMembers.organizationId, organizationId))
      .orderBy(asc(organizationMembers.createdAt), asc(organizationMembers.id));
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

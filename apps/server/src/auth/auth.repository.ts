import { and, asc, count, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { AppExecutor } from "../db/db.service.js";
import { newPublicId, type Pk, type PublicId } from "../db/public-id.js";
import {
  authSendEvents,
  emailVerificationCodes,
  organizationMembers,
  organizationPendingMembers,
  organizations,
  sessions,
  spaces,
  users,
  type EmailVerificationCodeRow,
  type OrganizationRow,
  type SessionRow,
  type SpaceRow,
  type UserRow,
} from "../db/schema/index.js";
import type { OrgRole } from "./auth.types.js";

export interface Membership {
  organization: OrganizationRow;
  space: SpaceRow;
  role: OrgRole;
}

export interface SendStats {
  count: number;
  /** 窗口内最早一次发送；count 为 0 时为 null。 */
  oldest: Date | null;
}

/**
 * 账号 / 组织 / 空间 / 验证码 / 会话的数据访问。只认主键与邮箱；对外 id 只在写入时生成、随行返回。
 * 调用方（service）负责事务边界与业务规则，这里不放判断。
 */
export class AuthRepository {
  async lockEmail(db: AppExecutor, email: string): Promise<void> {
    // 同一邮箱的发码 / 验证串行化：冷却判断、发信、写行在锁内完成，并发请求不会各发一封
    await db.execute(sql`select pg_advisory_xact_lock(hashtext(${email}))`);
  }

  findUserByEmail(db: AppExecutor, email: string): Promise<UserRow | undefined> {
    return db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1)
      .then((rows) => rows[0]);
  }

  async insertUser(db: AppExecutor, email: string): Promise<UserRow> {
    const rows = await db
      .insert(users)
      .values({ publicId: newPublicId("usr"), email })
      .returning();
    return requireOne(rows, "users");
  }

  /** 某用户的全部成员关系（含默认空间），按加入时间升序；登录落点、切换器分组、「我加入的组织」都用它。 */
  listMemberships(db: AppExecutor, userId: Pk): Promise<Membership[]> {
    return db
      .select({
        organization: organizations,
        space: spaces,
        role: organizationMembers.role,
      })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
      .innerJoin(
        spaces,
        and(eq(spaces.organizationId, organizations.id), eq(spaces.isDefault, true)),
      )
      .where(eq(organizationMembers.userId, userId))
      .orderBy(asc(organizationMembers.createdAt), asc(organizationMembers.id));
  }

  /**
   * AGI-3 Q1=A：把该邮箱的待加入记录按添加时间先后转成正式成员，返回转入的组织主键。
   * 调用方负责事务；同一组织已是成员时跳过（organization_members 的唯一索引兜底），记录照样删掉。
   */
  async acceptPendingMembers(db: AppExecutor, ids: { userId: Pk; email: string }): Promise<Pk[]> {
    const pending = await db
      .select()
      .from(organizationPendingMembers)
      .where(eq(organizationPendingMembers.email, ids.email))
      .orderBy(asc(organizationPendingMembers.createdAt), asc(organizationPendingMembers.id))
      .for("update");
    if (pending.length === 0) {
      return [];
    }
    await db
      .insert(organizationMembers)
      .values(
        pending.map((row) => ({
          publicId: newPublicId("mem"),
          organizationId: row.organizationId,
          userId: ids.userId,
          role: row.role,
        })),
      )
      .onConflictDoNothing({
        target: [organizationMembers.organizationId, organizationMembers.userId],
      });
    await db.delete(organizationPendingMembers).where(
      inArray(
        organizationPendingMembers.id,
        pending.map((row) => row.id),
      ),
    );
    return pending.map((row) => row.organizationId);
  }

  findOrganization(db: AppExecutor, organizationId: Pk): Promise<OrganizationRow | undefined> {
    return db
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1)
      .then((rows) => rows[0]);
  }

  /** 按对外 id 找空间，不限组织（切换空间先找到再校验成员关系）。 */
  findSpaceByPublicId(db: AppExecutor, publicId: PublicId<"spc">): Promise<SpaceRow | undefined> {
    return db
      .select()
      .from(spaces)
      .where(eq(spaces.publicId, publicId))
      .limit(1)
      .then((rows) => rows[0]);
  }

  /** 上次使用的空间及其组织（AGI-3 Q3=A：判断「你已不在「X」」时取组织名）。 */
  findSpaceWithOrganization(
    db: AppExecutor,
    spaceId: Pk,
  ): Promise<{ space: SpaceRow; organization: OrganizationRow } | undefined> {
    return db
      .select({ space: spaces, organization: organizations })
      .from(spaces)
      .innerJoin(organizations, eq(spaces.organizationId, organizations.id))
      .where(eq(spaces.id, spaceId))
      .limit(1)
      .then((rows) => rows[0]);
  }

  /** 某人在某组织的角色；不是成员返回 undefined。 */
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

  /** AGI-3 Q3=A：记下上次使用的空间；传 null 表示清掉。 */
  async updateLastSpace(db: AppExecutor, userId: Pk, spaceId: Pk | null): Promise<void> {
    await db.update(users).set({ lastSpaceId: spaceId }).where(eq(users.id, userId));
  }

  /** Q15=A：首次登录自动建「个人组织 + 默认空间」，本人为组织管理员。调用方负责事务。 */
  async createPersonalOrganization(
    db: AppExecutor,
    userId: Pk,
    organizationName: string,
  ): Promise<Membership> {
    const organization = await requireOne(
      await db
        .insert(organizations)
        .values({ publicId: newPublicId("org"), name: organizationName })
        .returning(),
      "organizations",
    );
    const space = await requireOne(
      await db
        .insert(spaces)
        .values({
          publicId: newPublicId("spc"),
          organizationId: organization.id,
          name: "默认空间",
          isDefault: true,
        })
        .returning(),
      "spaces",
    );

    await db.insert(organizationMembers).values({
      publicId: newPublicId("mem"),
      organizationId: organization.id,
      userId,
      role: "admin",
    });
    return { organization, space, role: "admin" };
  }

  /** AGI-2 Q1=A：把当前用户的「改名提示」记为已看过；幂等。 */
  async markRenameHintSeen(db: AppExecutor, userId: Pk): Promise<void> {
    await db.update(users).set({ renameHintSeen: true }).where(eq(users.id, userId));
  }

  /** AGI-3 Q2=A：organizationId / spaceId 可以为 null（登录了但一个组织都不剩）。 */
  async insertSession(
    db: AppExecutor,
    input: {
      tokenHash: string;
      userId: Pk;
      organizationId: Pk | null;
      spaceId: Pk | null;
      expiresAt: Date;
    },
  ): Promise<SessionRow> {
    const rows = await db.insert(sessions).values(input).returning();
    return requireOne(rows, "sessions");
  }

  /** 组织 / 空间用 left join：无组织会话的两列为 null。 */
  findSessionByTokenHash(db: AppExecutor, tokenHash: string, now: Date) {
    return db
      .select({ session: sessions, user: users, organization: organizations, space: spaces })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .leftJoin(organizations, eq(sessions.organizationId, organizations.id))
      .leftJoin(spaces, eq(sessions.spaceId, spaces.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1)
      .then((rows) => rows[0]);
  }

  /** AGI-3：把一张会话挪到另一个空间（切换空间、创建组织后绑定）。调用方负责事务与成员校验。 */
  async updateSessionTarget(
    db: AppExecutor,
    sessionId: Pk,
    ids: { organizationId: Pk; spaceId: Pk },
  ): Promise<void> {
    await db.update(sessions).set(ids).where(eq(sessions.id, sessionId));
  }

  async deleteSessionByTokenHash(db: AppExecutor, tokenHash: string): Promise<void> {
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }

  deleteExpiredSessions(db: AppExecutor, now: Date): Promise<void> {
    return db
      .delete(sessions)
      .where(lt(sessions.expiresAt, now))
      .then(() => undefined);
  }

  getVerificationCode(
    db: AppExecutor,
    email: string,
  ): Promise<EmailVerificationCodeRow | undefined> {
    return db
      .select()
      .from(emailVerificationCodes)
      .where(eq(emailVerificationCodes.email, email))
      .for("update")
      .then((rows) => rows[0]);
  }

  /** 新码覆盖旧码：旧码立即失效，错误次数清零，冷却从此刻重新计。 */
  async upsertVerificationCode(
    db: AppExecutor,
    input: { email: string; codeHash: string; expiresAt: Date },
  ): Promise<void> {
    await db
      .insert(emailVerificationCodes)
      .values(input)
      .onConflictDoUpdate({
        target: emailVerificationCodes.email,
        set: {
          codeHash: input.codeHash,
          attempts: 0,
          expiresAt: input.expiresAt,
          createdAt: sql`now()`,
        },
      });
  }

  async deleteVerificationCode(db: AppExecutor, email: string): Promise<void> {
    await db.delete(emailVerificationCodes).where(eq(emailVerificationCodes.email, email));
  }

  /** 返回累加后的错误次数。 */
  async incrementAttempts(db: AppExecutor, email: string): Promise<number> {
    const rows = await db
      .update(emailVerificationCodes)
      .set({ attempts: sql`${emailVerificationCodes.attempts} + 1` })
      .where(eq(emailVerificationCodes.email, email))
      .returning({ attempts: emailVerificationCodes.attempts });
    return requireOne(rows, "email_verification_codes").attempts;
  }

  deleteExpiredCodes(db: AppExecutor, before: Date): Promise<void> {
    return db
      .delete(emailVerificationCodes)
      .where(lt(emailVerificationCodes.expiresAt, before))
      .then(() => undefined);
  }

  async sendStatsByEmail(db: AppExecutor, email: string, since: Date): Promise<SendStats> {
    const rows = await db
      .select({
        count: count(),
        oldest: sql<Date | null>`min(${authSendEvents.createdAt})`.mapWith((value) =>
          decodeDate(value),
        ),
      })
      .from(authSendEvents)
      .where(and(eq(authSendEvents.email, email), gt(authSendEvents.createdAt, since)));
    return toSendStats(rows[0]);
  }

  async sendStatsByIp(db: AppExecutor, ip: string, since: Date): Promise<SendStats> {
    const rows = await db
      .select({
        count: count(),
        oldest: sql<Date | null>`min(${authSendEvents.createdAt})`.mapWith((value) =>
          decodeDate(value),
        ),
      })
      .from(authSendEvents)
      .where(and(eq(authSendEvents.ip, ip), gt(authSendEvents.createdAt, since)));
    return toSendStats(rows[0]);
  }

  async insertSendEvent(db: AppExecutor, input: { email: string; ip: string }): Promise<void> {
    await db.insert(authSendEvents).values(input);
  }

  deleteSendEventsBefore(db: AppExecutor, before: Date): Promise<void> {
    return db
      .delete(authSendEvents)
      .where(lt(authSendEvents.createdAt, before))
      .then(() => undefined);
  }
}

function requireOne<T>(rows: T[], table: string): T {
  const row = rows[0];
  if (!row) {
    throw new Error(`写入 ${table} 后没有返回行`);
  }
  return row;
}

function toSendStats(row: { count: number; oldest: Date | null } | undefined): SendStats {
  return { count: Number(row?.count ?? 0), oldest: row?.oldest ?? null };
}

/** pg 聚合函数返回的时间可能是字符串也可能是 Date（取决于类型解析器），统一成 Date。 */
function decodeDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return value;
  }
  return typeof value === "string" || typeof value === "number" ? new Date(value) : null;
}

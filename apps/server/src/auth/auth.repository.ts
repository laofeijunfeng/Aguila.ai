import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import type { AppExecutor } from "../db/db.service.js";
import { newPublicId, type Pk } from "../db/public-id.js";
import {
  authSendEvents,
  emailVerificationCodes,
  organizationMembers,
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

export interface Membership {
  organization: OrganizationRow;
  space: SpaceRow;
  role: "admin" | "member";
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

  findMembership(db: AppExecutor, userId: Pk): Promise<Membership | undefined> {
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
      .limit(1)
      .then((rows) => rows[0]);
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

  async insertSession(
    db: AppExecutor,
    input: { tokenHash: string; userId: Pk; organizationId: Pk; spaceId: Pk; expiresAt: Date },
  ): Promise<SessionRow> {
    const rows = await db.insert(sessions).values(input).returning();
    return requireOne(rows, "sessions");
  }

  findSessionByTokenHash(db: AppExecutor, tokenHash: string, now: Date) {
    return db
      .select({ session: sessions, user: users, organization: organizations, space: spaces })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .innerJoin(organizations, eq(sessions.organizationId, organizations.id))
      .innerJoin(spaces, eq(sessions.spaceId, spaces.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1)
      .then((rows) => rows[0]);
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

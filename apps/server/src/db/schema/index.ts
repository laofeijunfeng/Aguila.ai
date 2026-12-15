import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { Pk, PublicId } from "../public-id.js";

// Drizzle schema。0001_auth：账号 / 组织 / 空间 / 验证码 / 会话（AGI-1，Q1–Q8 全 A）；0002_rename_hint：一次性提示已看过（AGI-2，Q1=A）。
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
    organizationId: bigint("organization_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    spaceId: bigint("space_id", { mode: "number" })
      .$type<Pk>()
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("sessions_expires_at_idx").on(table.expiresAt)],
);

export type UserRow = typeof users.$inferSelect;
export type OrganizationRow = typeof organizations.$inferSelect;
export type OrganizationMemberRow = typeof organizationMembers.$inferSelect;
export type SpaceRow = typeof spaces.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type EmailVerificationCodeRow = typeof emailVerificationCodes.$inferSelect;

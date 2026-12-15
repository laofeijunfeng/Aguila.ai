-- 0003_members：成员管理（AGI-3，Q1=A Q2=A Q3=A）。由 drizzle-kit generate --name=members 从 src/db/schema 生成；请勿手改语句。
-- 变更：① 新表 organization_pending_members（待加入记录：组织 + 邮箱 + 角色，unique(organization_id, email)，按 email 建索引供登录时转换）；
--      ② sessions.organization_id / space_id 去掉 NOT NULL（登录了但一个组织都不剩的会话）；
--      ③ users 新增 last_space_id（上次使用的空间，可空，空间删除时置空）。
-- 迁移为纯 SQL、forward-only；Drizzle migrator 按顺序执行并记录到 drizzle.__drizzle_migrations。
-- 回滚（仅开发库，按依赖逆序；回滚前先删掉无组织会话）：
--   DELETE FROM "sessions" WHERE "organization_id" IS NULL OR "space_id" IS NULL;
--   ALTER TABLE "sessions" ALTER COLUMN "organization_id" SET NOT NULL;
--   ALTER TABLE "sessions" ALTER COLUMN "space_id" SET NOT NULL;
--   ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_last_space_id_spaces_id_fk";
--   ALTER TABLE "users" DROP COLUMN IF EXISTS "last_space_id";
--   DROP TABLE IF EXISTS "organization_pending_members" CASCADE;
--   DELETE FROM drizzle.__drizzle_migrations WHERE hash = (此文件执行时记录的 hash);
-- 回滚后登录不再有待加入 / 无组织会话 / 上次空间，需同时回退代码；待加入记录会丢失（尚未有人加入，无业务数据）。

CREATE TABLE "organization_pending_members" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "organization_pending_members_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" text NOT NULL,
	"organization_id" bigint NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_pending_members_public_id_unique" UNIQUE("public_id")
);
--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "organization_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "space_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_space_id" bigint;--> statement-breakpoint
ALTER TABLE "organization_pending_members" ADD CONSTRAINT "organization_pending_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "organization_pending_members_organization_email_key" ON "organization_pending_members" USING btree ("organization_id","email");--> statement-breakpoint
CREATE INDEX "organization_pending_members_email_idx" ON "organization_pending_members" USING btree ("email");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_last_space_id_spaces_id_fk" FOREIGN KEY ("last_space_id") REFERENCES "public"."spaces"("id") ON DELETE set null ON UPDATE no action;

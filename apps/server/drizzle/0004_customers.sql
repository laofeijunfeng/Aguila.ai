-- 0004_customers：客户档案——公司 / 联系人 / 活动事件（AGI-4，Q1–Q6 全 A）。由 drizzle-kit generate --name=customers 从 src/db/schema 生成；请勿手改语句。
-- 变更：① 新表 companies（公司：租户 space_id、名称、规范化域名、负责人 owner_user_id、备注、冗余的「最近活动时间」last_activity_at；索引 (space_id, name)、(space_id, last_activity_at)）；
--      ② 新表 contacts（联系人：可挂公司 company_id，也可不属于任何公司；索引 (space_id, name)、(company_id)）；
--      ③ 新表 activities（每次写入的事件流水：动作、字段变化 changes、来源、操作人、时间 occurred_at；条目没有对外 id；索引 (company_id, occurred_at desc)、(contact_id, occurred_at desc)）。
-- 迁移为纯 SQL、forward-only；Drizzle migrator 按顺序执行并记录到 drizzle.__drizzle_migrations。
-- 回滚（仅开发库，按依赖逆序）：
--   DROP TABLE IF EXISTS "activities" CASCADE;
--   DROP TABLE IF EXISTS "contacts" CASCADE;
--   DROP TABLE IF EXISTS "companies" CASCADE;
--   DELETE FROM drizzle.__drizzle_migrations WHERE hash = (此文件执行时记录的 hash);
-- 回滚后公司 / 联系人 / 活动数据全部丢失，需同时回退代码；存量表没有任何改动。
-- 公司与联系人不可删除是接口层的规则（DELETE 恒 405），库里没有相应约束；DROP TABLE 只用于开发库回滚。

CREATE TABLE "activities" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "activities_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"space_id" bigint NOT NULL,
	"company_id" bigint,
	"contact_id" bigint,
	"action" text NOT NULL,
	"changes" jsonb,
	"source" text DEFAULT 'user' NOT NULL,
	"actor_user_id" bigint,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "companies_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" text NOT NULL,
	"space_id" bigint NOT NULL,
	"name" text NOT NULL,
	"domain" text DEFAULT '' NOT NULL,
	"owner_user_id" bigint,
	"notes" text DEFAULT '' NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_public_id_unique" UNIQUE("public_id")
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "contacts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" text NOT NULL,
	"space_id" bigint NOT NULL,
	"company_id" bigint,
	"name" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"job_title" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contacts_public_id_unique" UNIQUE("public_id")
);
--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_company_id_occurred_at_idx" ON "activities" USING btree ("company_id","occurred_at" desc);--> statement-breakpoint
CREATE INDEX "activities_contact_id_occurred_at_idx" ON "activities" USING btree ("contact_id","occurred_at" desc);--> statement-breakpoint
CREATE INDEX "companies_space_name_idx" ON "companies" USING btree ("space_id","name");--> statement-breakpoint
CREATE INDEX "companies_space_last_activity_at_idx" ON "companies" USING btree ("space_id","last_activity_at");--> statement-breakpoint
CREATE INDEX "contacts_space_name_idx" ON "contacts" USING btree ("space_id","name");--> statement-breakpoint
CREATE INDEX "contacts_company_id_idx" ON "contacts" USING btree ("company_id");

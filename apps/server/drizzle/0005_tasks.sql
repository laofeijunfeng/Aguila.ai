-- 0005_tasks：任务对象与任务-记录关联（AGI-5，Q1–Q7 全 A）。由 drizzle-kit generate --name=tasks 从 src/db/schema 生成；请勿手改语句。
-- 变更：① 新表 tasks（任务：租户 space_id、对外 id tsk_、标题、状态 not_started / in_progress / done、到期日 date + 可选时刻 time 两列、优先级 high / normal / low、指派类型 + 成员列、备注、来源、创建 / 完成 / 最后修改人及时间；索引 (space_id, status, due_date, due_time)）；
--      ② 新表 task_record_links（任务 ↔ 记录多态关联：record_type + record_id，不建外键；唯一 (task_id, record_type, record_id)；索引 (space_id, record_type, record_id)；条目无对外 id）；
--      ③ 存量表 activities 不改列（action 是 text）：只扩 TS 枚举加 task_deleted，不涉及 DDL。
-- 迁移为纯 SQL、forward-only；Drizzle migrator 按顺序执行并记录到 drizzle.__drizzle_migrations。
-- 回滚（仅开发库，按依赖逆序）：
--   DROP TABLE IF EXISTS "task_record_links" CASCADE;
--   DROP TABLE IF EXISTS "tasks" CASCADE;
--   DELETE FROM drizzle.__drizzle_migrations WHERE hash = (此文件执行时记录的 hash);
-- 回滚后任务与关联数据全部丢失，需同时回退代码；存量表没有任何改动。

CREATE TABLE "task_record_links" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "task_record_links_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"space_id" bigint NOT NULL,
	"task_id" bigint NOT NULL,
	"record_type" text NOT NULL,
	"record_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tasks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" text NOT NULL,
	"space_id" bigint NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'not_started' NOT NULL,
	"due_date" date,
	"due_time" time,
	"priority" text DEFAULT 'normal' NOT NULL,
	"assignee_kind" text,
	"assignee_user_id" bigint,
	"notes" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'user' NOT NULL,
	"created_by_user_id" bigint,
	"completed_by_user_id" bigint,
	"completed_source" text,
	"completed_at" timestamp with time zone,
	"updated_by_user_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_public_id_unique" UNIQUE("public_id")
);
--> statement-breakpoint
ALTER TABLE "task_record_links" ADD CONSTRAINT "task_record_links_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_record_links" ADD CONSTRAINT "task_record_links_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_user_id_users_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_completed_by_user_id_users_id_fk" FOREIGN KEY ("completed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "task_record_links_task_record_key" ON "task_record_links" USING btree ("task_id","record_type","record_id");--> statement-breakpoint
CREATE INDEX "task_record_links_space_record_idx" ON "task_record_links" USING btree ("space_id","record_type","record_id");--> statement-breakpoint
CREATE INDEX "tasks_space_status_due_idx" ON "tasks" USING btree ("space_id","status","due_date","due_time");
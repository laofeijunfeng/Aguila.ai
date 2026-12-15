-- 0002_rename_hint：一次性提示「组织名和空间名都可以修改」已看过（AGI-2，Q1=A）。由 drizzle-kit generate --name=rename_hint 从 src/db/schema 生成；请勿手改语句。
-- 变更：users 新增一列 rename_hint_seen（boolean，默认 false）。organizations / spaces / organization_members 结构不变（name 列已有，改名是 UPDATE）。
-- 迁移为纯 SQL、forward-only；Drizzle migrator 按顺序执行并记录到 drizzle.__drizzle_migrations。
-- 回滚（仅开发库）：
--   ALTER TABLE "users" DROP COLUMN IF EXISTS "rename_hint_seen";
--   DELETE FROM drizzle.__drizzle_migrations WHERE hash = (此文件执行时记录的 hash);
-- 回滚后 /api/auth/me 不再返回 tips.renameHintSeen，前端解析失败会回到登录页，需同时回退代码。

ALTER TABLE "users" ADD COLUMN "rename_hint_seen" boolean DEFAULT false NOT NULL;

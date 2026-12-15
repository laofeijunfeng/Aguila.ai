-- 0000_baseline：空基线迁移（AGI-23 Q2=A）。
-- 本期不建任何业务表；组织 / 空间 / 成员表随 R20–R22 按已拍板口径新增迁移。
-- 迁移为纯 SQL、forward-only；Drizzle migrator 按顺序执行并记录到 drizzle.__drizzle_migrations。
-- 回滚（仅开发库）：DROP SCHEMA drizzle CASCADE; 并删除本文件与对应 meta 快照。
-- 此处没有 DDL：运行本文件只为验证迁移机制可在空库上重复执行。
SELECT 1;

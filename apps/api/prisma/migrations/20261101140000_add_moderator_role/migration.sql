-- TASK-020：只新增枚举值，不回填、不使用新值。
-- PostgreSQL 要求 ALTER TYPE ... ADD VALUE 与新值的写入分属不同事务。
ALTER TYPE "UserRole" ADD VALUE 'MODERATOR';

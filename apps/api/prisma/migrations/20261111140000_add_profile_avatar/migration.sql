-- 定制头像（TASK-AVATAR / specs/18-encounters.md ENC-04）：只新增可空 JSONB 列，
-- 存储部件组合描述（version + parts + colors）；NULL 表示未定制，前端用确定性默认头像。
-- 部件白名单校验在服务层（domain/avatar.ts），数据库不约束 JSON 结构。既有行保持 NULL。
ALTER TABLE "profiles" ADD COLUMN "avatar" JSONB;
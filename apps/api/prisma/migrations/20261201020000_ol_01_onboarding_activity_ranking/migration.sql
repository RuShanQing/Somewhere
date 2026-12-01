-- OL-01: 名片化冷启动引导、活跃度追踪与两阶段匹配引擎
-- 无损扩展 users / profiles / encounter_preferences；不动既有表结构、约束与两条手写 partial unique index。

-- 1. users 新增内部活跃时间（可空）并无损回填历史行 + 索引
ALTER TABLE "users" ADD COLUMN "last_active_at" TIMESTAMPTZ(3);
UPDATE "users" SET "last_active_at" = COALESCE("updated_at", "created_at") WHERE "last_active_at" IS NULL;
CREATE INDEX "users_last_active_at_idx" ON "users"("last_active_at");

-- 2. profiles 新增可空个人简介（<= 300 Unicode 字符）
ALTER TABLE "profiles" ADD COLUMN "bio" VARCHAR(300);

-- 3. encounter_preferences 新增排除话题标签数组
ALTER TABLE "encounter_preferences" ADD COLUMN "excluded_topic_tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

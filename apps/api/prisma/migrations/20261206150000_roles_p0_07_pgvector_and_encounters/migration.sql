-- ROLES-P0-07（U-07 / ADR 0016）：统一 pgvector 向量引擎与每日相遇日级快照。
-- 仅增量：启用 vector 扩展、profiles 单列名片向量与更新哈希、偏好每日修改配额计数、快照排名列与分页索引。
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE "profiles"
  ADD COLUMN "profile_embedding" vector(1536),
  ADD COLUMN "embedding_text_hash" VARCHAR(64);

ALTER TABLE "encounter_preferences"
  ADD COLUMN "daily_change_date" DATE,
  ADD COLUMN "daily_change_count" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "encounter_views"
  ADD COLUMN "rank" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "encounter_views_viewer_id_shown_on_rank_counterpart_id_idx"
  ON "encounter_views"("viewer_id", "shown_on", "rank", "counterpart_id");
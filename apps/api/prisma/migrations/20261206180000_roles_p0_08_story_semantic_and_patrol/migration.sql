-- ROLES-P0-08（U-08 / A-02）：城市故事语义检索与后台巡检。
-- 仅增量：stories 单列故事向量（部分 HNSW 索引只覆盖公开故事）与脱敏隐私风险标签列。
ALTER TABLE "stories"
  ADD COLUMN "story_embedding" vector(1536),
  ADD COLUMN "privacy_flags" JSONB;

CREATE INDEX "stories_story_embedding_public_hnsw_idx"
  ON "stories" USING hnsw ("story_embedding" vector_cosine_ops)
  WHERE "review_status" = 'APPROVED'
    AND "published_at" IS NOT NULL
    AND "archived_at" IS NULL
    AND "public_consent_at" IS NOT NULL
    AND "story_embedding" IS NOT NULL;
-- 相遇推荐与偏好（TASK-ENCOUNTER / specs/18-encounters.md ENC-08）。
-- 只新增枚举、列与表；profiles 扩展可空/默认值列；邀请来源回填后加一致性约束。无正文、无破坏性变更。

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('FEMALE', 'MALE', 'NON_BINARY', 'UNDISCLOSED');
CREATE TYPE "AgeBand" AS ENUM ('AGE_18_24', 'AGE_25_34', 'AGE_35_44', 'AGE_45_54', 'AGE_55_PLUS');
CREATE TYPE "InvitationSource" AS ENUM ('STORY', 'CONTINUE', 'ENCOUNTER');

-- AlterTable: profiles 扩展（语言/话题/性别/年龄段；性别年龄只进不出）
ALTER TABLE "profiles"
  ADD COLUMN "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "topic_tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "gender" "Gender",
  ADD COLUMN "age_band" "AgeBand";

-- AlterTable: 邀请来源；既有行回填（故事来源 STORY，其余 CONTINUE），再加一致性约束
ALTER TABLE "passage_invitations" ADD COLUMN "source" "InvitationSource" NOT NULL DEFAULT 'STORY';
UPDATE "passage_invitations"
  SET "source" = CASE WHEN "story_id" IS NOT NULL THEN 'STORY'::"InvitationSource" ELSE 'CONTINUE'::"InvitationSource" END;
ALTER TABLE "passage_invitations" ADD CONSTRAINT "passage_invitations_source_consistency" CHECK (
  ("source" = 'STORY' AND "story_id" IS NOT NULL AND "previous_passage_id" IS NULL) OR
  ("source" = 'CONTINUE' AND "previous_passage_id" IS NOT NULL AND "story_id" IS NULL) OR
  ("source" = 'ENCOUNTER' AND "story_id" IS NULL AND "previous_passage_id" IS NULL)
);

-- CreateTable: 相遇偏好（与 profiles 一对一，按需创建）
CREATE TABLE "encounter_preferences" (
  "user_id" UUID NOT NULL,
  "participate" BOOLEAN NOT NULL DEFAULT false,
  "excluded_city_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "encounter_preferences_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "encounter_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable: 每日推荐展示记录（只记展示事实，不含正文）
CREATE TABLE "encounter_views" (
  "id" UUID NOT NULL,
  "viewer_id" UUID NOT NULL,
  "counterpart_id" UUID NOT NULL,
  "shown_on" DATE NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "encounter_views_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "encounter_views_viewer_id_fkey" FOREIGN KEY ("viewer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "encounter_views_counterpart_id_fkey" FOREIGN KEY ("counterpart_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "encounter_views_viewer_id_counterpart_id_shown_on_key" ON "encounter_views"("viewer_id", "counterpart_id", "shown_on");
CREATE INDEX "encounter_views_viewer_id_shown_on_idx" ON "encounter_views"("viewer_id", "shown_on");
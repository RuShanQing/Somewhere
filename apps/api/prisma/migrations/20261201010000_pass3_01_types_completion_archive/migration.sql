-- PASS3-01：共途类型收敛（ONE_OFF / ONGOING）、双向送达事实列、提前结束（ENDED）与参与者级个人收纳分离。
-- 无损迁移：
--   1. PassageKind 清理 SEASONAL（存量行映射为 ONGOING）；
--   2. passages 新增 bilateral_delivered_at（由 completed_at 回填）与 ended_at；
--   3. passage_participants 新增可空 archived_at；
--   4. PassageProgressStatus 演进为 ACTIVE | COMPLETED | ENDED：
--      - 历史 ARCHIVED + completed_at IS NOT NULL -> 还原为 COMPLETED，并为双方写入 passage_participants.archived_at；
--      - 历史 ARCHIVED + completed_at IS NULL -> 迁移为 ENDED，并写入 ended_at；
--   5. PassageEventType 追加 ENDED（保留历史 ARCHIVED 事件）；
--   6. passage_invitations 新增 kind（默认 ONE_OFF）。
-- 不触碰两条手写 partial unique index（shared_space_invitations_one_pending_per_space、notebook_surprises_one_active_per_entry）。

-- 1. 新增列（先于数据迁移与枚举替换）
ALTER TABLE "passages"
  ADD COLUMN "bilateral_delivered_at" TIMESTAMPTZ(3),
  ADD COLUMN "ended_at" TIMESTAMPTZ(3);

ALTER TABLE "passage_participants"
  ADD COLUMN "archived_at" TIMESTAMPTZ(3);

-- 2. 回填 bilateral_delivered_at 与历史 ARCHIVED 拆分数据
UPDATE "passages"
SET "bilateral_delivered_at" = "completed_at"
WHERE "completed_at" IS NOT NULL;

UPDATE "passage_participants" AS pp
SET "archived_at" = COALESCE(p."archived_at", p."updated_at")
FROM "passages" AS p
WHERE pp."passage_id" = p."id"
  AND p."progress_status" = 'ARCHIVED'
  AND p."completed_at" IS NOT NULL;

UPDATE "passages"
SET "ended_at" = COALESCE("archived_at", "updated_at")
WHERE "progress_status" = 'ARCHIVED'
  AND "completed_at" IS NULL;

-- 3. 演进 PassageKind：移除 SEASONAL（历史行映射为 ONGOING）
CREATE TYPE "PassageKind_new" AS ENUM ('ONE_OFF', 'ONGOING');
ALTER TABLE "passages"
  ALTER COLUMN "kind" TYPE "PassageKind_new"
  USING (
    CASE
      WHEN "kind"::text = 'SEASONAL' THEN 'ONGOING'
      ELSE "kind"::text
    END
  )::"PassageKind_new";
DROP TYPE "PassageKind";
ALTER TYPE "PassageKind_new" RENAME TO "PassageKind";

-- 4. passage_invitations 新增 kind（默认 ONE_OFF）
ALTER TABLE "passage_invitations"
  ADD COLUMN "kind" "PassageKind" NOT NULL DEFAULT 'ONE_OFF';

-- 5. 演进 PassageProgressStatus：ACTIVE | COMPLETED | ENDED
ALTER TABLE "passages" DROP CONSTRAINT "passages_completed_at_check";
ALTER TABLE "passages" DROP CONSTRAINT "passages_archived_at_check";
ALTER TABLE "passages" ALTER COLUMN "progress_status" DROP DEFAULT;

CREATE TYPE "PassageProgressStatus_new" AS ENUM ('ACTIVE', 'COMPLETED', 'ENDED');
ALTER TABLE "passages"
  ALTER COLUMN "progress_status" TYPE "PassageProgressStatus_new"
  USING (
    CASE
      WHEN "progress_status"::text = 'ARCHIVED' AND "completed_at" IS NOT NULL THEN 'COMPLETED'
      WHEN "progress_status"::text = 'ARCHIVED' AND "completed_at" IS NULL THEN 'ENDED'
      ELSE "progress_status"::text
    END
  )::"PassageProgressStatus_new";
DROP TYPE "PassageProgressStatus";
ALTER TYPE "PassageProgressStatus_new" RENAME TO "PassageProgressStatus";
ALTER TABLE "passages" ALTER COLUMN "progress_status" SET DEFAULT 'ACTIVE';

-- 删除已迁出的旧经历级 archived_at 列，并重建进度一致性 CHECK 约束
ALTER TABLE "passages" DROP COLUMN "archived_at";

ALTER TABLE "passages"
  ADD CONSTRAINT "passages_completed_at_check"
  CHECK ("progress_status" <> 'COMPLETED' OR "completed_at" IS NOT NULL);
ALTER TABLE "passages"
  ADD CONSTRAINT "passages_ended_at_check"
  CHECK ("progress_status" <> 'ENDED' OR ("ended_at" IS NOT NULL AND "completed_at" IS NULL));

-- 6. PassageEventType 追加 ENDED（不删除历史 ARCHIVED）
ALTER TYPE "PassageEventType" ADD VALUE 'ENDED';

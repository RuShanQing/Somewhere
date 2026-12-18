-- ROLES-P1-05 (U-17)：隐藏附页到期中性唤醒通知与防重标记。
-- 只做增量：不重建 notifications 或 notebook_surprises 表，不触碰手写 partial unique index。

ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'NOTEBOOK_SURPRISE_UNLOCKED';
ALTER TYPE "NotificationTargetType" ADD VALUE IF NOT EXISTS 'NOTEBOOK_ENTRY';

ALTER TABLE "notebook_surprises" ADD COLUMN "notified_at" TIMESTAMPTZ(3);

CREATE INDEX "notebook_surprises_notified_at_revoked_at_unlock_at_idx" ON "notebook_surprises"("notified_at", "revoked_at", "unlock_at");

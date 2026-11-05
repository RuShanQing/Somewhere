-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'STORY_REVIEW_DECIDED';

-- AlterEnum
ALTER TYPE "NotificationTargetType" ADD VALUE 'STORY';

-- CreateIndex
CREATE INDEX "story_review_actions_created_at_idx" ON "story_review_actions"("created_at");

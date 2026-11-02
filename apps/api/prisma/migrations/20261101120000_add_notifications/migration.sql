-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('POSTCARD_DELIVERED');

-- CreateEnum
CREATE TYPE "NotificationTargetType" AS ENUM ('POSTCARD');

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "target_type" "NotificationTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "event_key" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dismissed_at" TIMESTAMPTZ(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_kind_event_key_key" ON "notifications"("user_id", "kind", "event_key");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_id_idx" ON "notifications"("user_id", "created_at" DESC, "id" DESC);

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_dismissed_after_created" CHECK ("dismissed_at" IS NULL OR "dismissed_at" >= "created_at");

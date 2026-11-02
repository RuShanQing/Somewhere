-- CreateEnum
CREATE TYPE "ReportTargetType" AS ENUM ('STORY');

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('PRIVACY', 'CONTACT_INFO', 'HARASSMENT', 'ILLEGAL', 'OTHER');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('OPEN', 'DISMISSED', 'ACTIONED');

-- CreateEnum
CREATE TYPE "ReportResolution" AS ENUM ('DISMISS', 'REMOVE_STORY');

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "target_type" "ReportTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "details" VARCHAR(500),
    "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
    "open_key" VARCHAR(100),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),
    "resolved_by_id" UUID,
    "resolution_action" "ReportResolution",

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reports_open_key_key" ON "reports"("open_key");

-- CreateIndex
CREATE INDEX "reports_status_created_at_idx" ON "reports"("status", "created_at");

-- CreateIndex
CREATE INDEX "reports_target_type_target_id_idx" ON "reports"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "reports_reporter_id_created_at_idx" ON "reports"("reporter_id", "created_at");

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "reports" ADD CONSTRAINT "reports_details_not_blank" CHECK ("details" IS NULL OR btrim("details") <> '');

-- AddCheckConstraint
ALTER TABLE "reports" ADD CONSTRAINT "reports_status_resolution_check" CHECK (
    (
        "status" = 'OPEN'
        AND "open_key" IS NOT NULL
        AND "resolved_at" IS NULL
        AND "resolution_action" IS NULL
    )
    OR (
        "status" = 'DISMISSED'
        AND "open_key" IS NULL
        AND "resolved_at" IS NOT NULL
        AND "resolution_action" = 'DISMISS'
    )
    OR (
        "status" = 'ACTIONED'
        AND "open_key" IS NULL
        AND "resolved_at" IS NOT NULL
        AND "resolution_action" = 'REMOVE_STORY'
    )
);

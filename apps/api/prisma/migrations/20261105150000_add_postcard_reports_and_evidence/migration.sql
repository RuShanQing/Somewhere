-- AlterEnum
ALTER TYPE "ReportTargetType" ADD VALUE 'POSTCARD';

-- AlterEnum
ALTER TYPE "ReportResolution" ADD VALUE 'RESTRICT_POSTCARD';

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'POSTCARD_RESTRICTED';

-- CreateEnum
CREATE TYPE "EvidenceAccessAction" AS ENUM ('VIEW');

-- CreateTable
CREATE TABLE "report_evidence" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "excerpt" VARCHAR(300) NOT NULL,
    "metadata" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "first_viewed_at" TIMESTAMPTZ(3),
    "view_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "report_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence_access_log" (
    "id" UUID NOT NULL,
    "evidence_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" "EvidenceAccessAction" NOT NULL DEFAULT 'VIEW',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_access_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "report_evidence_report_id_key" ON "report_evidence"("report_id");

-- CreateIndex
CREATE INDEX "report_evidence_expires_at_idx" ON "report_evidence"("expires_at");

-- CreateIndex
CREATE INDEX "evidence_access_log_evidence_id_created_at_idx" ON "evidence_access_log"("evidence_id", "created_at");

-- CreateIndex
CREATE INDEX "evidence_access_log_actor_id_created_at_idx" ON "evidence_access_log"("actor_id", "created_at");

-- AddForeignKey
ALTER TABLE "report_evidence" ADD CONSTRAINT "report_evidence_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_access_log" ADD CONSTRAINT "evidence_access_log_evidence_id_fkey" FOREIGN KEY ("evidence_id") REFERENCES "report_evidence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_access_log" ADD CONSTRAINT "evidence_access_log_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

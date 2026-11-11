-- CreateEnum
CREATE TYPE "LiteratureAuditAction" AS ENUM ('APPROVE', 'WITHDRAW');

-- CreateTable
CREATE TABLE "literature_audit_records" (
    "id" UUID NOT NULL,
    "work_id" VARCHAR(80) NOT NULL,
    "version_id" UUID,
    "version_sha256" CHAR(64) NOT NULL,
    "action" "LiteratureAuditAction" NOT NULL,
    "actor" VARCHAR(120) NOT NULL,
    "reason" VARCHAR(200),
    "detail" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "literature_audit_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "literature_audit_records_work_id_created_at_idx" ON "literature_audit_records"("work_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "literature_audit_records_action_created_at_idx" ON "literature_audit_records"("action", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "literature_audit_records" ADD CONSTRAINT "literature_audit_records_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "literary_works"("work_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literature_audit_records" ADD CONSTRAINT "literature_audit_records_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "literary_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- TASK-LIT-02 · 审计不变量：哈希形状、撤回必须带原因、只允许追加
ALTER TABLE "literature_audit_records"
    ADD CONSTRAINT "literature_audit_records_version_sha256_check"
    CHECK ("version_sha256" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "literature_audit_records_withdraw_reason_check"
    CHECK ("action" <> 'WITHDRAW' OR "reason" IS NOT NULL);

CREATE OR REPLACE FUNCTION "literature_audit_records_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '审批审计只允许追加' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER "literature_audit_records_append_only_trigger"
BEFORE UPDATE OR DELETE ON "literature_audit_records"
FOR EACH ROW EXECUTE FUNCTION "literature_audit_records_append_only"();

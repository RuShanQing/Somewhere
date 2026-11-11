-- CreateEnum
CREATE TYPE "LiteraryForm" AS ENUM ('ESSAY', 'POEM', 'LETTER', 'EXCERPT');

-- CreateEnum
CREATE TYPE "LiteraryMood" AS ENUM ('HOMETOWN_AND_RETURN', 'SOLITUDE_AND_ALONENESS', 'PEOPLE_AND_ENCOUNTER', 'CITY_AND_DISTANCE', 'SEASONS_AND_WEATHER', 'TIME_AND_MEMORY', 'ORDINARY_DAYS', 'LOVE_AND_FAREWELL');

-- CreateEnum
CREATE TYPE "LiteraryRightsScope" AS ENUM ('ORIGINAL_TEXT', 'TRANSLATION');

-- CreateEnum
CREATE TYPE "LiteraryRightsType" AS ENUM ('PUBLIC_DOMAIN', 'LICENSED', 'PERMISSION_GRANTED');

-- CreateEnum
CREATE TYPE "LiterarySyncStatus" AS ENUM ('PARSED', 'REJECTED', 'SYNCED', 'UNCHANGED', 'MISSING');

-- CreateEnum
CREATE TYPE "DailyIssueRevisionAction" AS ENUM ('SELECT', 'REPLACE', 'WITHDRAW');

-- CreateTable
CREATE TABLE "literary_works" (
    "id" UUID NOT NULL,
    "work_id" VARCHAR(80) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "original_title" VARCHAR(160),
    "author_name" VARCHAR(160) NOT NULL,
    "original_language" VARCHAR(35) NOT NULL,
    "display_language" VARCHAR(35) NOT NULL,
    "form" "LiteraryForm" NOT NULL,
    "mood" "LiteraryMood" NOT NULL,
    "summary" VARCHAR(280),
    "current_version_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "literary_works_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "literary_versions" (
    "id" UUID NOT NULL,
    "work_id" VARCHAR(80) NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "schema_version" INTEGER NOT NULL,
    "content_body" TEXT NOT NULL,
    "source_path" VARCHAR(255) NOT NULL,
    "source_edition" VARCHAR(160),
    "title" VARCHAR(160) NOT NULL,
    "original_title" VARCHAR(160),
    "author_name" VARCHAR(160) NOT NULL,
    "original_language" VARCHAR(35) NOT NULL,
    "display_language" VARCHAR(35) NOT NULL,
    "form" "LiteraryForm" NOT NULL,
    "mood" "LiteraryMood" NOT NULL,
    "summary" VARCHAR(280),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "literary_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "literary_approvals" (
    "id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "work_id" VARCHAR(80) NOT NULL,
    "scope" "LiteraryRightsScope" NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "rights_type" "LiteraryRightsType" NOT NULL,
    "evidence_key" VARCHAR(255) NOT NULL,
    "approved_by" VARCHAR(120) NOT NULL,
    "approved_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "withdrawn_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "literary_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "literary_public_grants" (
    "id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "work_id" VARCHAR(80) NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "literary_public_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "literary_daily_issues" (
    "id" UUID NOT NULL,
    "issue_date" DATE NOT NULL,
    "current_revision_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "literary_daily_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "literary_daily_issue_revisions" (
    "id" UUID NOT NULL,
    "issue_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "action" "DailyIssueRevisionAction" NOT NULL,
    "version_id" UUID,
    "reason" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "literary_daily_issue_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "literature_sync_records" (
    "id" UUID NOT NULL,
    "work_id" VARCHAR(80),
    "content_hash" CHAR(64),
    "source_path" VARCHAR(255) NOT NULL,
    "schema_version" INTEGER,
    "status" "LiterarySyncStatus" NOT NULL,
    "detail" VARCHAR(500),
    "scanned_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "literature_sync_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "literary_works_work_id_key" ON "literary_works"("work_id");

-- CreateIndex
CREATE UNIQUE INDEX "literary_works_current_version_id_key" ON "literary_works"("current_version_id");

-- CreateIndex
CREATE INDEX "literary_works_mood_form_idx" ON "literary_works"("mood", "form");

-- CreateIndex
CREATE INDEX "literary_versions_work_id_created_at_idx" ON "literary_versions"("work_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "literary_versions_work_id_content_hash_key" ON "literary_versions"("work_id", "content_hash");

-- CreateIndex
CREATE INDEX "literary_approvals_work_id_approved_at_idx" ON "literary_approvals"("work_id", "approved_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "literary_approvals_version_id_scope_key" ON "literary_approvals"("version_id", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "literary_public_grants_version_id_key" ON "literary_public_grants"("version_id");

-- CreateIndex
CREATE INDEX "literary_public_grants_work_id_granted_at_idx" ON "literary_public_grants"("work_id", "granted_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "literary_daily_issues_issue_date_key" ON "literary_daily_issues"("issue_date");

-- CreateIndex
CREATE UNIQUE INDEX "literary_daily_issues_current_revision_id_key" ON "literary_daily_issues"("current_revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "literary_daily_issue_revisions_issue_id_revision_number_key" ON "literary_daily_issue_revisions"("issue_id", "revision_number");

-- CreateIndex
CREATE INDEX "literature_sync_records_work_id_scanned_at_idx" ON "literature_sync_records"("work_id", "scanned_at" DESC);

-- CreateIndex
CREATE INDEX "literature_sync_records_status_scanned_at_idx" ON "literature_sync_records"("status", "scanned_at" DESC);

-- AddForeignKey
ALTER TABLE "literary_works" ADD CONSTRAINT "literary_works_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "literary_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literary_versions" ADD CONSTRAINT "literary_versions_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "literary_works"("work_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literary_approvals" ADD CONSTRAINT "literary_approvals_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "literary_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literary_approvals" ADD CONSTRAINT "literary_approvals_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "literary_works"("work_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literary_public_grants" ADD CONSTRAINT "literary_public_grants_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "literary_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literary_public_grants" ADD CONSTRAINT "literary_public_grants_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "literary_works"("work_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literary_daily_issues" ADD CONSTRAINT "literary_daily_issues_current_revision_id_fkey" FOREIGN KEY ("current_revision_id") REFERENCES "literary_daily_issue_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literary_daily_issue_revisions" ADD CONSTRAINT "literary_daily_issue_revisions_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "literary_daily_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literary_daily_issue_revisions" ADD CONSTRAINT "literary_daily_issue_revisions_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "literary_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "literature_sync_records" ADD CONSTRAINT "literature_sync_records_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "literary_works"("work_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- TASK-LIT-01 · 数据库级不变量
-- 1) 形状：稳定 ID、SHA-256、来源路径边界、时间顺序、期刊动作与版本引用
-- 2) 不可变：版本正文与来源不可更新、版本不可删除、期刊修订只追加
-- 3) 关系：审批哈希/作品与版本一致；公开资格作品与版本一致；当前修订属于本期刊
-- ---------------------------------------------------------------------------

ALTER TABLE "literary_works"
    ADD CONSTRAINT "literary_works_work_id_format_check"
    CHECK ("work_id" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("work_id") <= 80);

ALTER TABLE "literary_versions"
    ADD CONSTRAINT "literary_versions_content_hash_check"
    CHECK ("content_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "literary_versions_schema_version_check"
    CHECK ("schema_version" > 0),
    ADD CONSTRAINT "literary_versions_body_not_blank_check"
    CHECK (btrim("content_body") <> ''),
    ADD CONSTRAINT "literary_versions_source_path_check"
    CHECK ("source_path" !~ '^/' AND "source_path" !~ '(^|/)\.\.(/|$)');

ALTER TABLE "literary_approvals"
    ADD CONSTRAINT "literary_approvals_content_hash_check"
    CHECK ("content_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "literary_approvals_expiry_check"
    CHECK ("expires_at" IS NULL OR "expires_at" > "approved_at"),
    ADD CONSTRAINT "literary_approvals_evidence_key_check"
    CHECK ("evidence_key" !~ '^/' AND "evidence_key" !~ '(^|/)\.\.(/|$)');

ALTER TABLE "literary_public_grants"
    ADD CONSTRAINT "literary_public_grants_expiry_check"
    CHECK ("expires_at" IS NULL OR "expires_at" > "granted_at"),
    ADD CONSTRAINT "literary_public_grants_revoked_check"
    CHECK ("revoked_at" IS NULL OR "revoked_at" >= "granted_at");

ALTER TABLE "literary_daily_issue_revisions"
    ADD CONSTRAINT "literary_daily_issue_revisions_number_check"
    CHECK ("revision_number" > 0),
    ADD CONSTRAINT "literary_daily_issue_revisions_action_version_check"
    CHECK (
        ("action" = 'WITHDRAW' AND "version_id" IS NULL)
        OR ("action" <> 'WITHDRAW' AND "version_id" IS NOT NULL)
    );

ALTER TABLE "literature_sync_records"
    ADD CONSTRAINT "literature_sync_records_content_hash_check"
    CHECK ("content_hash" IS NULL OR "content_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "literature_sync_records_source_path_check"
    CHECK ("source_path" !~ '^/' AND "source_path" !~ '(^|/)\.\.(/|$)');

-- 版本正文与来源一经写入即不可修改；DELETE 同样拒绝，历史只能通过撤回表达。
CREATE OR REPLACE FUNCTION "literary_versions_reject_mutation"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."content_body" <> OLD."content_body"
        OR NEW."content_hash" <> OLD."content_hash"
        OR NEW."work_id" <> OLD."work_id"
        OR NEW."schema_version" <> OLD."schema_version"
        OR NEW."source_path" <> OLD."source_path"
        OR NEW."created_at" <> OLD."created_at" THEN
        RAISE EXCEPTION '文学版本正文与来源不可修改' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "literary_versions_immutable_trigger"
BEFORE UPDATE ON "literary_versions"
FOR EACH ROW EXECUTE FUNCTION "literary_versions_reject_mutation"();

CREATE OR REPLACE FUNCTION "literary_versions_reject_delete"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '文学版本不可删除' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER "literary_versions_no_delete_trigger"
BEFORE DELETE ON "literary_versions"
FOR EACH ROW EXECUTE FUNCTION "literary_versions_reject_delete"();

-- 期刊修订只追加：SELECT / REPLACE / WITHDRAW 都通过新增修订表达。
CREATE OR REPLACE FUNCTION "literary_daily_revisions_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '期刊修订只允许追加' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER "literary_daily_revisions_append_only_trigger"
BEFORE UPDATE OR DELETE ON "literary_daily_issue_revisions"
FOR EACH ROW EXECUTE FUNCTION "literary_daily_revisions_append_only"();

-- 审批必须绑定同一版本的原始字节哈希与作品，防止把旧哈希套到新正文上。
CREATE OR REPLACE FUNCTION "literary_approvals_check_version"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    version_hash text;
    version_work text;
BEGIN
    SELECT "content_hash", "work_id" INTO version_hash, version_work
    FROM "literary_versions" WHERE "id" = NEW."version_id";

    IF version_hash IS NULL THEN
        RAISE EXCEPTION '审批引用的版本不存在' USING ERRCODE = '23503';
    END IF;
    IF version_hash <> NEW."content_hash" THEN
        RAISE EXCEPTION '审批哈希必须与版本原始字节一致' USING ERRCODE = '23514';
    END IF;
    IF version_work <> NEW."work_id" THEN
        RAISE EXCEPTION '审批的作品与版本不一致' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "literary_approvals_version_guard_trigger"
BEFORE INSERT OR UPDATE ON "literary_approvals"
FOR EACH ROW EXECUTE FUNCTION "literary_approvals_check_version"();

-- 公开资格不能指向别的作品的版本。
CREATE OR REPLACE FUNCTION "literary_public_grants_check_version"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    version_work text;
BEGIN
    SELECT "work_id" INTO version_work
    FROM "literary_versions" WHERE "id" = NEW."version_id";

    IF version_work IS NULL THEN
        RAISE EXCEPTION '公开资格引用的版本不存在' USING ERRCODE = '23503';
    END IF;
    IF version_work <> NEW."work_id" THEN
        RAISE EXCEPTION '公开资格的作品与版本不一致' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "literary_public_grants_version_guard_trigger"
BEFORE INSERT OR UPDATE ON "literary_public_grants"
FOR EACH ROW EXECUTE FUNCTION "literary_public_grants_check_version"();

-- 期刊的当前修订必须属于本期刊，不能借用其他日期的修订。
CREATE OR REPLACE FUNCTION "literary_daily_issues_check_current_revision"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    revision_issue uuid;
BEGIN
    IF NEW."current_revision_id" IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT "issue_id" INTO revision_issue
    FROM "literary_daily_issue_revisions" WHERE "id" = NEW."current_revision_id";

    IF revision_issue IS NULL THEN
        RAISE EXCEPTION '期刊当前修订不存在' USING ERRCODE = '23503';
    END IF;
    IF revision_issue <> NEW."id" THEN
        RAISE EXCEPTION '期刊当前修订必须属于本期刊' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "literary_daily_issues_current_revision_trigger"
BEFORE INSERT OR UPDATE ON "literary_daily_issues"
FOR EACH ROW EXECUTE FUNCTION "literary_daily_issues_check_current_revision"();

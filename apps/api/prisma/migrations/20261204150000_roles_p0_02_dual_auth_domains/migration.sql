-- ROLES-P0-02 · 单仓双壳与前后台认证域四重物理隔离（ADR 0015）
-- 1) 新增 admins / admin_account_audit_logs；2) sessions 改为 JWT jti 吊销校验；
-- 3) 移除旧单表 users.role / role_changes；4) 后台审计动作列解除对 users 的外键
--    （保留历史审计值，新值写 admins 池 ID，两池不做身份关联）。

-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('SUPER_ADMIN', 'CONTENT_MODERATOR');

-- CreateEnum
CREATE TYPE "AdminAccountAuditAction" AS ENUM ('CREATE', 'ROLE_CHANGE', 'STATUS_CHANGE');

-- CreateEnum
CREATE TYPE "AdminAccountAuditSource" AS ENUM ('API', 'SCRIPT');

-- DropForeignKey
ALTER TABLE "evidence_access_log" DROP CONSTRAINT "evidence_access_log_actor_id_fkey";

-- DropForeignKey
ALTER TABLE "reports" DROP CONSTRAINT "reports_resolved_by_id_fkey";

-- DropForeignKey
ALTER TABLE "role_changes" DROP CONSTRAINT "role_changes_actor_id_fkey";

-- DropForeignKey
ALTER TABLE "role_changes" DROP CONSTRAINT "role_changes_target_user_id_fkey";

-- DropForeignKey
ALTER TABLE "stories" DROP CONSTRAINT "stories_reviewed_by_id_fkey";

-- DropForeignKey
ALTER TABLE "story_review_actions" DROP CONSTRAINT "story_review_actions_moderator_id_fkey";

-- DropIndex
DROP INDEX "sessions_session_hash_key";

-- AlterTable：先回填随机 jti 再收紧 NOT NULL，避免既有会话行导致迁移失败；
-- 旧 sw_session Cookie 不再被任何守卫读取，这些行只会自然过期。
ALTER TABLE "sessions" ADD COLUMN "jti" UUID;
UPDATE "sessions" SET "jti" = gen_random_uuid() WHERE "jti" IS NULL;
ALTER TABLE "sessions" ALTER COLUMN "jti" SET NOT NULL;
ALTER TABLE "sessions" DROP COLUMN "session_hash";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "role";

-- DropTable
DROP TABLE "role_changes";

-- DropEnum
DROP TYPE "RoleChangeSource";

-- DropEnum
DROP TYPE "UserRole";

-- CreateTable
CREATE TABLE "admins" (
    "id" UUID NOT NULL,
    "email_normalized" VARCHAR(254) NOT NULL,
    "display_name" VARCHAR(32) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "AdminRole" NOT NULL DEFAULT 'CONTENT_MODERATOR',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_account_audit_logs" (
    "id" UUID NOT NULL,
    "actor_admin_id" UUID,
    "target_admin_id" UUID NOT NULL,
    "action" "AdminAccountAuditAction" NOT NULL,
    "from_role" "AdminRole",
    "to_role" "AdminRole",
    "from_active" BOOLEAN,
    "to_active" BOOLEAN,
    "source" "AdminAccountAuditSource" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_account_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admins_email_normalized_key" ON "admins"("email_normalized");

-- CreateIndex
CREATE INDEX "admin_account_audit_logs_created_at_id_idx" ON "admin_account_audit_logs"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "admin_account_audit_logs_target_admin_id_created_at_idx" ON "admin_account_audit_logs"("target_admin_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "sessions_jti_key" ON "sessions"("jti");

-- AddForeignKey
ALTER TABLE "admin_account_audit_logs" ADD CONSTRAINT "admin_account_audit_logs_actor_admin_id_fkey" FOREIGN KEY ("actor_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_account_audit_logs" ADD CONSTRAINT "admin_account_audit_logs_target_admin_id_fkey" FOREIGN KEY ("target_admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- ROLES-P0-04 · 自助密码安全管理与邮箱归属核验（U-02）
-- 新增 account_tokens：密码重置 / 邮箱核验令牌只在服务端保存 SHA-256 哈希，
-- 短有效期（服务端计算 expires_at）且单次消费（consumed_at 事务内写入）。
-- 复用既有 users.email_verified_at，不新增用户列。
-- 不触碰两条手写 partial unique index（shared_space_invitations_one_pending_per_space、notebook_surprises_one_active_per_entry）。

-- CreateEnum
CREATE TYPE "AccountTokenPurpose" AS ENUM ('RESET_PASSWORD', 'VERIFY_EMAIL');

-- CreateTable
CREATE TABLE "account_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "AccountTokenPurpose" NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_tokens_token_hash_key" ON "account_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "account_tokens_user_id_purpose_idx" ON "account_tokens"("user_id", "purpose");

-- CreateIndex
CREATE INDEX "account_tokens_expires_at_idx" ON "account_tokens"("expires_at");

-- AddForeignKey
ALTER TABLE "account_tokens" ADD CONSTRAINT "account_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
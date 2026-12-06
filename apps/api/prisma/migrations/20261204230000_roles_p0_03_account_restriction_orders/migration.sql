-- ROLES-P0-03 · 前台用户能力限制单（A-01）：不可篡改签发字段 + 留痕提前解除。
-- 三类限制正交叠加；有效窗口 starts_at <= now AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > now)。
-- 不触碰两条手写 partial unique index（shared_space_invitations_one_pending_per_space、notebook_surprises_one_active_per_entry）。

-- CreateEnum
CREATE TYPE "AccountRestrictionType" AS ENUM ('POSTING_RESTRICTED', 'INVITE_RESTRICTED', 'LOGIN_SUSPENDED');

-- CreateTable
CREATE TABLE "account_restriction_orders" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "AccountRestrictionType" NOT NULL,
    "reason_code" VARCHAR(32) NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "lifted_at" TIMESTAMPTZ(3),
    "lifted_reason" VARCHAR(500),
    "actor_admin_id" UUID NOT NULL,
    "lifted_by_admin_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_restriction_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "account_restriction_orders_user_id_type_lifted_at_expires_a_idx" ON "account_restriction_orders"("user_id", "type", "lifted_at", "expires_at");

-- CreateIndex
CREATE INDEX "account_restriction_orders_user_id_created_at_idx" ON "account_restriction_orders"("user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "account_restriction_orders" ADD CONSTRAINT "account_restriction_orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_restriction_orders" ADD CONSTRAINT "account_restriction_orders_actor_admin_id_fkey" FOREIGN KEY ("actor_admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_restriction_orders" ADD CONSTRAINT "account_restriction_orders_lifted_by_admin_id_fkey" FOREIGN KEY ("lifted_by_admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
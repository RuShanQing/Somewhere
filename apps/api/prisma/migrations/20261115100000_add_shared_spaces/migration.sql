-- MEM2-02：双人书房、成员与一次性邀请。只新增表、枚举与约束，不改写既有行。
-- OWNER / PARTNER 是书房内对象属性，不新增全局角色；书房不由共途或信友自动产生。

CREATE TYPE "SharedSpaceState" AS ENUM ('PENDING_PARTNER', 'ACTIVE', 'PAUSED', 'ENDED');
CREATE TYPE "SharedSpaceRole" AS ENUM ('OWNER', 'PARTNER');
CREATE TYPE "SharedSpaceInvitationState" AS ENUM ('PENDING', 'ACCEPTED', 'CANCELLED', 'EXPIRED');

CREATE TABLE "shared_spaces" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "partner_id" UUID,
    "state" "SharedSpaceState" NOT NULL DEFAULT 'PENDING_PARTNER',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "shared_spaces_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shared_spaces_owner_id_fkey" FOREIGN KEY ("owner_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shared_spaces_partner_id_fkey" FOREIGN KEY ("partner_id")
        REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "shared_spaces_not_self" CHECK ("partner_id" IS NULL OR "owner_id" <> "partner_id"),
    CONSTRAINT "shared_spaces_state_consistency" CHECK (
        ("state" = 'PENDING_PARTNER' AND "partner_id" IS NULL AND "accepted_at" IS NULL)
        OR ("state" <> 'PENDING_PARTNER' AND "partner_id" IS NOT NULL)
    )
);

CREATE TABLE "shared_space_memberships" (
    "space_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "SharedSpaceRole" NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shared_space_memberships_pkey" PRIMARY KEY ("space_id", "user_id"),
    CONSTRAINT "shared_space_memberships_space_id_fkey" FOREIGN KEY ("space_id")
        REFERENCES "shared_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shared_space_memberships_user_id_fkey" FOREIGN KEY ("user_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "shared_space_invitations" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "inviter_id" UUID NOT NULL,
    "invitee_id" UUID NOT NULL,
    "state" "SharedSpaceInvitationState" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),

    CONSTRAINT "shared_space_invitations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shared_space_invitations_space_id_fkey" FOREIGN KEY ("space_id")
        REFERENCES "shared_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shared_space_invitations_inviter_id_fkey" FOREIGN KEY ("inviter_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shared_space_invitations_invitee_id_fkey" FOREIGN KEY ("invitee_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shared_space_invitations_not_self" CHECK ("inviter_id" <> "invitee_id"),
    CONSTRAINT "shared_space_invitations_expiry_after_created" CHECK ("expires_at" > "created_at"),
    CONSTRAINT "shared_space_invitations_pending_responded"
        CHECK (("state" = 'PENDING') = ("responded_at" IS NULL))
);

CREATE UNIQUE INDEX "shared_space_invitations_one_pending_per_space"
    ON "shared_space_invitations"("space_id") WHERE "state" = 'PENDING';
CREATE INDEX "shared_spaces_owner_id_created_at_idx"
    ON "shared_spaces"("owner_id", "created_at");
CREATE INDEX "shared_spaces_partner_id_created_at_idx"
    ON "shared_spaces"("partner_id", "created_at");
CREATE INDEX "shared_space_invitations_invitee_id_state_created_at_idx"
    ON "shared_space_invitations"("invitee_id", "state", "created_at");
CREATE INDEX "shared_space_invitations_inviter_id_state_created_at_idx"
    ON "shared_space_invitations"("inviter_id", "state", "created_at");
CREATE INDEX "shared_space_invitations_space_id_state_idx"
    ON "shared_space_invitations"("space_id", "state");

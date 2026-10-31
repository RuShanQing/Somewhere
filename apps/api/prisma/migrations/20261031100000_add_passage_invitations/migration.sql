-- TASK-014：故事级邀请开关与共途邀请。只新增列、枚举与表，不修改既有行。

ALTER TABLE "stories" ADD COLUMN "invite_opt_in" BOOLEAN NOT NULL DEFAULT false;

CREATE TYPE "PassageInvitationState" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED');

CREATE TABLE "passage_invitations" (
    "id" UUID NOT NULL,
    "initiator_id" UUID NOT NULL,
    "receiver_id" UUID NOT NULL,
    "story_id" UUID NOT NULL,
    "topic" VARCHAR(80) NOT NULL,
    "state" "PassageInvitationState" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),
    "passage_id" UUID,
    "pending_pair_key" VARCHAR(73),

    CONSTRAINT "passage_invitations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "passage_invitations_initiator_id_fkey" FOREIGN KEY ("initiator_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "passage_invitations_receiver_id_fkey" FOREIGN KEY ("receiver_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "passage_invitations_story_id_fkey" FOREIGN KEY ("story_id")
        REFERENCES "stories"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "passage_invitations_passage_id_fkey" FOREIGN KEY ("passage_id")
        REFERENCES "passages"("id") ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT "passage_invitations_not_self" CHECK ("initiator_id" <> "receiver_id"),
    CONSTRAINT "passage_invitations_expiry_after_created" CHECK ("expires_at" > "created_at"),
    CONSTRAINT "passage_invitations_topic_length"
        CHECK (char_length(btrim("topic")) BETWEEN 1 AND 80),
    CONSTRAINT "passage_invitations_pending_key"
        CHECK (("state" = 'PENDING') = ("pending_pair_key" IS NOT NULL)),
    CONSTRAINT "passage_invitations_pending_responded"
        CHECK (("state" = 'PENDING') = ("responded_at" IS NULL)),
    CONSTRAINT "passage_invitations_accepted_passage"
        CHECK (("state" = 'ACCEPTED') = ("passage_id" IS NOT NULL))
);

CREATE UNIQUE INDEX "passage_invitations_passage_id_key"
    ON "passage_invitations"("passage_id");
CREATE UNIQUE INDEX "passage_invitations_pending_pair_key_key"
    ON "passage_invitations"("pending_pair_key");
CREATE INDEX "passage_invitations_receiver_id_state_created_at_idx"
    ON "passage_invitations"("receiver_id", "state", "created_at");
CREATE INDEX "passage_invitations_initiator_id_state_created_at_idx"
    ON "passage_invitations"("initiator_id", "state", "created_at");
CREATE INDEX "passage_invitations_state_expires_at_idx"
    ON "passage_invitations"("state", "expires_at");

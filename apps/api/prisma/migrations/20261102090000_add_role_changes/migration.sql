-- CreateEnum
CREATE TYPE "RoleChangeSource" AS ENUM ('API', 'SCRIPT');

-- CreateTable
CREATE TABLE "role_changes" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "target_user_id" UUID NOT NULL,
    "from_role" "UserRole" NOT NULL,
    "to_role" "UserRole" NOT NULL,
    "source" "RoleChangeSource" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "role_changes_created_at_id_idx" ON "role_changes"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "role_changes_target_user_id_created_at_idx" ON "role_changes"("target_user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "role_changes" ADD CONSTRAINT "role_changes_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_changes" ADD CONSTRAINT "role_changes_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "role_changes" ADD CONSTRAINT "role_changes_source_actor" CHECK (
    ("source" = 'API' AND "actor_id" IS NOT NULL AND "actor_id" <> "target_user_id")
    OR ("source" = 'SCRIPT' AND "actor_id" IS NULL)
);

-- MEM2-11 · 隐藏附页：秘密载荷独立存储。
-- 只建表、不改写既有行；普通 notebook_entries 只多一个受控 surpriseRef 节点。
-- 每个书页最多一个 active 附页：Prisma schema 不表达 partial unique index，这里手写；
-- 后续用 prisma migrate dev 生成迁移时必须人工核对，勿误删该索引。
-- payload_version 参与 manifest 的不透明版本事实；撤销只置 revoked_at，不物理删除。

CREATE TABLE "notebook_surprises" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "volume_id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "unlock_at" TIMESTAMPTZ(3) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "payload_json" JSONB NOT NULL,
    "payload_version" INTEGER NOT NULL DEFAULT 1,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notebook_surprises_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notebook_surprises_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "shared_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notebook_surprises_volume_id_fkey" FOREIGN KEY ("volume_id") REFERENCES "annual_volumes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notebook_surprises_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "notebook_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notebook_surprises_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notebook_surprises_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "notebook_surprises_one_active_per_entry"
    ON "notebook_surprises" ("entry_id")
    WHERE "revoked_at" IS NULL;

CREATE INDEX "notebook_surprises_volume_id_revoked_at_idx"
    ON "notebook_surprises" ("volume_id", "revoked_at");

CREATE INDEX "notebook_surprises_recipient_id_unlock_at_idx"
    ON "notebook_surprises" ("recipient_id", "unlock_at");

CREATE INDEX "notebook_surprises_entry_id_revoked_at_idx"
    ON "notebook_surprises" ("entry_id", "revoked_at");

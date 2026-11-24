-- MEM2-04：共同手帐原创书页（草稿 / 发布 / 回音）。只新增表、枚举与约束，不改写既有行。
-- placedAt / placementKey 由服务端在发布事务内原子写入；草稿创建 / 修改时间与 eventDate 都不参与归章或排序。
-- 草稿仅作者可见由读取层过滤；本表不存公开性字段，也没有第二条投递管线。

CREATE TYPE "NotebookEntryKind" AS ENUM ('DIARY', 'NOTE', 'ECHO');
CREATE TYPE "NotebookEntryState" AS ENUM ('DRAFT', 'PUBLISHED');

CREATE TABLE "notebook_entries" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "volume_id" UUID NOT NULL,
    "chapter_id" UUID,
    "author_id" UUID NOT NULL,
    "kind" "NotebookEntryKind" NOT NULL,
    "state" "NotebookEntryState" NOT NULL DEFAULT 'DRAFT',
    "title" VARCHAR(120) NOT NULL,
    "content_json" JSONB NOT NULL,
    "body" TEXT NOT NULL,
    "event_date" TIMESTAMPTZ(3),
    "parent_entry_id" UUID,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "placed_at" TIMESTAMPTZ(3),
    "placement_key" VARCHAR(36),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(3),

    CONSTRAINT "notebook_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notebook_entries_space_id_fkey" FOREIGN KEY ("space_id")
        REFERENCES "shared_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notebook_entries_volume_id_fkey" FOREIGN KEY ("volume_id")
        REFERENCES "annual_volumes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notebook_entries_chapter_id_fkey" FOREIGN KEY ("chapter_id")
        REFERENCES "volume_chapters"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "notebook_entries_author_id_fkey" FOREIGN KEY ("author_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notebook_entries_parent_entry_id_fkey" FOREIGN KEY ("parent_entry_id")
        REFERENCES "notebook_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "notebook_entries_revision_positive" CHECK ("revision" > 0),
    CONSTRAINT "notebook_entries_publish_consistency" CHECK (
        ("state" = 'DRAFT' AND "placed_at" IS NULL AND "placement_key" IS NULL AND "published_at" IS NULL)
        OR ("state" = 'PUBLISHED' AND "placed_at" IS NOT NULL AND "placement_key" IS NOT NULL AND "published_at" IS NOT NULL)
    ),
    CONSTRAINT "notebook_entries_echo_parent" CHECK (
        ("kind" = 'ECHO' AND "parent_entry_id" IS NOT NULL)
        OR ("kind" <> 'ECHO' AND "parent_entry_id" IS NULL)
    ),
    CONSTRAINT "notebook_entries_not_self_echo" CHECK ("parent_entry_id" IS NULL OR "parent_entry_id" <> "id")
);

CREATE UNIQUE INDEX "notebook_entries_volume_id_placement_key_key"
    ON "notebook_entries"("volume_id", "placement_key");
CREATE INDEX "notebook_entries_volume_id_state_placed_at_placement_key_idx"
    ON "notebook_entries"("volume_id", "state", "placed_at", "placement_key");
CREATE INDEX "notebook_entries_author_id_state_idx"
    ON "notebook_entries"("author_id", "state");
CREATE INDEX "notebook_entries_chapter_id_state_idx"
    ON "notebook_entries"("chapter_id", "state");

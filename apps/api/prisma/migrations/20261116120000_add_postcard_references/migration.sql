-- MEM2-08：邮局明信片单方珍藏引用。只新增一张表与约束，不改写既有行。
-- 书页只存 postcard_id；正文、发件人、城市与送达状态每次读取都回到邮局求证。
-- postcard_id 不建外键：邮局属于另一个模块边界，源信不可用时按「来源不可用」占位，
-- 而不是让邮局的存档 / 清理动作被书册外键束缚（与 media_contexts 的取舍一致）。
-- 同册同信只有一个有效引用由唯一索引保证；重复 / 并发珍藏收敛到同一行。

CREATE TABLE "postcard_references" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "volume_id" UUID NOT NULL,
    "chapter_id" UUID,
    "postcard_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "placed_at" TIMESTAMPTZ(3) NOT NULL,
    "placement_key" VARCHAR(36) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "postcard_references_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "postcard_references_space_id_fkey" FOREIGN KEY ("space_id")
        REFERENCES "shared_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "postcard_references_volume_id_fkey" FOREIGN KEY ("volume_id")
        REFERENCES "annual_volumes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "postcard_references_chapter_id_fkey" FOREIGN KEY ("chapter_id")
        REFERENCES "volume_chapters"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "postcard_references_created_by_id_fkey" FOREIGN KEY ("created_by_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "postcard_references_placement_key_not_blank" CHECK (length("placement_key") > 0)
);

CREATE UNIQUE INDEX "postcard_references_volume_id_postcard_id_key"
    ON "postcard_references"("volume_id", "postcard_id");
CREATE UNIQUE INDEX "postcard_references_volume_id_placement_key_key"
    ON "postcard_references"("volume_id", "placement_key");
CREATE INDEX "postcard_references_volume_id_placed_at_placement_key_idx"
    ON "postcard_references"("volume_id", "placed_at", "placement_key");
CREATE INDEX "postcard_references_postcard_id_idx"
    ON "postcard_references"("postcard_id");

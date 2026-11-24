-- MEM2-07：上传配额并发账本、幂等预留与媒体上下文授权。
-- 只新增表、索引与约束，不改写既有行；O-04 未批准的配额数值不写进数据库，只由可空配置注入。
-- 私有 storage_key 只用于本地替身文件定位，永不进入 DTO / 内容 JSON / 日志 / 推送。

CREATE TABLE "media_usage" (
    "owner_id" UUID NOT NULL,
    "used_bytes" INTEGER NOT NULL DEFAULT 0,
    "asset_count" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_usage_pkey" PRIMARY KEY ("owner_id"),
    CONSTRAINT "media_usage_owner_id_fkey" FOREIGN KEY ("owner_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "media_usage_non_negative" CHECK ("used_bytes" >= 0 AND "asset_count" >= 0)
);

CREATE TABLE "media_reservations" (
    "request_key" VARCHAR(64) NOT NULL,
    "owner_id" UUID NOT NULL,
    "storage_key" VARCHAR(64) NOT NULL,
    "bytes" INTEGER NOT NULL,
    "state" VARCHAR(16) NOT NULL DEFAULT 'RESERVED',
    "media_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_reservations_pkey" PRIMARY KEY ("request_key"),
    CONSTRAINT "media_reservations_owner_id_fkey" FOREIGN KEY ("owner_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "media_reservations_state" CHECK ("state" IN ('RESERVED', 'SETTLED', 'RELEASED')),
    CONSTRAINT "media_reservations_bytes_positive" CHECK ("bytes" > 0),
    CONSTRAINT "media_reservations_settled_media" CHECK (
        ("state" = 'SETTLED' AND "media_id" IS NOT NULL)
        OR ("state" <> 'SETTLED' AND "media_id" IS NULL)
    )
);

CREATE INDEX "media_reservations_state_created_at_idx" ON "media_reservations"("state", "created_at");

CREATE TABLE "media_contexts" (
    "id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "space_id" UUID,
    "entry_id" UUID,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "surprise_id" UUID,
    "unlock_at" TIMESTAMPTZ(3),
    "recipient_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_contexts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "media_contexts_media_id_fkey" FOREIGN KEY ("media_id")
        REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "media_contexts_owner_id_fkey" FOREIGN KEY ("owner_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "media_contexts_entry" CHECK ("entry_id" IS NULL OR "published" IN (true, false)),
    CONSTRAINT "media_contexts_surprise" CHECK (
        ("surprise_id" IS NULL AND "unlock_at" IS NULL AND "recipient_id" IS NULL)
        OR ("surprise_id" IS NOT NULL AND "unlock_at" IS NOT NULL AND "recipient_id" IS NOT NULL)
    )
);

CREATE INDEX "media_contexts_media_id_idx" ON "media_contexts"("media_id");
CREATE INDEX "media_contexts_entry_id_idx" ON "media_contexts"("entry_id");

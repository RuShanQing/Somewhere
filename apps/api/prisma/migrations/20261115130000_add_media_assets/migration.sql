-- MEM2-07：私有媒体资产账本（本地可审计替身，不接对象存储 / 生产凭据）。
-- 只新增表，不改写既有行；私有 storage_key / thumbnail_key 永不进入 DTO、内容 JSON、日志或推送。
-- 未 READY 的资产会在服务层释放本地预留文件，不产生假 READY。

CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "mime_type" VARCHAR(64) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "duration_ms" INTEGER,
    "state" VARCHAR(16) NOT NULL,
    "scan_verdict" VARCHAR(16) NOT NULL,
    "storage_key" VARCHAR(64) NOT NULL,
    "thumbnail_key" VARCHAR(64),
    "checksum" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ready_at" TIMESTAMPTZ(3),

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "media_assets_owner_id_fkey" FOREIGN KEY ("owner_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "media_assets_kind" CHECK ("kind" IN ('IMAGE', 'AUDIO')),
    CONSTRAINT "media_assets_state" CHECK ("state" IN ('PENDING', 'READY', 'QUARANTINED', 'FAILED')),
    CONSTRAINT "media_assets_scan_verdict" CHECK ("scan_verdict" IN ('QUARANTINED', 'CLEAN', 'REJECTED')),
    CONSTRAINT "media_assets_byte_size_positive" CHECK ("byte_size" > 0),
    CONSTRAINT "media_assets_ready_consistency" CHECK (
        ("state" = 'READY' AND "ready_at" IS NOT NULL)
        OR ("state" <> 'READY' AND "ready_at" IS NULL)
    )
);

CREATE INDEX "media_assets_owner_id_state_idx" ON "media_assets"("owner_id", "state");

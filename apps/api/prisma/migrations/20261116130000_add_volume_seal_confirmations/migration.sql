-- MEM2-09：年度冻结合册。只加可空列与一张确认表，不改写既有行。
-- OPEN / GRACE / LOCKED 仍由注入的服务端时钟派生，不落库；
-- SEALED 是独立记录：两位成员对同一 manifestHash 分别确认后才写 sealed_at，
-- LOCKED 不会自动合册，也没有撤销 / 反合册路径。

ALTER TABLE "annual_volumes" ADD COLUMN "sealed_at" TIMESTAMPTZ(3);
ALTER TABLE "annual_volumes" ADD COLUMN "sealed_manifest_hash" VARCHAR(64);

-- 两列必须同时为空或同时非空，避免出现「有时间但没有版本」的伪造合册。
ALTER TABLE "annual_volumes"
    ADD CONSTRAINT "annual_volumes_seal_pair_check"
    CHECK (("sealed_at" IS NULL) = ("sealed_manifest_hash" IS NULL));

CREATE TABLE "volume_seal_confirmations" (
    "id" UUID NOT NULL,
    "volume_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "manifest_hash" VARCHAR(64) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "volume_seal_confirmations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "volume_seal_confirmations_volume_id_fkey" FOREIGN KEY ("volume_id")
        REFERENCES "annual_volumes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "volume_seal_confirmations_user_id_fkey" FOREIGN KEY ("user_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "volume_seal_confirmations_manifest_hash_format"
        CHECK ("manifest_hash" ~ '^[0-9a-f]{64}$')
);

-- 每位成员只有一张待确认票；同一版本由哈希判定，重复确认是幂等更新。
CREATE UNIQUE INDEX "volume_seal_confirmations_volume_id_user_id_key"
    ON "volume_seal_confirmations"("volume_id", "user_id");
CREATE INDEX "volume_seal_confirmations_volume_id_manifest_hash_idx"
    ON "volume_seal_confirmations"("volume_id", "manifest_hash");

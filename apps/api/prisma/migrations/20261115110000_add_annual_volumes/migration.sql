-- MEM2-03：年度书册与四个日历季度章节。只新增表与约束，不改写既有行。
-- OPEN / GRACE / LOCKED 由注入的服务端时钟派生，不落库状态；
-- 30 天整理期的精确窗口与 IANA 时区协议（O-10）仍未批准，只在配置中保留暂定值。

CREATE TABLE "annual_volumes" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "cover_preset" VARCHAR(40) NOT NULL DEFAULT 'ivory',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "annual_volumes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "annual_volumes_space_id_fkey" FOREIGN KEY ("space_id")
        REFERENCES "shared_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "annual_volumes_year_range" CHECK ("year" BETWEEN 2000 AND 9999)
);

CREATE TABLE "volume_chapters" (
    "id" UUID NOT NULL,
    "volume_id" UUID NOT NULL,
    "quarter" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volume_chapters_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "volume_chapters_volume_id_fkey" FOREIGN KEY ("volume_id")
        REFERENCES "annual_volumes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "volume_chapters_quarter_range" CHECK ("quarter" BETWEEN 1 AND 4)
);

CREATE UNIQUE INDEX "annual_volumes_space_id_year_key"
    ON "annual_volumes"("space_id", "year");
CREATE UNIQUE INDEX "volume_chapters_volume_id_quarter_key"
    ON "volume_chapters"("volume_id", "quarter");

-- ROLES-P1-08 (A-06)：脱敏运行态势与慢邮时效统计离线快照表。
-- 仅增量新增枚举与快照表，不触碰业务表及两条手写 partial unique index。

-- CreateEnum
CREATE TYPE "OperationalMetricGranularity" AS ENUM ('HOURLY', 'T_PLUS_1');

-- CreateEnum
CREATE TYPE "DeliveryDelayBucket" AS ENUM ('H12_24', 'H24_48', 'H48_72', 'H72_96', 'H96_120');

-- CreateTable
CREATE TABLE "daily_operational_metrics" (
    "id" UUID NOT NULL,
    "metric_date" DATE NOT NULL,
    "granularity" "OperationalMetricGranularity" NOT NULL DEFAULT 'HOURLY',
    "aggregated_at" TIMESTAMPTZ(3) NOT NULL,
    "total_users" INTEGER NOT NULL DEFAULT 0,
    "reception_open_users" INTEGER NOT NULL DEFAULT 0,
    "reception_resting_users" INTEGER NOT NULL DEFAULT 0,
    "reception_closed_users" INTEGER NOT NULL DEFAULT 0,
    "stories_pending" INTEGER NOT NULL DEFAULT 0,
    "stories_approved" INTEGER NOT NULL DEFAULT 0,
    "stories_rejected" INTEGER NOT NULL DEFAULT 0,
    "stories_removed" INTEGER NOT NULL DEFAULT 0,
    "postcards_in_transit" INTEGER NOT NULL DEFAULT 0,
    "postcards_delivered" INTEGER NOT NULL DEFAULT 0,
    "overdue_in_transit_count" INTEGER NOT NULL DEFAULT 0,
    "delivery_lag_sample_count" INTEGER NOT NULL DEFAULT 0,
    "delivery_lag_avg_seconds" INTEGER,
    "delivery_lag_p50_seconds" INTEGER,
    "delivery_lag_p95_seconds" INTEGER,
    "city_story_counts" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "daily_operational_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "city_delivery_bucket_snapshots" (
    "id" UUID NOT NULL,
    "metric_date" DATE NOT NULL,
    "city_id" UUID NOT NULL,
    "delay_bucket" "DeliveryDelayBucket" NOT NULL,
    "postcard_count" INTEGER NOT NULL DEFAULT 0,
    "aggregated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "city_delivery_bucket_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_operational_metrics_metric_date_key" ON "daily_operational_metrics"("metric_date");

-- CreateIndex
CREATE INDEX "daily_operational_metrics_metric_date_idx" ON "daily_operational_metrics"("metric_date" DESC);

-- CreateIndex
CREATE INDEX "city_delivery_bucket_snapshots_metric_date_delay_bucket_idx" ON "city_delivery_bucket_snapshots"("metric_date", "delay_bucket");

-- CreateIndex
CREATE INDEX "city_delivery_bucket_snapshots_metric_date_city_id_idx" ON "city_delivery_bucket_snapshots"("metric_date", "city_id");

-- CreateIndex
CREATE UNIQUE INDEX "city_delivery_bucket_snapshots_metric_date_city_id_delay_bu_key" ON "city_delivery_bucket_snapshots"("metric_date", "city_id", "delay_bucket");

-- AddForeignKey
ALTER TABLE "city_delivery_bucket_snapshots" ADD CONSTRAINT "city_delivery_bucket_snapshots_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

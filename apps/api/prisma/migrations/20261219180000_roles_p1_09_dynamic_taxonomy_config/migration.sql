-- ROLES-P1-09 (A-07)：兴趣话题与语言词表动态配置及只追加不可篡改审计。
-- 仅增量新增枚举、表、索引、外键、只追加触发器与幂等预置数据；不触碰既有业务表及两条手写 partial unique index。

-- CreateEnum
CREATE TYPE "TaxonomyKind" AS ENUM ('TOPIC', 'LANGUAGE');

-- CreateEnum
CREATE TYPE "TaxonomyAuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'DISABLE');

-- CreateTable
CREATE TABLE "platform_taxonomies" (
    "id" UUID NOT NULL,
    "kind" "TaxonomyKind" NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "label" VARCHAR(64) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "platform_taxonomies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_taxonomy_audits" (
    "id" UUID NOT NULL,
    "taxonomy_id" UUID NOT NULL,
    "action" "TaxonomyAuditAction" NOT NULL,
    "actor_admin_id" UUID NOT NULL,
    "before_json" JSONB,
    "after_json" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_taxonomy_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_taxonomies_kind_is_active_sort_order_code_idx" ON "platform_taxonomies"("kind", "is_active", "sort_order", "code");

-- CreateIndex
CREATE UNIQUE INDEX "platform_taxonomies_kind_code_key" ON "platform_taxonomies"("kind", "code");

-- CreateIndex
CREATE INDEX "platform_taxonomy_audits_created_at_id_idx" ON "platform_taxonomy_audits"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "platform_taxonomy_audits_taxonomy_id_created_at_idx" ON "platform_taxonomy_audits"("taxonomy_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "platform_taxonomy_audits_actor_admin_id_created_at_idx" ON "platform_taxonomy_audits"("actor_admin_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "platform_taxonomy_audits" ADD CONSTRAINT "platform_taxonomy_audits_taxonomy_id_fkey" FOREIGN KEY ("taxonomy_id") REFERENCES "platform_taxonomies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_taxonomy_audits" ADD CONSTRAINT "platform_taxonomy_audits_actor_admin_id_fkey" FOREIGN KEY ("actor_admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 基础数据约束（不使用 ANY/ARRAY）
ALTER TABLE "platform_taxonomies"
    ADD CONSTRAINT "platform_taxonomies_code_nonempty_check" CHECK (btrim("code") <> ''),
    ADD CONSTRAINT "platform_taxonomies_label_nonempty_check" CHECK (btrim("label") <> ''),
    ADD CONSTRAINT "platform_taxonomies_sort_order_nonneg_check" CHECK ("sort_order" >= 0);

-- 词表审计只允许追加（与 literature_audit_records 一致）
CREATE OR REPLACE FUNCTION "platform_taxonomy_audits_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '词表审计只允许追加' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER "platform_taxonomy_audits_append_only_trigger"
BEFORE UPDATE OR DELETE ON "platform_taxonomy_audits"
FOR EACH ROW EXECUTE FUNCTION "platform_taxonomy_audits_append_only"();

-- 幂等预置既有 27 个兴趣话题与 12 种语言（与 apps/api/prisma/data/taxonomy.json 保持一致）
INSERT INTO "platform_taxonomies" ("id", "kind", "code", "label", "is_active", "sort_order", "created_at", "updated_at")
VALUES
    (gen_random_uuid(), 'TOPIC', '语言', '语言', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '宠物', '宠物', true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '大自然', '大自然', true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '诗', '诗', true, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '冒险', '冒险', true, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '气候', '气候', true, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '手工艺', '手工艺', true, 7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '素食', '素食', true, 8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '写作', '写作', true, 9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '动漫', '动漫', true, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '哲学', '哲学', true, 11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '魔术', '魔术', true, 12, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '说故事', '说故事', true, 13, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '新闻', '新闻', true, 14, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '法律', '法律', true, 15, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '可持续发展', '可持续发展', true, 16, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '美容', '美容', true, 17, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '化妆', '化妆', true, 18, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '科幻', '科幻', true, 19, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '失聪', '失聪', true, 20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '编程', '编程', true, 21, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '幻想', '幻想', true, 22, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', 'DIY', 'DIY', true, 23, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '棋盘游戏', '棋盘游戏', true, 24, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '环境', '环境', true, 25, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '插图', '插图', true, 26, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'TOPIC', '设计', '设计', true, 27, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'zh', '中文 (zh)', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'en', '英语 (en)', true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'ja', '日语 (ja)', true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'ko', '韩语 (ko)', true, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'es', '西班牙语 (es)', true, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'fr', '法语 (fr)', true, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'de', '德语 (de)', true, 7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'pt', '葡萄牙语 (pt)', true, 8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'ru', '俄语 (ru)', true, 9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'ar', '阿拉伯语 (ar)', true, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'hi', '印地语 (hi)', true, 11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'LANGUAGE', 'it', '意大利语 (it)', true, 12, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("kind", "code") DO NOTHING;

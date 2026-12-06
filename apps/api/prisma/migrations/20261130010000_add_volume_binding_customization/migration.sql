-- O-06：开放期 / 整理期装帧定制（封面预设、书名、题词、章名与装帧乐观锁版本）。
-- 只追加可空列与带默认值的版本列，不改写既有行，不触碰手写 partial unique index。
-- 回滚：DROP COLUMN binding_revision / cover_epigraph / cover_title / title。

ALTER TABLE "annual_volumes" ADD COLUMN "cover_title" VARCHAR(60);
ALTER TABLE "annual_volumes" ADD COLUMN "cover_epigraph" VARCHAR(160);
ALTER TABLE "annual_volumes" ADD COLUMN "binding_revision" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "annual_volumes"
    ADD CONSTRAINT "annual_volumes_binding_revision_positive"
    CHECK ("binding_revision" >= 1);

ALTER TABLE "volume_chapters" ADD COLUMN "title" VARCHAR(40);

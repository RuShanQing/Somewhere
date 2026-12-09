-- ROLES-P0-11（A-04）：世界来信声明式公有领域种子库与后台上下架。
-- 仅增量：作品公有领域声明元信息、版本离线静态向量、审计动作 TAKEDOWN / RESTORE。
-- 不删除 literature_sync_records，不改动两条手写 partial unique index；
-- literary_versions_immutable_trigger 只冻结正文/哈希/来源等字段，不禁止更新 static_embedding。

ALTER TYPE "LiteratureAuditAction" ADD VALUE 'TAKEDOWN';
ALTER TYPE "LiteratureAuditAction" ADD VALUE 'RESTORE';

ALTER TABLE "literary_works"
  ADD COLUMN "public_domain_basis" VARCHAR(240),
  ADD COLUMN "license_ref" VARCHAR(200),
  ADD COLUMN "publish_date" VARCHAR(40);

ALTER TABLE "literary_versions" ADD COLUMN "static_embedding" vector(1536);
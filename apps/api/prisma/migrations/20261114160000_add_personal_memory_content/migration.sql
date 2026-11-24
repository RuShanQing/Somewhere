-- 私人手记 2.0：只新增可空结构化正文列；保留 body 纯文本，旧行不改写。
ALTER TABLE "personal_memories" ADD COLUMN "content_json" JSONB;

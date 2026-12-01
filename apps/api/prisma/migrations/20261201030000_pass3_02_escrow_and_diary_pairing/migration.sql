-- PASS3-02：可选首封明信片托管与双城日记左右唯一约束
-- 无损迁移：
--   1. postcard_drafts 新增可空唯一外键 escrowed_invitation_id（ON DELETE SET NULL）；
--   2. diary_pages 增补 UNIQUE(postcard_left_id) 与 UNIQUE(postcard_right_id)，
--      保留 UNIQUE(postcard_left_id, postcard_right_id)，仍允许回合链相邻页共享（P1<-P2 与 P2<-P3）。
-- 不触碰两条手写 partial unique index（shared_space_invitations_one_pending_per_space、notebook_surprises_one_active_per_entry）。

ALTER TABLE "postcard_drafts"
  ADD COLUMN "escrowed_invitation_id" UUID;

CREATE UNIQUE INDEX "postcard_drafts_escrowed_invitation_id_key"
  ON "postcard_drafts"("escrowed_invitation_id");

ALTER TABLE "postcard_drafts"
  ADD CONSTRAINT "postcard_drafts_escrowed_invitation_id_fkey"
  FOREIGN KEY ("escrowed_invitation_id")
  REFERENCES "passage_invitations"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "diary_pages_postcard_left_id_key"
  ON "diary_pages"("postcard_left_id");

CREATE UNIQUE INDEX "diary_pages_postcard_right_id_key"
  ON "diary_pages"("postcard_right_id");

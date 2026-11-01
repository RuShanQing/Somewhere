-- TASK-016：共途续程。邀请可来自故事或上一段共途，二者恰好一个。
ALTER TABLE "passage_invitations" ALTER COLUMN "story_id" DROP NOT NULL;
ALTER TABLE "passage_invitations" ADD COLUMN "previous_passage_id" UUID;

ALTER TABLE "passage_invitations"
  ADD CONSTRAINT "passage_invitations_previous_passage_id_fkey"
  FOREIGN KEY ("previous_passage_id") REFERENCES "passages"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "passage_invitations"
  ADD CONSTRAINT "passage_invitations_source_check"
  CHECK (("story_id" IS NOT NULL) <> ("previous_passage_id" IS NOT NULL));

CREATE INDEX "passage_invitations_previous_passage_id_idx"
  ON "passage_invitations"("previous_passage_id");

ALTER TABLE "passages" ADD COLUMN "previous_passage_id" UUID;

ALTER TABLE "passages"
  ADD CONSTRAINT "passages_previous_passage_id_fkey"
  FOREIGN KEY ("previous_passage_id") REFERENCES "passages"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "passages"
  ADD CONSTRAINT "passages_previous_not_self_check"
  CHECK ("previous_passage_id" IS NULL OR "previous_passage_id" <> "id");

CREATE INDEX "passages_previous_passage_id_idx"
  ON "passages"("previous_passage_id");

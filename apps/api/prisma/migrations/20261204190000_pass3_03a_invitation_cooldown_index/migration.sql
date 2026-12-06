-- PASS3-03A：30 天定向冷却查询索引（同向 DECLINED 且 responded_at 在窗口内）。
CREATE INDEX "passage_invitations_initiator_id_receiver_id_state_responded_at_idx"
  ON "passage_invitations"("initiator_id", "receiver_id", "state", "responded_at");
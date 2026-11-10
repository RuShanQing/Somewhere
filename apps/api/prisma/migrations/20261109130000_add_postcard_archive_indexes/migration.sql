-- 邮局通信档案：收到按 delivered_at、寄出按 sent_at 的 keyset 分页。
-- 只新增索引，不改表结构、不回填数据。
CREATE INDEX "postcards_receiver_id_status_delivered_at_id_idx" ON "postcards"("receiver_id", "status", "delivered_at" DESC, "id" DESC);

CREATE INDEX "postcards_sender_id_status_sent_at_id_idx" ON "postcards"("sender_id", "status", "sent_at" DESC, "id" DESC);

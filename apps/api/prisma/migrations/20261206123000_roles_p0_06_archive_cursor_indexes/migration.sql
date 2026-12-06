-- ROLES-P0-06（U-06）：按月档案查询 status IN ('DELIVERED', 'RESTRICTED') 的无排序游标索引。
CREATE INDEX "postcards_receiver_id_delivered_at_id_idx" ON "postcards"("receiver_id", "delivered_at" DESC, "id" DESC);
CREATE INDEX "postcards_sender_id_sent_at_id_idx" ON "postcards"("sender_id", "sent_at" DESC, "id" DESC);

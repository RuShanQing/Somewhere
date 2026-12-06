-- ROLES-P0-06（U-05/U-14）：在途到期命中双向封锁的信件静默转入抑止完结态。
-- 不触碰两条手写 partial unique index（shared_space_invitations_one_pending_per_space、notebook_surprises_one_active_per_entry）。
-- 保留既有 postcards 归档游标索引（postcards_receiver_id_status_delivered_at_id_idx、postcards_sender_id_status_sent_at_id_idx）。
ALTER TYPE "PostcardStatus" ADD VALUE 'DELIVERED_SUPPRESSED';
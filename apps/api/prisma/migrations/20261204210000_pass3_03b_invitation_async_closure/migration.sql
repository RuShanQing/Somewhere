-- PASS3-03B：共途邀请三类异步边界收口（封锁 / 限制单 / 源故事失效）。
-- 新增终态 CANCELLED_BY_RESTRICTION 与可空 cancel_reason（BLOCK / RESTRICTION / SOURCE_REMOVED）。
-- 所有失效路径在应用层把 pending_pair_key 置 NULL 释放互斥约束；
-- 不触碰两条手写 partial unique index（shared_space_invitations_one_pending_per_space、notebook_surprises_one_active_per_entry）。

ALTER TYPE "PassageInvitationState" ADD VALUE 'CANCELLED_BY_RESTRICTION';

CREATE TYPE "PassageInvitationCancelReason" AS ENUM ('BLOCK', 'RESTRICTION', 'SOURCE_REMOVED');

ALTER TABLE "passage_invitations" ADD COLUMN "cancel_reason" "PassageInvitationCancelReason";
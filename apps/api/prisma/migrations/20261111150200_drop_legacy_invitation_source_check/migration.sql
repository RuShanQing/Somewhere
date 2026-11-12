-- 删除 TASK-016 的旧来源约束（story_id 与 previous_passage_id 恰好一个非空，XOR）。
-- 该约束与相遇来源（ENCOUNTER：两者皆空）冲突；来源一致性已由
-- 20261111150000 的 passage_invitations_source_consistency 约束按 source 枚举完整覆盖。
ALTER TABLE "passage_invitations" DROP CONSTRAINT "passage_invitations_source_check";
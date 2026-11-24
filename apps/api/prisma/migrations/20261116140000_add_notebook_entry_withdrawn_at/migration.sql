-- MEM2-10：作者撤回是访问覆盖层，不是删除，也不是新的条目状态。
-- 只加一个可空时间列，不改写既有行，也不动 state / revision 语义。
-- 撤回后：作者仍可读自己的原文，对方只得到安全占位；已合册的 sealed_at 不被清除。
-- 撤回会从 manifest 事实中排除该页（合册前使旧确认失效），合册后不回写 sealed_manifest_hash。

ALTER TABLE "notebook_entries" ADD COLUMN "withdrawn_at" TIMESTAMPTZ(3);

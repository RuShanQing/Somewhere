# 08: 城市故事语义检索、取消候补与后台巡检下架

**What to build:** 对齐 `U-08` 与 `A-02` 完成城市故事双端改造：移除 `storyMaxActivePerCity` 同城候补队列限制，审核通过即写入 `publishedAt` 并生成 `stories.story_embedding`（部分 HNSW 索引仅索引公开故事）；在 `OwnStoryDto` 向作者本人返回最近一次驳回/下架规范原因码；升级 `GET /api/v1/stories` 支持自然语言语义搜索 `q` 与登录态结合 `profile_embedding` 的个性化/相似排序（新增可选 `OptionalUserAuthGuard`）；实现故事撤回与管理员下架同事务置空 `story_embedding` 并作废待回应邀请、退回托管草稿（消除幽灵召回）；后台审核台接入 `AdminAuthGuard`、只读隐私风险标签与「已发布故事巡检」下架列表。

**Blocked by:** 07: 统一 pgvector 向量引擎与每日相遇语义推荐；`tasks/passages-3/03b-invitation-async-closure.md`

**Status:** done（2026-12-06 全量 `VERIFY_TASK=ROLES-P0-08 E2E_TASK=ROLES-P0-08 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS）

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-08`、`A-02`、第三章 §2）
- [x] 数据模型与迁移：为 `stories` 新增 `story_embedding Unsupported("vector(dim)")?`、部分 HNSW 索引（仅限 `PUBLIC_STORY_CONDITION` 且非空）与 `privacy_flags Json?`（只存脱敏风险类别标签）；`pnpm verify:migrations` 重放通过
- [x] 取消候补与同事务防幽灵召回：清理 `app-config.ts` 中 `storyMaxActivePerCity` 与 `promoteNextLocked` 递补逻辑，审核通过即写入 `publishedAt` 并由 `EmbeddingService` 生成 `story_embedding`；作者撤回与管理员 `REMOVE` 下架必须在**同一数据库事务内**置 `story_embedding = NULL` 并调用 `PASS3-03B` 作废全部源自该故事的 `PENDING` 邀请、退回托管草稿及发中性通知（`inviteOptIn = false` 仅拦新邀请，不废旧 `PENDING`）；`OwnStoryDto` 新增 `lastDecisionReason` 仅在 `/stories/mine*` 对作者返回
- [x] 语义检索与个性化排序：新增 `OptionalUserAuthGuard`；扩展 `GET /api/v1/stories` 支持自然语言 `q`（`EmbeddingService` + pgvector `<=>`）、相似故事推荐与登录态结合 `profile_embedding` 排序（匿名或无向量时降级发布时间/关键词），严格叠加 `PUBLIC_STORY_CONDITION`
- [x] 前端与后台巡检：`MyStoriesView.vue` 移除候补排队提示并展示驳回原因提示；`DiscoverView.vue` 增加自然语言语义搜索框；`ModerationController` 切至 `AdminAuthGuard` 并新增 `GET /api/v1/moderation/stories/published`（按 `cityId`/时间筛选）；`ModerationView.vue` 展示只读 `privacyFlags` 徽章并增加「待审核队列 / 已发布故事巡检」切换
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=ROLES-P0-08 E2E_TASK=ROLES-P0-08 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS（证据 `artifacts/verification/ROLES-P0-08/verify/2026-12-06T13-51-43-227Z`）、`pnpm test:architecture` 通过且实测构建体积在预算内（CSS 118.8/120 KB）

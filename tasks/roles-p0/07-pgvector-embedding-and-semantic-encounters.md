# 07: 统一 pgvector 向量引擎与每日相遇语义推荐

**What to build:** 落地仓库统一的 PostgreSQL `pgvector` 与 `EmbeddingModule` 基础设施，并按 `U-07` 升级每日相遇推荐：在保留 14 天活跃、双向偏好、封锁、限制单与 30 天冷却等全部硬过滤边界的前提下，为 `profiles` 增加单列语义向量 `profile_embedding`（仅编码公开名片字段 `bio + topicTags + languages`，严禁私人通信内容），将原每日 3 张硬截断升级为「自然日推荐候选池快照 + 游标分页」，引入 `EncounterPreference` 每日修改次数上限防二分枚举探测，并在 Stage 2 融合 pgvector 余弦相似度、回复健康度（0.30）与活跃衰减（0.15）排序（无向量时平滑降级 Jaccard 重合度）。

**Blocked by:** 03: 前台用户脱敏治理与能力限制单管控

**Status:** done（2026-12-24 经 `GOV-P2-01` 复验 `encounters-semantic.spec.ts` 与全量 `pnpm verify` 闭环）

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-07`、第三章 §2）
- [x] 数据库与共享 `EmbeddingModule`：显式迁移启用 `CREATE EXTENSION IF NOT EXISTS vector`，为 `profiles` 新增 `profile_embedding Unsupported("vector(dim)")?` 与 `embedding_text_hash`（保留既有 partial unique index）；新增共享模块 `apps/api/src/modules/embedding/` 暴露 `EmbeddingService`（`EMBEDDING_PROVIDER=mock` 供本地测试隔离外网；入参严禁含私人明信片/手记/手帐、`email`、`gender` 或 `ageBand`）；`pnpm verify:migrations` 重放通过
- [x] 名片向量异步刷新与偏好限次：`ProfileService.updateForUser` 更新 `bio`/`topicTags`/`languages` 后触发 `profile_embedding` 异步更新；对修改 `EncounterPreference` 增加自然日修改配额计数校验（超限返回 429 防二分反推他人隐藏属性）
- [x] 日级快照分页与语义排序：移除 `ENCOUNTER_DAILY_COUNT = 3` 截断上限，按自然日生成用户推荐池快照并记录 `EncounterView`，扩展 `GET /api/v1/encounters/daily?cursor=&limit=` 支持分页；`EncounterRepository` + `encounter-pool.ts` 在硬过滤（14 天活跃、`INVITE_RESTRICTED`/`LOGIN_SUSPENDED`、双向偏好、封锁、共途/冷却）之后接入 pgvector `<=>` 余弦相似度与回复健康度/活跃衰减融合排序（无向量时降级 Jaccard）；响应卡严禁暴露向量分值、`lastActiveAt`、`replyRate`、`gender` 或 `ageBand`
- [x] 前端升级：`EncountersView.vue` 更新页头文案并支持加载更多分页浏览当日推荐卡片，保持无横向溢出与键盘可达
- [x] OpenAPI 与客户端类型同步；`GOV-P2-01` 复验集成测试与 17 步 `pnpm verify` 全部 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内

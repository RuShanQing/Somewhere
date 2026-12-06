# ADR 0016 · 统一 pgvector 向量引擎与公私域隔离底线

- 状态：已批准待实施（2026-12-04，roles-p0 规范同步；落地票据见 `tasks/roles-p0/07` / `08` / `11`）
- 取代：[ADR 0014 · 发现页双轨破冰](0014-open-letters-and-ranked-discovery.md) 的「公开信（Open Letter）与受控主动探索」路线（OL-02 / OL-03，已废弃）；[ADR 0001](0001-encounter-recommendation-deterministic-daily.md) 的无排名策略此前已由 0014 两阶段排序取代，该引擎已随 OL-01 落地，本决策仅改造其软排序
- 关联：`specs/18-encounters.md`（ENC-14.3 / 14.4 / 14.5 已标注废弃）、`specs/12-safety-and-moderation.md`（SAFETY-12 已标注废弃）、`specs/15-roles-and-permissions.md`、`docs/architecture.md` §4、ADR 0015
- 规范依据：`docs/proposal_roles_final.md`（`U-07` / `U-08` / `U-10` / `A-02` / `A-04`）、`docs/roles_dev_spec.md`（第三章 §2 与对应功能卡）

## 1. 背景

ADR 0014 为解决冷启动断点规划了「公开信定向池 + 受控主动探索」双轨。其中名片冷启动引导与两阶段匹配引擎（OL-01）已落地（`apps/api/src/modules/encounter/domain/encounter-pool.ts`），冷启动断点已缓解；而双轨剩余部分（OL-02 / OL-03）要求新建 `open_letters` 等三张表、规则预审审计流水线、`OPEN_LETTER` 举报枚举、`OpenLetterSafetyModule` 叶子模块与回复名额事务机制，工程重量与单人维护成本不成比例。

同时，纯标签字面匹配（Jaccard）无法覆盖「`bio` 语义相近但 `topicTags` 不重合」的匹配与检索需求；若各功能各接一套 Embedding 流水线，又会带来多份外部 API 维护成本与隐私审查面。

## 2. 决策

废弃公开信与受控主动探索路线，相遇主入口由 `U-07`（统一 `pgvector` 日级快照每日相遇语义推荐）承接，访客受限交互与内容失效降级由 `G-02` 承接；全仓收敛为**单一 PostgreSQL `pgvector` 向量引擎 + 单一 `EmbeddingService` 抽象**，并划定公私域隔离底线。

### 2.1 pgvector 扩展与向量列（显式迁移）

- 显式 Prisma 迁移中启用 `CREATE EXTENSION IF NOT EXISTS vector;`；本地数据库初始化（`infra/postgres/`）需提供含 `vector` 扩展的环境，随实施票据落地。
- 三个统一维度的可空向量列（Prisma `Unsupported("vector(dim)")?`）：
  - `profiles.profile_embedding`（业务逻辑名 `user_profiles`）：名片匹配文本向量，随 `bio` / `topicTags` 更新异步刷新（附更新哈希字段防重复计算）；
  - `stories.story_embedding`（逻辑名 `city_stories`）：过审公开故事向量，配 **HNSW 部分索引**（仅索引 `review_status = 'APPROVED' AND archived_at IS NULL AND public_consent_at IS NOT NULL AND story_embedding IS NOT NULL`，与公开谓词 `apps/api/src/modules/story/domain/story-visibility.ts` 同口径）;
  - `literary_versions.static_embedding`：世界来信离线预计算静态向量，随声明式种子库幂等写入。

### 2.2 单一 `EmbeddingService` 与分层调用策略

新增独立共享模块 `apps/api/src/modules/embedding/`（待建，落地时登记 `tests/architecture/check-boundaries.mjs` 白名单），暴露唯一抽象 `EmbeddingService`，对接同一兼容 OpenAI 格式的轻量向量接口或本地单模型；测试与 `pnpm verify` 环境以 `EMBEDDING_PROVIDER=mock` 隔离外网。

| 层 | 功能 | 策略 |
|---|---|---|
| 必保 | `U-08` / `A-02` 城市故事语义搜索与相似推荐 | 过审时向量化入库；检索严格叠加公开谓词；**撤回 / 下架同一数据库事务内置 `story_embedding = NULL`**，消除幽灵召回，并同事务作废源自该故事的待回应邀请、退回托管草稿 |
| 优先 | `U-07` 每日相遇日级快照排序 | 保留 OL-01 硬过滤谓词；pgvector 余弦距离（`<=>`）替代 Jaccard 进入 Stage 2，与回复健康度（0.30）、活跃衰减（0.15）加权融合；无向量时降级为现有 Jaccard；按自然日生成候选池快照 + 偏好每日修改配额，防高频微调二分枚举探测 |
| 零线上调用 | `U-10` / `A-04` 世界来信相似推荐 | 只消费种子库离线静态向量或心境 / 文体标签过滤，**不调用任何线上 Embedding API** |

### 2.3 公私域隔离底线（不可协商）

- 仅允许向量化：已审核公开的城市故事、已公开经典文学、用户明确参与相遇的名片公开 / 半公开匹配文本（`bio` + `topicTags` + `languages`）。
- **严禁**任何状态下的私人明信片、私人手记、共同手帐、隐藏附页正文及 `email` / `gender` / `ageBand` 进入外部 Embedding 请求；投稿前隐私预检（`U-09`）同样纯本地执行。
- 硬过滤边界绝不因向量相似性放松：14 天活跃窗口、双向偏好、封锁、共途 / 邀请去重、能力限制单与冷却期仍为前置条件。
- 对外响应不暴露向量距离分值、排序分、`gender` / `ageBand`、回复率或 `last_active_at`。

### 2.4 不建设清单

不建 `OpenLetterModule` / `OpenLetterSafetyModule`、`open_letters` / `open_letter_replies` / `open_letter_audit_logs` 表、`ReportTargetType.OPEN_LETTER` / `ReportResolution.REMOVE_OPEN_LETTER` 枚举与 `/api/v1/open-letters*`、`/api/v1/encounters/explore` 端点；首信质量护栏未实现、不纳入本基线，若未来需要须另立规范。

## 3. 被否掉的选项

| 选项 | 为什么不用 |
|---|---|
| 继续实施 0014 公开信双轨 | 三张新表 + 预审审计 + 举报扩展 + 名额事务的工程重量远超剩余冷启动收益；语义推荐以更低复杂度覆盖「内容找人」诉求 |
| 各功能独立 Embedding 客户端 / 多模型 | 多份外部 API 密钥与调试成本，隐私审查面分散，违背单人可持续维护 |
| 外部向量数据库（独立向量服务） | 引入新基础设施与付费服务；pgvector 与业务同库，事务一致性（下架同事务清向量）天然可得 |
| 相遇推荐实时按偏好全量重算 | 高频微调筛选区间可对他人隐藏性别 / 年龄段做二分枚举探测；日级快照 + 修改配额切断差分推断路径 |
| 世界来信走线上 Embedding | 内容源收敛为静态公有领域种子库后，离线预计算向量足够，无需线上调用开销 |
| 下架后异步清理向量 | 清理窗口期存在「幽灵召回」，公开内容边界必须零延迟一致 |

## 4. 受影响 Spec、迁移与回滚

- 受影响规范：`specs/18-encounters.md`（ENC-14.3～14.5 已标注废弃，14.2 软排序标注待改造）、`specs/12-safety-and-moderation.md`（SAFETY-12 已标注废弃）、`docs/architecture.md` §4（`encounter` / `open-letter` 行）与 ADR 索引。
- 迁移均为增量：`CREATE EXTENSION` + 三个可空向量列 + 部分索引，不改动既有核心表语义；向量列为空时全部功能降级为现有行为（Jaccard / 时间排序 / 标签过滤），可分票灰度。
- 回滚：删除向量列与索引即可，不影响明信片、共途、信友与纪念册数据；`EmbeddingService` 模块可整体摘除。破坏性变更（如移除既有列）不在本决策范围。

## 5. 验证

- 功能 DoD 见 `docs/roles_dev_spec.md` `U-07` / `U-08` / `U-10` / `A-02` / `A-04`：语义相近但标签不重合的候选排序显著靠前；偏好修改超每日配额返回 429；撤回 / 下架后语义检索同事务不可召回且待回应邀请作废退草稿；`pnpm seed:world-letters` 幂等且零外网调用。
- 测试与门禁环境 `EMBEDDING_PROVIDER=mock`，`pnpm verify` 不产生真实外部 Embedding 请求；实施票据按 `docs/testing.md` 跑受影响旧测试 + 新测试。本 ADR 为纯文档决策记录，未运行应用测试。
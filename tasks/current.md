# 当前开发任务

状态：**ROLES-P0-08 已完成并通过全量 11/11 `pnpm verify`（done）**（2026-12-06）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 0. 本次任务：ROLES-P0-08 城市故事语义检索、取消候补与后台巡检下架

- 票据来源：`tasks/roles-p0/08-story-semantic-search-and-moderation-patrol.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`U-08`、`A-02`、第三章 §2）、`docs/adr/0016-unified-pgvector-and-privacy-boundary.md`
- 授权范围与验收条件：
  1. 数据模型与迁移：为 `stories` 新增 `story_embedding Unsupported("vector(1536)")?`、部分 HNSW 索引（仅限 `PUBLIC_STORY_CONDITION` 且非空）与 `privacy_flags Json?`（仅存脱敏风险类别标签）；保留两条既有手写 partial unique index；`pnpm verify:migrations` 重放通过。
  2. 取消候补与同事务防幽灵召回：移除 `app-config.ts` 中 `storyMaxActivePerCity` 与 `promoteNextLocked` 递补逻辑，审核通过即写入 `publishedAt` 并由 `EmbeddingService` 生成 `story_embedding`；作者撤回与管理员 `REMOVE` 下架在同一数据库事务内置 `story_embedding = NULL` 并作废全部源自该故事的 `PENDING` 邀请、退回托管草稿及发中性通知（`inviteOptIn = false` 仅拦新邀请，不废旧 `PENDING`）；`OwnStoryDto` 新增 `lastDecisionReason` 仅在 `/stories/mine*` 对作者返回。
  3. 语义检索与个性化排序：复用 `OptionalUserAuthGuard` 并新增 `OptionalCurrentUser`；扩展 `GET /api/v1/stories` 支持自然语言 `q`（`EmbeddingService` + pgvector `<=>`）、相似故事 `similarTo` 与登录态结合 `profile_embedding` 排序（匿名或无向量时降级发布时间/关键词），严格叠加 `PUBLIC_STORY_CONDITION` 并防护 `<=>` 的 `NaN` 陷阱。
  4. 前端与后台巡检：`MyStoriesView.vue` 移除候补排队提示并展示驳回/下架原因；`DiscoverView.vue` 增加自然语言语义搜索框；`ModerationController` 保持 `AdminAuthGuard` 并新增 `GET /api/v1/moderation/stories/published`（支持 `cityId`/时间筛选）；`ModerationView.vue` 展示只读 `privacyFlags` 徽章并增加「待审核队列 / 已发布故事巡检」切换；Web 构建 CSS 不超出 120 KB 预算。
  5. OpenAPI 与客户端类型同步；本轮执行 `prisma generate`、`pnpm verify:migrations`、静态检查、契约/架构检查、单元与针对性集成测试、前端构建与体积预算检查（暂不跑全量 `pnpm verify`）。

### 本轮实测（2026-12-06，Review 4+5 问题收口后主会话独立复测全通）

- 已完成 Review 收口：两段式语义分页（`ranked` + `ranked-tail` 游标，无向量公开故事尾段补齐，恢复地图↔故事站同源与历史数据兼容）；`StoryRepository.listPublic` 将 `topic` 与 `tagsAny` 同入 `AND`；巡检日期升级 `@IsISO8601({ strict: true, strictSeparator: true })` 与 `NaN` 显式 422；`StoryDetailView.vue` 增加单调 `storyRequestToken` 并重置举报状态；`ModerationView.vue` 分离 `appliedPatrolFilters`、加双 `requestToken`、`APPROVE` 失效巡检缓存、加载更多失败保留列表、本地日期转 UTC；向量查询事务内启用 `SET LOCAL hnsw.iterative_scan = strict_order`；拆出 `StoryDiscoveryService`、`StoryModerationService`、`StorySemanticRepository`、`StoryReviewActionRepository` 与 `stories-semantic.spec.ts` / `stories-moderation-patrol.spec.ts`；移除 `tests/e2e/playwright.config.ts` 残留 `STORY_MAX_ACTIVE_PER_CITY`；`DiscoverView.vue` 动态展示排序说明；`discovery.spec.ts` 旧候补用例改为 >50 立即发布。
- `pnpm --filter @somewhere/api exec prisma generate` → **PASS（exit 0）**。
- `pnpm verify:migrations`（`BypassSandbox: true`）→ **PASS（exit 0）**：55/55 迁移重放一致，手写 partial unique index 完好，`schema.prisma` 无差异（证据：`artifacts/verification/MEM2-12/migration/2026-12-06T10-52-14-620Z/`）。
- 静态、契约与构建检查 → **全部 PASS（exit 0）**：
  - `pnpm lint` PASS（0 warnings）；
  - `pnpm typecheck` PASS（4 包全部通过）；
  - `pnpm check:test-focus` PASS（254 个测试文件，0 `skip`/`only`/`todo`）；
  - `pnpm check:web-css` PASS；
  - `pnpm test:architecture` PASS（150 Web / 344 API 文件，6 项边界检查全部通过）；
  - `pnpm test:contract` PASS（104 条 OpenAPI 路径与 `packages/api-client/src/generated.ts` 一致）；
  - `pnpm build && pnpm check:web-bundle` PASS：**entry 137.5 / JS 870.7 / CSS 118.8 KB**（预算 **160 / 900 / 120 KB**；CSS 零增量）。
- 单元与针对性集成回归 → **全部 PASS（exit 0）**：
  - `pnpm --filter @somewhere/api test:unit`：**72 文件 / 538 用例 PASS**（2.03s）；
  - `pnpm --filter @somewhere/web test:unit`：**53 文件 / 456 用例 PASS**（4.33s）；
  - 关联 API 集成测试（`pnpm --filter @somewhere/api db:test:prepare` + `stories.spec.ts`、`stories-semantic.spec.ts`、`stories-moderation-patrol.spec.ts`、`story-review-notifications.spec.ts`、`invitations.spec.ts`、`invitation-async-closure.spec.ts`、`discovery.spec.ts`、`account-restrictions.spec.ts`、`reports.spec.ts`、`roles.spec.ts`、`escrow-invitations.spec.ts`，`BypassSandbox: true`，20.78s）：**11 文件 / 110 用例 PASS**。
- 未执行：`pnpm test:visual`、`EMBEDDING_PROVIDER=openai` 真实端点联调（仅过 `mock` 与单测 mock）；U-09 隐私预检（`privacy-precheck.ts`、提交时检测、写信页 UI）明确不在本轮范围（留待 `tasks/roles-p1/03-story-local-privacy-precheck.md`）。
- 全量门禁补充实测（2026-12-06）：
  - 首次全量 `pnpm verify` 运行 10/11 PASS，仅 `test:smoke` 在 `tests/smoke/smoke.mjs` 第 490–494 行停在旧断言 `403 CONTACT_BLOCKED`（`ROLES-P0-06` 抗探测改造已将封锁后建草稿统一为 `409 RECIPIENT_UNAVAILABLE`）；同步该断言后 `pnpm test:smoke` 31 项 PASS。
  - 重跑 `VERIFY_TASK=ROLES-P0-08 E2E_TASK=ROLES-P0-08 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify`（`BypassSandbox: true`）→ **11/11 PASS（exit 0）**：`lint` 3.6s、`typecheck` 3.1s、`build` 7.5s、`check:web-bundle` 0.1s、`check:web-css` 0.1s、`test:unit` 7.7s、`test:integration` 107.2s、`test:contract` 0.9s、`test:architecture` 0.1s、`test:e2e` 153.0s、`test:smoke` 4.1s（证据：`artifacts/verification/ROLES-P0-08/verify/2026-12-06T13-51-43-227Z/`）。


## 1. 历史归档索引

- 近期已完成：`PASS3-02`（`tasks/archive/PASS3-02.md`）、`OL-01`（`tasks/archive/OL-01.md`）、`PASS3-01`（`tasks/archive/PASS3-01.md`）；更早 `NOTEBOOK-HOME-REDESIGN`、`NOTEBOOK-BINDING`、`PASSAGES-COVER` 与 `UI-TW-03` 同见 `tasks/archive/`。

## 2. 本文件的职责

`tasks/current.md` **只记录当前被批准的一个任务**、它的授权范围、验收条件与实测结果。历史任务的完整记录放 `tasks/archive/`，命令输出与截图放 `artifacts/verification/<TASK-ID>/`（不入 Git）。不要把多个任务的流水账追加回本文件。

按 `docs/agents/issue-tracker.md` 领取新票据时，把标题、范围与验收条件写入本文件再动手；一轮只执行一张票据。

## 3. 门禁与任务编号

`scripts/verify.mjs` 与 `tests/e2e/task.ts` 都读取本文件首个 `TASK-\d{3}` 作为证据目录名。本文件刻意不含该格式的任务号，因此两者回退到 `TASK-000`；**不要在本文件里写入「`TASK-` 加三位数字」的历史编号**，否则证据目录会漂到旧任务。带后缀的任务（如 `MEM2-12`）必须用环境变量显式指定：

```bash
VERIFY_TASK=<TASK-ID> E2E_TASK=<TASK-ID> pnpm verify
```

## 4. 最近一次全量基线

`RELEASE-01`（2026-11-18）：API 单元 69 文件 / 463 用例、Web 38 / 252、集成 56 / 465、E2E 78、契约 **91** 条路径（零变更）、架构 6 项、smoke 32；体积 entry **129.4** / JS **719.8** / CSS **78.8** KB（预算 160 / 720 / 80，未放宽）。证据：`artifacts/verification/RELEASE-01/verify/2026-11-18T00-13-58-154Z/`。后续改动前先重新实测体积，不得为通过门禁放宽预算。

## 5. 等待批准的方向（未授权，不得自行启动）

书册举报 / 申诉通道、书页修订历史表、日记 / 共途 / 私人手记举报、用户级 `RESTRICT` 与通用安全处置、举报申诉与附件、通知偏好与邮件、善意接力、图片票根导出与公开旅程、生产媒体存储 / 病毒扫描 / 生产凭据、世界来信真实内容采集与人工批准、Tiptap 之外的新编辑器替换。仍不进入二维 / 三维地图渲染。

## 6. 已知遗留（当前有效）

1. **发布 Blocker**：`O-01`～`O-10` 未批准、书册内容无人工审核 / 举报通道、媒体仍是本地替身（无病毒扫描 / 对象存储 / 生产凭据）、世界来信真实内容 **NOT READY**。不得把启用上传当作生产可发布。
2. 视觉基线只对生成它的机器与字体版本有效（`*-darwin`），不进 `pnpm verify`；不覆盖 `/memories`，宽度为 390 / 1280。改样式后需 `pnpm test:visual -- --update-snapshots` 并人工核对。
3. 通知同步偶发竞态：`apps/api/test/integration/notifications.spec.ts` 曾在全量 verify 中复现 2 次，单独跑为 2 PASS / 1 FAIL；与既有时钟 / 通知同步竞态一致，`fileParallelism:false` 已排除并行清空。建议单独开票据排查根因。
4. 邀请入口右上角定位用了 `:deep(.page-actions)`；若第二个页面也需要，应改成 `PageHeader` 显式属性。
5. 体积余量控制：预算 entry 160 / JS 900 / CSS 120 KB（2026-12-06 经用户批准仅上调 JS 总预算 860 → 900 KB），最新实测（ROLES-P0-05，2026-12-06）**137.2 / 859.9 / 118.8 KB**（JS 约 40.1 KB、CSS 约 1.2 KB 余量）。最大分片是 Tiptap 运行时（约 303 KB）；下一次前端改动需特别留意 CSS 约 1.2 KB 余量并先实测增量。
6. 两条手写 partial unique index（`shared_space_invitations_one_pending_per_space`、`notebook_surprises_one_active_per_entry`）Prisma schema 不表达；`prisma migrate dev` 生成迁移时需人工核对，勿误删。
7. `O-10`（30 天整理期精确窗口与 IANA 时区协议）仍 OPEN：`NOTEBOOK_VOLUME_GRACE_DAYS=30` 只是暂定可配置值，暂按 UTC 日历边界计算。
8. 修订历史表未落库（D8=A）：作者撤回只覆盖当前行与媒体上下文，`MEM2-10` 完整验收因此 **PARTIAL**；是否单独立项补表待产品裁定。封面 / 书名 / 题词 / 章名当前无写接口；没有撤回本人确认票、反合册或反撤回。
9. 条目列表端点一次返回全册完整正文且无分页，条目数增长后需单独评估（未改契约）。书册视觉证据靠 E2E `capture` 的真实 1440 / 390 截图；`capture(..., { fullPage: true })` 在 390 视口会重复内容，移动端优先用 `captureViewport`。
10. MEM2-10 结束后旧书房与新 `ACTIVE` 书房可并存：前端纪念册首页必须同时给出「历史书房」入口，不能只取 `ACTIVE`。
11. 媒体边界：上传默认关闭（本地开发须在未跟踪的 `apps/api/.env` 设 `MEDIA_UPLOAD_ENABLED=true`），关闭时前端只落到通用失败文案；`ffmpeg` / `ffprobe` 为系统外部依赖；`MediaCleanupService` 只在配置 `MEDIA_PENDING_TIMEOUT_SECONDS` 时生效且无自动化测试，不宣称清理已验证；生产病毒扫描 / 对象存储 / 人工审核仍未接入。
12. 既有测试库已应用 **41** 条迁移、仓库只有 **40** 条（多出 `20261110120000_add_world_letters`）：该迁移从未进入提交、残留对象已不存在、SQL 无法复原；未清库、未改 `_prisma_migrations`。重建测试库需单独批准。
13. 隐藏附页三处边界：原始 AC-5 解释为书内中性提示，**没有**独立定时提醒服务；附页媒体的 Web 完整渲染 / 编辑 UI 不在票据范围（API 授权已验证）；未绑定即弃用的附页行不可读、无副作用，留待孤儿扫描。
14. 世界来信真实内容库尚无人工批准作品；功能验收通过不等于内容已获授权。`content/literature/` 只有虚构示例。
15. RELEASE-01 未把 403 写进 OpenAPI（复用统一错误契约）；若未来要生成专门错误类型，需走 DTO → 导出 → 生成客户端流程。

## 7. 文档巡检记录

- 2026-11-13：首次纯文档巡检（修正过期陈述、删除已完成任务的评估稿与空归档文件、补代码位置速查）。
- 2026-11-23：本次巡检（见 §0）。后续若再发现文档与代码漂移，优先修正事实源（`specs/`、`docs/architecture.md`、`README.md`），不要在文档里追加任务流水账。

# 当前开发任务

状态：**已完成**（`ROLES-P1-09`，2026-12-19）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 本轮任务：ROLES-P1-09 兴趣话题与语言词表动态配置（DONE，2026-12-19）

- 票据来源：`tasks/roles-p1/09-dynamic-taxonomy-config.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`A-07`、`A-05`、`U-03`）
- 授权范围与验收条件：
  1. 数据模型与预置迁移：新增 `PlatformTaxonomy` 与 `PlatformTaxonomyAudit` 表（显式迁移含只追加触发器与幂等预置既有 27 个话题、12 种语言）；`pnpm verify:migrations` 重放通过。
  2. 词表服务与软停用兼容：新建 `TaxonomyModule`（公开只读 `GET /api/v1/taxonomy`；管理台 `@UseGuards(AdminAuthGuard)` `GET/POST /api/v1/admin/taxonomy`、`PATCH /api/v1/admin/taxonomy/:id`，同事务写不可篡改 `PlatformTaxonomyAudit` 并打通 `A-05` `GET /api/v1/admin/audit/taxonomy` 检索）；`ProfileService` 改读动态有效词表校验新增选择（事务内 `users FOR UPDATE` + 词表 `FOR SHARE` 串行化防并发回写），同时兼容老用户已选软停用词条的回显与保留；C 端调用写接口被拒绝。
  3. 前端管理面板与动态加载：在 `AdminShell` 下新增词表配置面板（`/admin/taxonomy`，0 新增 CSS）；更新 `OnboardingView.vue`、`EncounterPreferencesForm.vue`、`TopicTagPicker.vue` 与 `EncountersView.vue`（标签显示与原值回退）从 `/api/v1/taxonomy` 动态加载启用项并平滑回显历史已停用词条；更新 `AdminAuditView.vue` 渲染真实词表审计记录；严格遵守 `scripts/check-web-bundle.mjs` 体积预算（entry ≤ 160 / JS ≤ 960 / CSS ≤ 120 KB，CSS 余量 1.0 KB）。

### 本轮实测（2026-12-19，Review 整改后全量 11 步门禁 + 迁移重放 PASS）

- 全量门禁：`VERIFY_TASK=ROLES-P1-09 E2E_TASK=ROLES-P1-09 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` → **11/11 PASS**（5m46s，证据目录：`artifacts/verification/ROLES-P1-09/verify/2026-12-19T02-28-09-978Z`）：
  - `lint` PASS（4.1s）、`typecheck` PASS（3.4s）、`build` PASS（8.3s）、`check:web-bundle` PASS（0.1s：`entry 140.3 KB / 160 KB；JS 945.6 KB / 960 KB；CSS 119 KB / 120 KB`，82 个 JS / 39 个 CSS，CSS 净增 `0.0 KB`）、`check:web-css` PASS（0.1s，0 泄漏）。
  - `test:unit` PASS（8.4s：API 79 文件 / 589 用例 + Web 64 文件 / 563 用例）。
  - `test:integration` PASS（130.1s：82 文件 / 634 用例，含 `taxonomy.spec.ts` JSON DTO 负例、末尾排序钳位与并发 `PATCH /api/v1/profile/me` 串行化用例）。
  - `test:contract` PASS（0.8s：124 条 OpenAPI 路径与 `packages/api-client/src/generated.ts` 一致，含 `TaxonomyAuditSnapshotDto` / `AdminTaxonomyItemDto` / `DeprecatedTaxonomyDto` 及管理端 3 个端点精确响应 schema 断言）。
  - `test:architecture` PASS（0.1s，6 项；160 Web / 386 API / 19 shared UI / 2 api-client）。
  - `test:e2e` PASS（186.5s：100 passed，含去顺序依赖与唯一后缀改造后的 `tests/e2e/admin-taxonomy.spec.ts` 与 `tests/e2e/admin-audit.spec.ts`）。
  - `test:smoke` PASS（4.2s：31 项）。
- 迁移重放：`pnpm verify:migrations` → **PASS**（59 / 59 迁移全量重放、0 schema diff、双条手写 partial unique index 与 CHECK 约束完好、备份恢复 0 mismatch，证据：`artifacts/verification/MEM2-12/migration/2026-12-19T02-34-23-235Z`）。
- 测试聚焦检查：`pnpm check:test-focus` → **PASS**（292 文件，0 `skip`/`only`/`todo`）。
- 未执行：`pnpm test:visual`（按规范属手动视觉基线，未运行）。

---

## 最近完成任务：ROLES-P1-08 脱敏运行态势与慢邮时效统计看板（DONE，2026-12-19）

- 票据来源：`tasks/roles-p1/08-admin-operational-metrics-dashboard.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`A-06`）、`docs/proposal_roles_final.md`（`A-06`）
- 授权范围与验收条件：
  1. 离线聚合模型与 Worker：`schema.prisma` 新增 `DailyOperationalMetric`、`CityDeliveryBucketSnapshot` 快照表及显式迁移（`pnpm verify:migrations` 重放通过）；在 `apps/api/src/worker/main.ts` 增加小时级 / T+1 聚合任务定时刷新指标，严禁读取文本正文或按邮箱分组（不在 `run-delivery-once.ts` 触发）。
  2. 看板接口与小样本防差分归并：新建 `AdminMetricsModule` 与 `AdminMetricsController`（`@Controller('admin/metrics')` `@UseGuards(AdminAuthGuard)`：`GET /api/v1/admin/metrics/overview`、`GET /api/v1/admin/metrics/delivery-distribution`），严格只读快照表（`RepeatableRead` 单事务读取；即时发信或下架不引起实时跳变），实现小样本 `< 5` 归并与互补抑制（防比率反推、防总用户/城市/跨端点明信片减法反推、防上下界卡死）及 `pg_advisory_xact_lock` 并发写锁。
  3. 轻量看板视图：`apps/web/src/features/admin/views/AdminDashboardView.vue`（`/admin/dashboard`，置于 `AdminShell` 懒加载，0 新增 CSS）使用轻量纯 SVG 展示指标并按 `ov.metricDate` 锚定分布查询，严格遵守 `scripts/check-web-bundle.mjs` 体积预算（entry ≤ 160 / JS ≤ 960 / CSS ≤ 120 KB；2026-12-19 经用户批准将 JS 预算由 930 上调至 960 KB，entry 与 CSS 保持不变）。

### 本轮实测（2026-12-19，Review 整改后全量 11 步门禁 + 迁移重放 PASS）

- 全量门禁：`VERIFY_TASK=ROLES-P1-08 E2E_TASK=ROLES-P1-08 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` → **11/11 PASS**（5m31s，证据目录：`artifacts/verification/ROLES-P1-08/verify/2026-12-19T01-10-29-446Z`）：
  - `lint` PASS（4.1s）、`typecheck` PASS（3.4s）、`build` PASS（8.2s）、`check:web-bundle` PASS（0.1s：`entry 139.8 KB / 160 KB；JS 933.8 KB / 960 KB；CSS 119 KB / 120 KB`，81 JS / 39 CSS）、`check:web-css` PASS（0.1s，0 泄漏）。
  - `test:unit` PASS（8.2s：API 78 文件 / 583 用例 + Web 63 文件 / 551 用例）。
  - `test:integration` PASS（125.5s：81 文件 / 631 用例，含 `admin-metrics.spec.ts`）。
  - `test:contract` PASS（0.8s：121 条 OpenAPI 路径与 `packages/api-client/src/generated.ts` 一致，全部 15 个看板相关 DTO 无敏感字段）。
  - `test:architecture` PASS（0.1s，6 项；159 Web / 376 API / 19 shared UI / 2 api-client）。
  - `test:e2e` PASS（176.6s：99 passed，含 `tests/e2e/admin-dashboard.spec.ts`）。
  - `test:smoke` PASS（4.1s：31 项）。
- 迁移重放：`pnpm verify:migrations` → **PASS**（58 / 58 迁移全量重放、0 schema diff、双表与两条手写 partial unique index 完好、备份恢复 0 mismatch，证据：`artifacts/verification/MEM2-12/migration/2026-12-19T01-16-22-842Z`）。
- 测试聚焦检查：`pnpm check:test-focus` → **PASS**（288 文件，0 `skip`/`only`/`todo`）。
- 未执行：`pnpm test:visual`（按规范属手动视觉基线，未运行）。

---

## 0. 最近完成任务：ROLES-P1-07 同目标未决举报聚合分诊与批量裁决（DONE，2026-12-19）

- 票据来源：`tasks/roles-p1/07-report-batch-triage.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`A-03` P1 聚合分诊增强、`U-19`）
- 授权范围与验收条件：
  1. 规范依据：`docs/roles_dev_spec.md`（`A-03` P1 聚合分诊增强、`U-19`）。
  2. 聚合查询与批量裁决端点：`ReportsModerationController`（`AdminAuthGuard`）扩展 `GET /api/v1/moderation/reports` 支持可选 `grouped=true` 返回按 `(targetType, targetId)` 聚合的未决举报计数与批次摘要；新增 `POST /api/v1/moderation/reports/batch-decision` 在单一事务内原子裁决同目标所有 `OPEN` 举报、复用既有动作生效与审计规则并向每位举报人异步写 `REPORT_RESOLVED` 通知。
  3. 前端分组分诊 UI：更新 `ReportsView.vue` 支持展示聚合折叠徽章与同目标批量裁决操作（仍维持私人明信片证据单条按举报 ID 查阅与 30 天过期防线）；`VERIFY_TASK=ROLES-P1-07 E2E_TASK=ROLES-P1-07 pnpm verify` 11/11 PASS 且构建体积在预算内。

### 本轮实测（2026-12-19，Review 整改后全量 11 步门禁 PASS）

- 全量门禁：`VERIFY_TASK=ROLES-P1-07 E2E_TASK=ROLES-P1-07 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` → **11/11 PASS**（5m28s，证据目录：`artifacts/verification/ROLES-P1-07/verify/2026-12-18T20-35-32-466Z`）：
  - `lint` PASS（4.0s）、`typecheck` PASS（3.4s）、`build` PASS（8.1s）、`check:web-bundle` PASS（0.1s：`entry 139.4 KB / 160 KB；JS 926.1 KB / 930 KB；CSS 119 KB / 120 KB`，80 JS / 39 CSS）、`check:web-css` PASS（0.1s，0 泄漏）。
  - `test:unit` PASS（8.2s：API 77 文件 / 573 用例 + Web 62 文件 / 546 用例）。
  - `test:integration` PASS（122.9s：80 文件 / 628 用例，含 `report-batch-triage.spec.ts`）。
  - `test:contract` PASS（0.8s：119 条 OpenAPI 路径与 `packages/api-client/src/generated.ts` 一致）。
  - `test:architecture` PASS（0.1s，6 项）、`test:e2e` PASS（176.4s：97 passed，含 `ROLES-P1-07` 聚合分诊与批量裁决用例）、`test:smoke` PASS（4.0s：31 项）。
- 测试聚焦检查：`pnpm check:test-focus` → **PASS**（284 文件，0 `skip`/`only`/`todo`）。
- 未执行：`pnpm test:visual`（按规范属手动视觉基线，未运行）；未触及 Prisma 迁移。

---

## 0. 最近完成任务：ROLES-P1-06 私人手记与年度书册脱敏静态归档导出（DONE，2026-12-19）

- 票据来源：`tasks/roles-p1/06-memories-sanitized-archive-export.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`U-18`、`U-15`、`U-16`、`A-03`）
- 授权范围与验收条件：
  1. 规范依据：`docs/roles_dev_spec.md`（`U-18`、`U-15`、`U-16`、`A-03`）。
  2. 私人手记与书册终态导出：`MemoriesController`（`UserAuthGuard`，仅限 `ownerId === user.id`）新增 `GET /api/v1/memories/personal/export`；`NotebookVolumesController`（`UserAuthGuard` + `SharedSpaceAccess`，非成员统一 `404`、匿名与管理员 `401`）新增 `GET /api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/export`，仅允许 `SEALED`、`FROZEN_UNSEALED` 与 `CLOSED_UNSEALED`（含因单向封锁降级）终态导出（`OPEN`/`GRACE` 未终态返回 `409 ANNUAL_VOLUME_CONFLICT`）。
  3. 强制实时回表复检与脱敏（无导出缓存）：两导出端点显式声明 `Cache-Control: no-store`，每次实时回表复检珍藏明信片最新 `Postcard.status`（`PostcardReader.resolveTreasured` 对齐 `canTreasurePostcard`），彻底剥离草稿、对方已撤回书页原文、未到 `unlockAt` / 已撤销 / 越截止点（含 `SEALED` 叠加结束或封锁）`NotebookSurprise` 载荷、`RESTRICTED` 珍藏正文与日期及媒体 `mediaId` / 私密路径，并清洗单行 Markdown 字段。
  4. 前端导出入口：在 `PersonalNotesView.vue` 与 `NotebookPrintSheet.vue`（含空终态书册 `NotebookReader.vue` 入口放行）新增「导出脱敏归档」按钮（0 新增 CSS）；`VERIFY_TASK=ROLES-P1-06 E2E_TASK=ROLES-P1-06 pnpm verify` 11/11 PASS 且构建体积在预算内。

### 本轮实测（2026-12-19，Review 整改后全量 11 步门禁 PASS）

- 全量门禁：`VERIFY_TASK=ROLES-P1-06 E2E_TASK=ROLES-P1-06 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` → **11/11 PASS**（5m41s，证据目录：`artifacts/verification/ROLES-P1-06/verify/2026-12-18T16-55-39-122Z`）：
  - `lint` PASS（3.7s）、`typecheck` PASS（3.2s）、`build` PASS（8.1s）、`check:web-bundle` PASS（0.1s：`entry 139.3 KB / 160 KB；JS 916.7 KB / 930 KB；CSS 119 KB / 120 KB`，80 JS / 39 CSS）、`check:web-css` PASS（0.1s，0 泄漏）。
  - `test:unit` PASS（8.0s：API 77 文件 / 572 用例 + Web 61 文件 / 541 用例）。
  - `test:integration` PASS（136.1s：79 文件 / 620 用例，含 `memories-archive-export.spec.ts`）。
  - `test:contract` PASS（0.8s：118 条 OpenAPI 路径，`packages/api-client/src/generated.ts` 一致且导出敏感字段白名单通过）。
  - `test:architecture` PASS（0.1s）、`test:e2e` PASS（176.0s：96 / 96 默认回归用例，含 `memories-archive-export.spec.ts`）、`test:smoke` PASS（4.6s：31 / 31）。
- 测试聚焦检查：`pnpm check:test-focus` → **PASS**（282 文件，0 `skip`/`only`/`todo`）。
- 未执行：`pnpm test:visual`（按规范属手动视觉基线，未运行）；未触及 Prisma 迁移。

---

## 0. 最近完成任务：ROLES-P1-05 隐藏附页到期中性唤醒与合册确认核对清单（DONE，2026-12-18）

- 票据来源：`tasks/roles-p1/05-surprise-unlock-wake-and-seal-checklist.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`U-17`、`U-19`、`U-16`）
- 授权范围与验收条件：
  1. 规范依据：`docs/roles_dev_spec.md`（`U-17`、`U-19`、`U-16`）。
  2. 数据模型与迁移：为 `NotificationKind` 追加 `NOTEBOOK_SURPRISE_UNLOCKED`、为 `NotificationTargetType` 追加 `NOTEBOOK_ENTRY`，在 `NotebookSurprise` 新增可空防重标记 `notified_at TIMESTAMPTZ(3)`；`pnpm verify:migrations` 重放通过。
  3. Worker 到期唤醒与确认失效联动：在 `apps/api/src/worker/main.ts` 增加 `syncUnlockedSurprises`（调用 `NotebookSurpriseReader` 检查 `unlockAt <= now`、`revokedAt IS NULL`、对应书页 `PUBLISHED` 且未撤回、书房未结束且无封锁），仅向接收方写不含 `payloadJson` 正文/附件名/暗示文字的中性通知；若书册存在未决单方合册确认，同步清除该确认并触发双方 `VOLUME_SEAL_INVALIDATED` 提醒。
  4. 合册确认核对清单：`AnnualVolumeDetailDto.seal` 新增只读 `manifestSummary`（仅计入已发布书页数、非 `RESTRICTED` 珍藏引用数与已到期附页数及季度分布，严禁计入/泄露对方 `DRAFT` 或未到期附页存在性）；更新 `NotebookBindingDeck.vue` 渲染清单与提示、更新 `NotificationsView.vue` / 通知映射支持跳转 `/memories/notebooks/:spaceId?entry=:entryId`；全量 `pnpm verify` 11/11 PASS。

### 本轮实测（2026-12-18，Review 整改后全量 11 步门禁 + 迁移重放 PASS）

- 全量门禁：`VERIFY_TASK=ROLES-P1-05 E2E_TASK=ROLES-P1-05 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` → **11/11 PASS**（证据目录：`artifacts/verification/ROLES-P1-05/verify/2026-12-18T16-07-33-294Z`）：
  - `lint` PASS（6.6s）、`typecheck` PASS（6.9s）、`build` PASS（12.6s）、`check:web-bundle` PASS（0.1s：`entry 139.2 KB / 160 KB；JS 913 KB / 930 KB；CSS 119 KB / 120 KB`，80 JS / 39 CSS）、`check:web-css` PASS（0.1s，0 泄漏）。
  - `test:unit` PASS（16.3s：API 76 文件 / 567 用例 + Web 60 文件 / 538 用例）。
  - `test:integration` PASS（153.6s：78 文件 / 617 用例，含 `notebook-surprise-wake-and-checklist.spec.ts`）。
  - `test:contract` PASS（0.8s：116 条 OpenAPI 路径，`packages/api-client/src/generated.ts` 一致且契约字段白名单通过）。
  - `test:architecture` PASS（0.1s）、`test:e2e` PASS（169.6s：95 / 95 默认回归用例，含 `notebook-surprises.spec.ts`）、`test:smoke` PASS（4.6s：31 / 31）。
- 迁移重放：`pnpm verify:migrations` → **PASS**（57 / 57 迁移全量重放、0 schema diff、两条 hand-written partial unique index 与备份恢复 md5 校验 0 mismatch；证据目录：`artifacts/verification/MEM2-12/migration/2026-12-18T16-14-12-443Z`）。
- 未执行：`pnpm test:visual`（按规范属手动视觉基线，未运行）。

---

## 0. 最近完成任务：ROLES-P1-04 世界来信离线静态相似推荐与心境/文体筛选（DONE，2026-12-18）

- 票据来源：`tasks/roles-p1/04-literature-offline-static-similarity.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`U-10`、`A-04`、第三章 §2）
- 授权范围与验收条件：
  1. 规范依据：`docs/roles_dev_spec.md`（`U-10`、`A-04`、第三章 §2）。
  2. 离线静态相似推荐与零线上调用：`LiteraturePublicController` 强化 `GET /api/v1/literature` 按 `mood` / `form` 精准过滤，新增 `GET /api/v1/literature/:workId/similar`（允许匿名与登录访问，基于 `static_embedding` `<=>` 余弦距离或 `mood` / `form` 回退返回至多 4 篇公开相似作品）；严禁调用任何线上 Embedding API 或个人向量。
  3. 实时有效授权隔离：相似查询、列表与详情统一内联校验当前有效 `LiteraryPublicGrant`（未撤销且未过期）；已下架作品（`A-04`）立即在相似推荐中被过滤、访问详情返回 `404`，每日期刊周期不受影响。
  4. 前端文学档案与详情关联卡：更新 `LiteratureDetailView.vue` 底部展示「相似心境 · 关联阅读」卡片区；聚焦 `LiteratureArchiveView.vue` 心境与文体筛选交互；`VERIFY_TASK=ROLES-P1-04 E2E_TASK=ROLES-P1-04 pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内。

### 本轮实测（2026-12-18，Review 整改后全量 11 步门禁 PASS）

- 实现与 Review 整改：
  - ① 离线相似领域规则与端点：新增 `apps/api/src/modules/literature/domain/literature-similarity.ts`（`mergeSimilarCandidates`）、`LITERATURE_HTML_TAG_REGEX_SOURCE` 同源正则常量、`LiteratureSimilarQueryDto` / `LiteratureSimilarListDto`、`LiteraturePublicController.similar`（`@Get(':workId/similar')`）、`LiteraturePublicService.similar` 与 `LiteraturePublicRepository.findSimilarByStaticVector` / `findSimilarByTags`；`listPublic` 与 `findPublicDetail` 补齐 `currentOf: { isNot: null }` 当前版本约束。
  - ② 前端档案筛选与详情关联卡：更新 `apps/web/src/features/literature/options.ts`（`readValidForm`）、`LiteratureArchiveView.vue`（`<select>` 草稿态与已生效态 `appliedForm`/`appliedMood` 分离、文体/心境快捷按钮组、防重复请求与 `route.query` 同步，0 新增 CSS）与 `LiteratureDetailView.vue`（底部「相似心境 · 关联阅读」区、`watch(workId)` 与空 `workId` / 路由名守卫、独立失败重试与 `StoryWindow` key 重置）；同步 `packages/api-client`、`apps/web/src/shared/api/client.ts` 与 `tests/contract/check-contract.ts`（116 路径）。
  - ③ 测试覆盖：新增 API 单测 `literature-similarity.spec.ts`、API 集成测试 `literature-similar.spec.ts`（含真实 36 篇种子库与 `A-04` 下架联动、独立零向量 `NaN` 过滤、标签破平局与筛选分页）、Web 单测 `literature-similar-and-archive.spec.ts`、更新 `seed-literature-e2e.mjs` 与 `tests/e2e/literature.spec.ts` `ROLES-P1-04` 用例。
- 主会话全量 11 步门禁 `VERIFY_TASK=ROLES-P1-04 E2E_TASK=ROLES-P1-04 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify`（`BypassSandbox: true`）→ **11/11 全部 PASS（exit 0，5m26s）**：
  - 证据目录：`artifacts/verification/ROLES-P1-04/verify/2026-12-18T12-48-33-913Z`；
  - `lint` PASS（3.9s）、`typecheck` PASS（3.2s）、`build` PASS（7.9s）、`check:web-css` PASS（0.1s）；
  - `check:web-bundle` PASS（0.1s）：entry **139.2 / 160 KB**、JS **911.2 / 930 KB**、CSS **119 / 120 KB**（80 JS / 39 CSS）；
  - `test:unit` PASS（7.8s）：API **76 文件 / 566 用例** + Web **60 文件 / 535 用例**；
  - `test:integration` PASS（129.8s）：**77 文件 / 614 用例**；
  - `test:contract` PASS（0.8s，**116** 条路径）、`test:architecture` PASS（0.1s，6 项）；
  - `test:e2e` PASS（167.6s，**94 passed**）、`test:smoke` PASS（4.7s，**31 项**）。
- 未执行：`pnpm test:visual`（详情页新增底部关联卡与档案快捷按钮，未改既有视觉基线截图）。

### 此前最近完成：ROLES-P1-03 城市故事投稿前本地隐私风险预检（DONE，2026-12-18）

- 票据来源：`tasks/roles-p1/03-story-local-privacy-precheck.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`U-09`、`A-02`）
- 本轮主会话全量 11 步门禁 `VERIFY_TASK=ROLES-P1-03 E2E_TASK=ROLES-P1-03 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify`（`BypassSandbox: true`）→ **11/11 全部 PASS（exit 0，5m25s）**，证据目录 `artifacts/verification/ROLES-P1-03/verify/2026-12-18T11-49-04-201Z`，构建体积 entry **139.1 / 160 KB**、JS **907 / 930 KB**、CSS **118.9 / 120 KB**。

### 此前完成：ROLES-P1-02 世界记忆地图与文学档案多维联动导览（DONE，2026-12-18）

- 票据来源：`tasks/roles-p1/02-map-and-literature-cross-navigation.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`G-04`、`G-01`）
- 本轮主会话全量 11 步门禁 `VERIFY_TASK=ROLES-P1-02 E2E_TASK=ROLES-P1-02 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify`（`BypassSandbox: true`）→ **11/11 全部 PASS（exit 0，5m23s）**，证据目录 `artifacts/verification/ROLES-P1-02/verify/2026-12-18T10-30-39-534Z`，构建体积 entry **139 / 160 KB**、JS **903.3 / 930 KB**、CSS **118.9 / 120 KB**。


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
5. 体积余量控制：预算 entry 160 / JS 960 / CSS 120 KB（2026-12-18 经用户批准上调 JS 900 → 930 KB；2026-12-19 经用户批准为 `/admin/dashboard` 与后续 `ROLES-P1-09` 上调 JS 930 → 960 KB，entry 与 CSS 保持不变），最新实测（ROLES-P1-08，2026-12-19）**139.8 / 933.8 / 119 KB**（JS 约 26.2 KB、CSS 约 1.0 KB 余量）。最大分片是 Tiptap 运行时（约 303 KB）；下一次前端改动需留意 CSS 约 1.0 KB 余量并先实测增量。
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

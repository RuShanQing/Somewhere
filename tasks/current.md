# 当前开发任务

状态：**无进行中任务**（最近完成 `ROLES-P0-10`，2026-12-07）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 0. 最近完成任务：ROLES-P0-10 举报追踪、封锁全链路防探测编排与受限处置一致性（DONE，2026-12-07）

- 票据来源：`tasks/roles-p0/10-report-tracking-block-orchestration-and-restriction-consistency.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`U-20`、`A-03` P0 核心部分、第三章 §3）
- 授权范围与验收条件：
  1. 我的举报状态追踪：`SafetyController` 新增 `GET /api/v1/safety/reports/mine`（仅返回本人 `id / targetType / reason / status / resolutionAction / createdAt / resolvedAt`，不返回私人证据正文或操作管理员），修正 `SafetyController` 支持 `STORY` 与 `POSTCARD` 的 Swagger 描述（同步对齐 `ReportsModerationController` 描述）；`SettingsView.vue` 新增「我提交的举报」只读状态列表（不触及 CSS 预算）。
  2. 单向封锁全链路编排与验证：`SafetyService.block` 联动取消发起方待回应邀请（`PASS3-03B`）与清理未决书房单方合册确认（`09`，无环叶子模块 + 锁序一致，严禁向被封锁方泄露原因或发 `VOLUME_SEAL_INVALIDATED`）；全链路集成 + E2E 验证单向封锁在写寄（`U-04`）、在途抑止（`U-05`）、邀约隐匿/即撤（`U-11`）、共途伪装停泊（`U-12`）与书房降级 `CLOSED_UNSEALED`（`U-16`）上均呈中性防探测降级态。
  3. `A-03` P0 举报裁决与全视图一致性：`ReportsModerationController` 确认使用 `@UseGuards(AdminAuthGuard, AdminRolesGuard)`；`ReportService.decide` 裁决后触发 `REPORT_RESOLVED` 通知举报人，且 `RESTRICT_POSTCARD` 严格写入随机延迟脱敏 `POSTCARD_RESTRICTED` 通知；端到端验证 `RESTRICT_POSTCARD` 后档案占位（`U-06`）、日记隐藏且不重配（`U-14`）、书房合册前排除与合册后占位（`U-16`），以及私人证据 30 天过期返回 `410` 与 `report_evidence_access` 只追加审计递增记录。
  4. 范围守门：不实现 P1 同目标聚合分诊（`grouped=true` / `batch-decision`），不新增数据库迁移。OpenAPI 与客户端类型同步，Web 构建体积继续满足 `entry <= 160 KB`、`JS <= 900 KB`、`CSS <= 120 KB`，全量 `VERIFY_TASK=ROLES-P0-10 E2E_TASK=ROLES-P0-10 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS。

### 本轮实测（2026-12-07，Code Review 收口与 E2E 正文去重后全量 11 步门禁 PASS）

- Review 收口清单：
  - ① 原 863 行集成 spec 拆分为 `safety-report-tracking-and-block-orchestration.spec.ts`（500 行 / 6 用例，含反向封锁对称清理 + 不误取消发起方 `PENDING` 邀请、重复封锁幂等 + `GRACE` 解封后确认不复活断言）与 `moderation-restriction-consistency.spec.ts`（319 行 / 4 用例），公共夹具 `safety-report-fixtures.ts`（252 行），原文件已删除；`specs/12` 与 `docs/roles_dev_spec.md` 已同步文件名。
  - ② `tests/e2e/reports.spec.ts` 新增用例操作前显式点击 `.admin-queue-item`（按故事标题与「追踪读者」定位）防串扰。
  - ③ `VolumeSealRepository.deleteUnsealedConfirmationsBetweenUsers` 收敛为单条 `SELECT ... ORDER BY "id" ASC FOR UPDATE` 后条件删除 `sealedAt: null` 确认票。
  - ④ `ReportRepository.listByReporter` 增加 7 列白名单 `select` 投影（`MyReportRow`）；Swagger 与 `specs/12` SAFETY-13.1 注明默认最多返回最近 50 条（OpenAPI 与客户端已重新导出）。
  - ⑤ `SettingsMyReportsCard.vue` 的 `RESOLUTION_LABELS` 收紧为 `Record<NonNullable<MyReport['resolutionAction']>, string>`（0 B 新增 scoped CSS）；`settings-my-reports.spec.ts` 补 `REMOVE_STORY`（「下架故事」）断言。
- 主会话全量 11 步门禁 `VERIFY_TASK=ROLES-P0-10 E2E_TASK=ROLES-P0-10 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify`（`BypassSandbox: true`，零数据库迁移）→ **11/11 全部 PASS（exit 0）**：
  - 证据目录：`artifacts/verification/ROLES-P0-10/verify/2026-12-06T17-07-27-601Z`（修复 `tests/e2e/reports.spec.ts` 新增用例复用 `STORY_BODY` 导致与 `stories.spec.ts` 相似推荐文本碰撞问题后全绿）；
  - `lint` PASS（3.8s，0 warnings）、`typecheck` PASS（3.3s，4 包）、`build` PASS（7.9s）、`check:web-css` PASS（0.1s）；
  - `check:web-bundle` PASS（0.1s）：entry **137.6 / 160 KB**、JS **877.6 / 900 KB**、CSS **118.8 / 120 KB**（77 JS / 39 CSS，CSS 零增长）；
  - `test:unit` PASS（8.5s）：API **72 文件 / 541 用例** + Web **54 文件 / 465 用例**；
  - `test:integration` PASS（114.6s）：**73 文件 / 586 用例**；
  - `test:contract` PASS（0.8s，104 条路径与生成客户端一致）、`test:architecture` PASS（0.1s，6 项）；
  - `test:e2e` PASS（162.2s，**86 passed**）、`test:smoke` PASS（4.1s，**31 项**）；
  - 另有前置收口轮 `pnpm check:test-focus` PASS（261 文件，0 禁用标记）。
- 未执行：`pnpm test:visual`、`pnpm verify:migrations`（本轮零迁移且未调整全局视觉基线）。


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

# 当前开发任务

状态：**ROLES-P0-05 全量门禁已交付（DONE，11/11 PASS）**（2026-12-06）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 0. 本次任务：ROLES-P0-05 受限交互登录引导回跳与内容失效统一降级

- 票据来源：`tasks/roles-p0/05-guest-redirect-and-unified-degradation.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`G-02`、`G-01`）
- 授权范围与验收条件：
  1. 登录引导与意图回跳：`LoginView.vue`、`RegisterView.vue` 与 `OnboardingView.vue` 保留并透传经 `apps/web/src/app/redirect.ts` `safeRedirectTarget` / `safeAuthIntent` 白名单校验的安全回跳路径与 `intent` 参数（`invite | report`），防开放重定向；完成认证 + 引导后自动回到目标页并展开对应交互面板（`StoryDetailView.vue`）。
  2. 抗探测失效统一降级：校验 `StoriesController`、`DiscoveryController` 与 `LiteraturePublicController` 对不存在、未过审、已撤回与已下架资源返回完全一致的 `404` 状态码与 JSON 结构（含非法 UUID v4）；抽取共用失效降级组件 `ContentUnavailableState.vue` 供 `StoryDetailView.vue`、`MapCityView.vue` 与 `LiteratureDetailView.vue`（及 `InviteView.vue` 404 分支）复用，仅展示固定根路径入口 `/discover` 或 `/discover/literature/archive`（绝不动态拼接历史城市 `/discover/map/:cityId` 或泄露撤回/审核原因/作者身份）。
  3. 残留旧文案清理：清理 `apps/web/src/app/navigation.ts` 简介中的「善意接力」与 `apps/web/src/features/post-office/views/ComposeView.vue` 空收件人引导中的「公开信与主动探索」，统一转向现有有效发现入口（城市故事 / 相遇推荐）。
  4. 按用户批准将 `scripts/check-web-bundle.mjs` 前端 JS 总预算从 `860 KB` 上调至 `900 KB`（`entry 160 KB`、`CSS 120 KB` 保持不变），完成全量 `VERIFY_TASK=ROLES-P0-05 E2E_TASK=ROLES-P0-05 pnpm verify` 11/11 PASS、`pnpm check:test-focus` 通过且实测构建体积保持在预算内。

### 本轮实测（2026-12-06，全量门禁 DONE）

- 全量门禁 PASS：`VERIFY_TASK=ROLES-P0-05 E2E_TASK=ROLES-P0-05 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` **11/11 PASS（exit 0）**：
  - `lint`（3.5s）/ `typecheck`（2.9s）/ `build`（7.6s）/ `check:web-css`（0.1s）/ `test:architecture`（6 项，150 Web / 332 API / 19 共享 UI / 2 api-client 文件，0.1s）均 PASS；
  - `check:web-bundle` PASS（0.1s）：**entry 137.2 / JS 859.9 / CSS 118.8 KB**（预算 **160 / 900 / 120 KB**，75 JS / 39 CSS；按用户批准仅上调 JS 总预算 860 → 900 KB，JS 余量 ~40.1 KB、CSS 余量 ~1.2 KB）；
  - `test:unit` PASS（7.0s）：API 70 文件 / 501 用例、Web 50 文件 / 424 用例（含新增 `guest-intent-and-unavailable.spec.ts` 20 例与 `redirect.spec.ts` 27 例）；
  - `test:integration` PASS（98.9s）：64 文件 / 532 用例（含 `stories.spec.ts`、`literature-public.spec.ts` 抗探测一致 404 用例与 `discovery.spec.ts` 计数扣减用例）；
  - `test:contract` PASS（0.7s）：104 条路径与 Cookie 安全方案已验证，与 `packages/api-client/src/generated.ts` 一致；
  - `test:e2e` PASS（164.2s）：84 passed（含同步更新文案断言的 `ol-01-onboarding.spec.ts` 与 `literature.spec.ts`）；
  - `test:smoke` PASS（4.0s）：31 项全通。
  - 证据：`artifacts/verification/ROLES-P0-05/verify/2026-12-06T05-07-21-526Z/summary.json`（先前快测轮次另含 `pnpm check:test-focus` 244 文件 PASS）。
- 未执行：`pnpm test:visual`（手动视觉基线不进 `pnpm verify`）。
- 遗留：CSS 余量仍较紧（约 1.2 KB），后续前端改动须继续避免新增不必要 `<style scoped>`；`StoryDetailView` `intent=invite|report` 端到端跳转当前主要通过 Web 单元/路由测试（`guest-intent-and-unavailable.spec.ts`）验证，E2E 未单独新增 `intent=report` 用例。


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

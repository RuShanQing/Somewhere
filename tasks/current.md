# 当前开发任务

状态：**无进行中任务**（最近完成 `ROLES-P1-03`，2026-12-18）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 0. 最近完成任务：ROLES-P1-03 城市故事投稿前本地隐私风险预检（DONE，2026-12-18）

- 票据来源：`tasks/roles-p1/03-story-local-privacy-precheck.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`U-09`、`A-02`）
- 授权范围与验收条件：
  1. 规范依据：`docs/roles_dev_spec.md`（`U-09`、`A-02`）。
  2. 纯本地预检领域规则：在 `apps/api/src/modules/story/domain/privacy-precheck.ts` 实现纯确定性本地规则（正则 + 词典/上下文规则识别手机号、固话、微信号/QQ、邮箱、身份证号及门牌号/小区楼栋等细粒度地址，精确排除纯城市名与普通年份/日期），仅输出脱敏风险类别与字符区间提示，**零外网 HTTP/Embedding 请求**。
  3. 端点与审计快照整合：`StoryActionsController`（`UserAuthGuard`，仅作者本人草稿/驳回）新增 `POST /api/v1/stories/:id/privacy-check`；并在 `submitOwned` 行锁事务内将命中的脱敏类别写入 `Story.privacyFlags` 供后台 `A-02` 展示；检测出风险不硬阻断保存或提交。
  4. 前端非阻断提醒卡与验证：更新 `StoryWriteView.vue` 在提交审核前触发预检并展示非阻断风险提醒卡片（提供「返回修改」与「确认无误并提交」）；在冻结测试集单测、集成测试与 E2E 中验证零外网调用及检出/不误报边界；`VERIFY_TASK=ROLES-P1-03 E2E_TASK=ROLES-P1-03 pnpm verify` 11/11 PASS 且构建体积在预算内。

### 本轮实测（2026-12-18，Review 整改后全量 11 步门禁 PASS）

- 实现与 Review 整改：
  - ① 领域规则与端点：新增 `apps/api/src/modules/story/domain/privacy-precheck.ts`（支持 1:1 全角归一化与 Unicode 码点区间、前导动词裁剪、排除 49 个种子城市名与常见日期/公交地铁/日常叙事误报）；扩展 `StoryPrivacyCheckResponseDto` / `StoryPrivacyFindingDto`、`StoryActionsController.privacyCheck`、`StoryService.checkStoryPrivacy` 与 `StoryRepository.submitOwned`（行锁内写入/刷新 `privacyFlags`）。
  - ② 前端非阻断交互与契约同步：更新 `StoryWriteView.vue` 与 `apps/web/src/shared/story/status.ts`，实现「隐私预检」与提交前自动保存预检、非阻断风险提示卡（`contentRevision` 新鲜度保护、在途表单锁定、`aria-live="polite"` + 焦点引导，**0 新增 CSS 规则**）；同步 `packages/api-client`、`apps/web/src/shared/api/client.ts` 与 `tests/contract/check-contract.ts`（115 路径）。
  - ③ 测试覆盖：新增 API 单测 `story-privacy-precheck.spec.ts`、API 集成测试 `stories-privacy-precheck.spec.ts`、Web 单测 `story-privacy-precheck.spec.ts` 与黑盒 E2E `tests/e2e/stories.spec.ts` `U-09` 用例。
- 主会话全量 11 步门禁 `VERIFY_TASK=ROLES-P1-03 E2E_TASK=ROLES-P1-03 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify`（`BypassSandbox: true`）→ **11/11 全部 PASS（exit 0，5m25s）**：
  - 证据目录：`artifacts/verification/ROLES-P1-03/verify/2026-12-18T11-49-04-201Z`；
  - `lint` PASS（3.8s）、`typecheck` PASS（3.2s）、`build` PASS（7.9s）、`check:web-css` PASS（0.1s）；
  - `check:web-bundle` PASS（0.1s）：entry **139.1 / 160 KB**、JS **907 / 930 KB**、CSS **118.9 / 120 KB**（81 JS / 39 CSS，CSS 零增长）；
  - `test:unit` PASS（7.8s）：API **75 文件 / 564 用例** + Web **59 文件 / 529 用例**；
  - `test:integration` PASS（128.4s）：**76 文件 / 607 用例**；
  - `test:contract` PASS（0.8s，**115** 条路径）、`test:architecture` PASS（0.1s，6 项）；
  - `test:e2e` PASS（168.5s，**93 passed**）、`test:smoke` PASS（4.6s，**31 项**）；
  - 另有 Review 整改后 `pnpm check:test-focus` PASS（274 文件，0 禁用标记）。
- 未执行：`pnpm test:visual`（故事写作页新增非阻断预检交互，未改既有视觉基线截图）。

### 此前最近完成：ROLES-P1-02 世界记忆地图与文学档案多维联动导览（DONE，2026-12-18）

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
5. 体积余量控制：预算 entry 160 / JS 930 / CSS 120 KB（2026-12-18 经用户批准仅上调 JS 总预算 900 → 930 KB），最新实测（ROLES-P1-03，2026-12-18）**139.1 / 907 / 118.9 KB**（JS 约 23.0 KB、CSS 约 1.1 KB 余量）。最大分片是 Tiptap 运行时（约 303 KB）；下一次前端改动需特别留意 CSS 约 1.1 KB 余量并先实测增量。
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

# 当前开发任务

状态：**已完成**（`GOV-P0-01` + `artifacts/` 清理 + `GOV-P1-01`，2026-12-19）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 本轮任务：GOV-P1-01 过期产物清理、Worker 耗时日志、棘轮基线与脱敏诊断脚本（DONE，2026-12-19）

- 范围：
  1. 清理 `artifacts/verification/` 下超过 14 天的 82 个目录（释放 `9.61 GB`，保留 `MEM2-12` / `MEM2-07` / `MEM2-06` 共 `1.83 GB`）；`violet_*` 保留。
  2. `apps/api/src/worker/main.ts` 为 `refreshMetrics`、投递扫描 7 个子任务及文学轮换补充 `durationMs` 与活动/慢轮次 `worker_scan_completed` 日志；`AdminMetricsScheduler` 增加可选 `onError` 回调并由 Worker 接入错误日志；`ComposeView.vue` 两处可选回信候选探测 `.catch(() => null)` 补齐降级原因注释。
  3. 新增 `scripts/check-ratchets.mjs`、`scripts/ratchet-baseline.json` 并接入 `check:l0` / `verify`（17 步），以及零敏感信息读取的 `scripts/collect-diagnostics.mjs`（`pnpm diagnostics:collect`）。
- 实测与未执行项：详见本轮交付报告；大样本 L3 延迟脚本待后续按独立任务立项（需连接隔离 PostgreSQL 构造数据）。

### 上一阶段：GOV-P0-01 工程门禁、L1 映射、文档同步与 CI 底座（DONE，2026-12-19）

- 来源：用户确认 P0 整改项 #1、#2（`violet_*` 保留，`Kunlun_AIGC_75s/` 已由用户移除；`artifacts/verification/` 清理待单独确认）。
- 范围：
  1. `scripts/test-l1.mjs` 补齐 `admin`、`admin-audit`、`admin-metrics`、`embedding`、`taxonomy` 映射及 `--check-maps` 自检；`scripts/check-l0.mjs` 接入 `check:l1-maps`。
  2. `scripts/verify.mjs` 补接 `check:test-focus`、`check:migrations-static`、`check:e2e-hygiene`、`check:docs`、`check:l1-maps`、`check:ratchets`（共 17 步），并在 `test:e2e` 传 `SKIP_API_BUILD=1` 避免重复构建；`package.json` 的 `test:e2e` 改走 `scripts/ensure-api-dist.mjs`，新增 `hooks:install`。
  3. `scripts/check-docs-integrity.mjs` 升级预算一致性校验，覆盖 `entry` / `JS` / `CSS` 任意过期数值及 `AGENTS.md`；将 `ROLES-P1-02`～`ROLES-P1-09` 迁入 `tasks/archive/ROLES-P1-02-to-09.md`，精简 `AGENTS.md` 至 ≤8 KB，同步 `README.md`、`docs/architecture.md`、`docs/testing.md`、`docs/design.md`。
  4. 新增零依赖 `.githooks/{pre-commit,commit-msg,pre-push}` 并配置 `core.hooksPath=.githooks`；新增 `.github/workflows/ci.yml`（`static-and-unit` + `integration-e2e-smoke`），`tests/e2e/playwright.config.ts` 支持 `PLAYWRIGHT_CHANNEL=none` 供 Linux CI 使用自带 Chromium。
- 实测与未执行项：详见本轮交付报告；`pnpm verify` 未全量重跑（本轮仅改工程脚本、CI、文档与 Playwright channel 开关，未改业务代码）。

---

## 1. 历史归档索引

- 近期已完成：`ROLES-P1-02`～`ROLES-P1-09`（`tasks/archive/ROLES-P1-02-to-09.md`）、`PASS3-02`（`tasks/archive/PASS3-02.md`）、`OL-01`（`tasks/archive/OL-01.md`）、`PASS3-01`（`tasks/archive/PASS3-01.md`）；更早 `NOTEBOOK-HOME-REDESIGN`、`NOTEBOOK-BINDING`、`PASSAGES-COVER` 与 `UI-TW-03` 同见 `tasks/archive/`。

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
5. 体积余量控制：预算 entry 160 / JS 960 / CSS 120 KB（以 `scripts/check-web-bundle.mjs` 为单一来源），最新记录（`ROLES-P1-09`，见 `tasks/archive/ROLES-P1-02-to-09.md`）**140.3 / 945.6 / 119 KB**（JS 约 14.4 KB、CSS 约 1.0 KB 余量）。最大分片是 Tiptap 运行时（约 303 KB）；下一次前端改动需留意 CSS 余量并先实测增量。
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

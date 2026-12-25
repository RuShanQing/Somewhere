# 当前开发任务

状态：**无进行中任务**（最近完成：`LANDING-P2-01`，2026-12-26）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 最近完成：LANDING-P2-01 二期全站奶油羊皮纸顶栏统一、6 封面星型重绘去遮罩与阅读页衬线字体（DONE，2026-12-26）

- 用户批准范围（承接 `LANDING-P1-01` 方向 01）：
  1. **6 张 `PageHeader` 封面星型重绘并原地替换 `.webp`（合计 378 KB / 386,684 B）**：以 `dir-01-belle-epoque.jpg` 为星型参考图重绘 `venezia.webp`（53 KB，内置 `image-generator`）、`paris.webp`（95 KB）、`valley.webp`（58 KB）、`books.webp`（58 KB）、`literary-desk.webp`（59 KB）、`rhine.webp`（55 KB）（其余 5 张经用户授权使用 Yir `google/nano-banana-3` `1K 16:9` 生成，`apimart` 通道结算 `$0.0600`，批次元数据存 `artifacts/design-explore/art-landing-phase2/out/`），保留左 55% 与上 45% 干净奶油白羊皮纸留白，右 42% 与右下角水彩场景，替换旧 NGA 暗调油画。
  2. **匿名/登录外壳统一、去 `--veil` 遮罩与 390px 留白微调**：`ClientShell.vue` 全站 C 端路由（`forbidden` 除外）启用统一浅色画册外壳；`AppHeader.vue` 切换为通透奶油羊皮纸浅色顶栏（古典深蓝墨字 + 香槟金底线）；`DiscoverView.vue` 匿名态同步展示封面；`PostOfficeView.vue` 为 `.hero-city` 补浅色羊皮纸托底与深蓝文字；`PageHeader.vue` 移除 `--veil` 渐变遮罩，并在 `@media (max-width: 700px)` 调整裁切与底部内边距（`110% auto; padding: 30px 20px 186px;`，`discover` 为 `100% auto; padding-bottom: 214px;`），使 390px 下文字与右下角插画分离无遮挡。
  3. **阅读页衬线字体接入**：`PostcardDetailView.vue`、`LiteratureMarkdown.vue`、`story.css`、`DiaryDetailView.vue` 接入 `--post-serif` 自托管衬线字体。
  4. **测试、文档同步与验收**：更新 `tests/e2e/navigation.spec.ts`、`tests/e2e/visual.spec.ts`（新增 `/` 官网基线）、`tests/e2e/literature.spec.ts`、`tests/e2e/passages-acceptance.spec.ts`（封面主按钮颜色断言由旧杏色改为深蓝底奶油字）、`docs/design.md` 与 `docs/design-post-office.md`。首轮全量 `pnpm verify` **16/17 PASS**（仅上述 2 条旧主按钮颜色断言未同步，`artifacts/verification/LANDING-P2-01/verify/2026-12-25T19-08-06-443Z/`）；修正断言与 390px `PageHeader.vue` 留白微调后，`visual --update-snapshots` **11/11 PASS**，人工核验 6 张裸封面、桌面端 6 页与移动端 390px 6 页拼图，并重跑全量 `VERIFY_TASK=LANDING-P2-01 E2E_TASK=LANDING-P2-01 pnpm verify` **17/17 PASS**（`artifacts/verification/LANDING-P2-01/verify/2026-12-25T19-32-00-554Z/`，单测 572 / 集成 636 / E2E 101 / smoke 31 全部通过）。

### 上一阶段：LANDING-P1-01 一期画册风官网落地页、自托管衬线字体与认证页衔接（DONE，2026-12-26）

- 用户确认范围（阶段 0 定稿：方向 **01 · 美好年代日光水彩与植物铜版** + 分镜 **A · 5 屏画册叙事** + **UI 卡片置于插画上方留白区**）：
  1. **阶段 0 构图同步**：修正 `01-belle-epoque.html` 与 `design-constraints.md`，将端正试算卡片移到右下角石拱桥/紫罗兰/信封插画上方留白区。
  2. **自托管衬线字体与令牌**：在 `apps/web/public/fonts/` 放入 OFL 开源 `Cormorant Garamond`（400/400i/600）与 `Noto Serif SC`（400/600 `unicode-range` 分片，共 204 个按需 `.woff2` / `6.12 MB`）及 `/fonts/editorial-serif.css`（零外链 CDN），更新 `index.html`、`tokens.css`（保留 `'Songti SC'`）与 `tests/smoke/smoke.mjs` MIME 映射。
  3. **星型参考 5 屏底图**：`m1-hero.webp` 复用方向 01，`m2–m5` 全部以 `dir-01-belle-epoque.jpg` 为星型参考生成并保留上方 58%–65% 干净留白供端正 UI 卡片安放，转 WebP 存 `apps/web/src/assets/landing/`（56K / 56K / 57K / 54K / 50K，合计 273 KB）。
  4. **懒加载 5 屏官网、根路由分流与 `/auth/*` 双栏衔接**：新增 `apps/web/src/features/landing/`（M1 `LandingDeliveryPreview` 直连 `api.deliveryPreview`，失败态克制降级不显示禁用表单与红框；M2 标准邮票 `50 分` 无时间字样 + 象征邮路；M3 读真实公开故事与世界来信并诚实降级；M4 三书与隐私边界；M5 收尾邀约）；访客 `/` 展示官网、已登录 `/` 跳 `/post-office`、新增 `/welcome` 供已登录回看；匿名态与 `/auth/*` 品牌字标回 `/`；`ClientShell.vue` 认证外壳重构为居中双栏画册布局（复用 `m2-post-office.webp`，桌面端隐藏卡片内重复 `Somewhere`）。
  5. **预算审批与统一验收**：按用户 2026-12-26 实测批准维持首屏 `entry ≤160 KB`、`CSS 入口 ≤36 KB` 不动，将懒加载总量预算调整为 `JS ≤990 KB`、`CSS 总量 ≤130 KB`（同步更新 `scripts/check-web-bundle.mjs` 与 `README.md`、`docs/testing.md`、`docs/design.md`、`docs/architecture.md`）；`VERIFY_TASK=LANDING-P1-01 E2E_TASK=LANDING-P1-01 pnpm verify` **17/17 PASS**，联调真实 API 完成 1440 / 390 与登录页实拍核验。

### 上一阶段：GOV-P2-01 稳定性清理、测试库重建、CSS 双口径减包与全量事实源对齐（DONE，2026-12-24）

- 批准范围（用户 2026-12-24 确认）：
  1. **稳定性隐患清理与测试库重建**：根治 `PostcardRepository.deliverDue` 与 `NotificationRepository.markDismissed` 的 PostgreSQL `timestamptz(3)` 四舍五入进位 vs Node `Date` 截断时钟竞态（改用 `date_trunc('milliseconds', NOW())`、在 `createDelivered` 与 `NotificationWriterRepository` 其余 7 个写入器显式传入 `createdAt: new Date()`，并在同毫秒 dismiss 钳制 `effectiveDismissedAt >= createdAt`）并补 10 轮极速回归与确定性时钟钳制用例；修复 `MediaCleanupService.releaseExpired` 竞态顺序（先原子 `markFailed` 再删私有文件）、`selectReclaimableOrphans` 排除 `FAILED` 终态残留并补齐单测；重建本机隔离测试库 `somewhere_test` 清除僵尸迁移记录 `20261110120000_add_world_letters`（59/59 自洽）。
  2. **前端 CSS 像素等价瘦身与双口径门禁**：保持视觉与 `check-web-css.mjs` 规则不变，排除 12 个已验证零使用 Tailwind 误扫描工具类并去重/迁移纯布局规则，总 CSS 由 `119.0 KB` 降至 **`108.3 KB`**（首屏 CSS 入口由 `29.1 KB` 降至 **`26.7 KB`**），同步收紧前端行数棘轮（`Web >400: 20→17`、`>600: 9→6`），并在 `responsive.css` 补全 `animation-name: none !important` 守住 `prefers-reduced-motion: reduce` 断言；`check-web-bundle.mjs` / `report-web-bundle.mjs` / `check-docs-integrity.mjs` 升级为双口径门禁（隔离 `BUDGETS` 块解析，新增 `cssEntryKb: 36`，保持 `cssTotalKb: 120` 不上调）。
  3. **移除原 08 号规划模块、清理旧文学残留与全量文档对齐**：永久删除原 08 号规划规范并清理全仓活跃文档、脚本、测试与历史归档中的提及；世界来信全仓统一切换为 `A-04` 36 篇公有领域声明式种子库口径，删除无消费方的旧文学目录配置与虚构目录；全量同步活跃事实源文档（`AGENTS.md`、`README.md`、`docs/PRD.md`、`docs/architecture.md`、`docs/architecture-flow.md`、`docs/design.md`、`docs/testing.md`、`docs/roles_dev_spec.md`、`docs/agents/issue-tracker.md`、`specs/00-index.md` 及相关子规范），核验并闭环 `tasks/roles-p0/06` 与 `07` 为 `done`；公网发布判定维持 `NO-GO` 并刷新真实剩余 Blocker（含 `InMemoryMailService` 发信替身）。
  4. **统一验收**：`VERIFY_TASK=GOV-P2-01 E2E_TASK=GOV-P2-01 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` **17/17 PASS**、`pnpm verify:migrations` **59/59 重放与备份恢复 PASS**。

### 上一阶段：GOV-P1-01 过期产物清理、Worker 耗时日志、棘轮基线与脱敏诊断脚本（DONE，2026-12-19）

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

`LANDING-P2-01`（2026-12-26）：**17/17 PASS** —— `lint`、`typecheck`、`build`、`check:web-bundle`、`check:web-css`、`check:test-focus`、`check:migrations-static`、`check:e2e-hygiene`、`check:docs`、`check:l1-maps`、`check:ratchets`、`test:unit`（66 文件 / 572 用例）、`test:integration`（82 文件 / 636 用例）、`test:contract`（127 条路径）、`test:architecture`、`test:e2e`（101 用例）、`test:smoke`（31 项）全部通过；总耗时 `10m39s`；体积 entry **142.2 / 160 KB**、JS **976.5 / 990 KB**、CSS 入口 **28.8 / 36 KB**、CSS 总量 **126.1 / 130 KB**（84 个 JS，40 个 CSS）。证据：`artifacts/verification/LANDING-P2-01/verify/2026-12-25T19-32-00-554Z/` 与拼图 `artifacts/verification/LANDING-P2-01/shots/{stitch.png,desktop-sheet/stitch.png,mobile-sheet-v2/stitch.png}`。视觉基线同步通过 `visual --update-snapshots`（11/11 PASS）。后续改动前先重新实测体积，不得为通过门禁擅自放宽预算。

上一全量 17/17 基线为 `LANDING-P1-01`（2026-12-26）：`artifacts/verification/LANDING-P1-01/verify/2026-12-25T18-34-08-445Z/`，当时体积 entry **142.2 / 160 KB**、JS **976.6 / 990 KB**、CSS 入口 **28.7 / 36 KB**、CSS 总量 **125.8 / 130 KB**（84 个 JS，40 个 CSS）。

## 5. 等待批准的方向（未授权，不得自行启动）

书册举报 / 申诉通道、书页修订历史表、日记 / 共途 / 私人手记举报、用户级通用安全处置、举报申诉与附件、通知偏好与生产 SMTP 邮件投递、账号删除与设备会话管理、图片票根导出与公开旅程、生产媒体存储 / 病毒扫描 / 生产凭据、Tiptap 之外的新编辑器替换。仍不进入二维 / 三维地图渲染。

## 6. 已知遗留（当前有效）

1. **发布 Blocker（产品发布仍为 NO-GO）**：`O-01`～`O-10` 产品协议与边界未统一签批、密码重置 / 邮箱验证发信层仍为本地内存替身（`InMemoryMailService`，未接生产 SMTP）、书册内容无人工审核 / 举报通道、媒体仍是本地可审计替身（默认关闭，无病毒扫描 / 对象存储 / 文件级恢复演练 / 生产凭据）、`MEM2-10` AC-3 无书页修订历史表。世界来信公网部署前仍须维护者复核 36 篇公有领域种子声明与来源版本。
2. 视觉基线只对生成它的机器与字体版本有效（`*-darwin`），不进 `pnpm verify`；不覆盖 `/memories`，宽度为 390 / 1280。改样式后需 `pnpm test:visual -- --update-snapshots` 并人工核对。
3. 邀请入口右上角定位用了 `:deep(.page-actions)`；若第二个页面也需要，应改成 `PageHeader` 显式属性。
4. 体积余量控制：预算 `entry ≤160 / JS ≤990 / CSS 入口 ≤36 / CSS 总量 ≤130 KB`（以 `scripts/check-web-bundle.mjs` 为单一来源），最新实测 **142.2 / 976.5 / 28.8 / 126.1 KB**（entry 余 17.8 KB、JS 余 13.5 KB、CSS 入口 余 7.2 KB、CSS 总量 余 3.9 KB）。最大分片仍是 Tiptap 运行时（约 303 KB）；后续新增或重构样式需关注 CSS 总量余量（3.9 KB）并先实测增量。
5. 两条手写 partial unique index（`shared_space_invitations_one_pending_per_space`、`notebook_surprises_one_active_per_entry`）Prisma schema 不表达；`prisma migrate dev` 生成迁移时需人工核对，勿误删（`check:migrations-static` 常驻守卫）。
6. `O-10`（30 天整理期精确窗口与 IANA 时区协议）仍 OPEN：`NOTEBOOK_VOLUME_GRACE_DAYS=30` 只是暂定可配置值，暂按 UTC 日历边界计算。
7. 修订历史表未落库（D8=A）：作者撤回只覆盖当前行与媒体上下文，`MEM2-10` 完整验收因此 **PARTIAL**；是否单独立项补表待产品裁定。没有撤回本人确认票、反合册或反撤回。
8. 条目列表端点一次返回全册完整正文且无分页，条目数增长后需单独评估（未改契约）。书册视觉证据靠 E2E `capture` 的真实 1440 / 390 截图；`capture(..., { fullPage: true })` 在 390 视口会重复内容，移动端优先用 `captureViewport`。
9. MEM2-10 结束后旧书房与新 `ACTIVE` 书房可并存：前端纪念册首页必须同时给出「历史书房」入口，不能只取 `ACTIVE`。
10. 媒体边界：上传默认关闭（本地开发须在未跟踪的 `apps/api/.env` 设 `MEDIA_UPLOAD_ENABLED=true`），关闭时前端只落到通用失败文案；`ffmpeg` / `ffprobe` 为系统外部依赖；`MediaCleanupService` 已补单元测试（`apps/api/test/unit/media-cleanup.spec.ts`）并修复并发删文件顺序，但生产仍须显式配置 `MEDIA_PENDING_TIMEOUT_SECONDS` 才启用清理；生产病毒扫描 / 对象存储 / 人工审核仍未接入。
11. 隐藏附页两处边界：附页到点唤醒通知已随 `ROLES-P1-05` 落地，但附页媒体的 Web 完整渲染 / 编辑 UI 仍不在范围（API 授权已验证）；未绑定即弃用的附页行不可读、无副作用，留待孤儿扫描。
12. RELEASE-01 未把 403 写进 OpenAPI（复用统一错误契约）；若未来要生成专门错误类型，需走 DTO → 导出 → 生成客户端流程。

## 7. 文档巡检记录

- 2026-11-13：首次纯文档巡检（修正过期陈述、删除已完成任务的评估稿与空归档文件、补代码位置速查）。
- 2026-11-23：二次巡检（移除过期流水账与错位链接）。
- 2026-12-24：`GOV-P2-01` 全量事实源对齐（永久移除原 08 号规划模块与旧文学目录残留，全仓统一 `A-04` 36 篇公有领域声明式种子库口径、四重物理隔离架构与最新 17 步门禁基线，闭环 `roles-p0/06` 与 `07` 票据）。后续若再发现文档与代码漂移，优先修正事实源（`specs/`、`docs/architecture.md`、`README.md`），不要在文档里追加任务流水账。

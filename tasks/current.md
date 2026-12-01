# 当前开发任务

状态：**OL-01 已完成 · 等待新指令**（2026-12-01）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 0. 本次任务：OL-01 名片化冷启动引导、活跃度追踪与两阶段匹配引擎（DONE）

- 范围：按 `tasks/open-letters/01-profile-onboarding-and-ranking-engine.md`、`specs/18-encounters.md`（ENC-14.1 / 14.2）、`specs/03-profiles.md`、`specs/04-post-office.md` 与 `docs/adr/0014-open-letters-and-ranked-discovery.md` 落地相遇 2.0 底座与名片冷启动：无损扩展 `users.last_active_at` / `profiles.bio` / `encounter_preferences.excluded_topic_tags`；扩展 `GET / PATCH /profile/me`（`bio` 0–300 字、`excludedTopicTags` 白名单上限 10、`topicTags` 上限放宽至 8）；会话鉴权 ≥15 分钟节流异步更新 `last_active_at`（永不对外暴露）；`PostcardReader.listReplyHealthMetrics` 匿名统计与两阶段纯函数匹配引擎；前端新增独立懒加载 `/onboarding` 引导、设置页扩展与邮局空收件人发现页引导。完整归档见 `tasks/archive/OL-01.md`。
- AC-01 PASS：新增无损迁移 `apps/api/prisma/migrations/20261201020000_ol_01_onboarding_activity_ranking/migration.sql`；`pnpm verify:migrations` 隔离 scratch 库 43/43 重放通过、0 schema diff、两条手写 partial unique index 完好、pg_dump/pg_restore 0 差异（证据 `artifacts/verification/MEM2-12/migration/2026-12-01T11-36-30-034Z`）。
- AC-02 PASS：`GET / PATCH /profile/me` 支持 `bio`（0–300 Unicode 码点）、`excludedTopicTags`（白名单上限 10）与 `topicTags`（上限 8）；独立懒加载 `/onboarding` 注册后进入且可跳过（沿用程序化几何 `UserAvatar`），设置页复用 `TopicTagPicker.vue`，`ComposeView` 无可用收件人时给出发现页引导且不新增陌生人直寄（Web 单测 + E2E `tests/e2e/ol-01-onboarding.spec.ts` 1440px/390px 零横向溢出与键盘可达通过）。
- AC-03 PASS：会话鉴权与登录按 ≥15 分钟节流异步更新 `users.last_active_at`（失败捕获不阻塞请求，`onModuleDestroy` 回收）；单测 `activity-throttle.spec.ts`、集成 `encounters.spec.ts` / `profile.spec.ts` 与 `tests/contract/check-contract.ts` 确认全站公开与业务响应零泄露 `lastActiveAt` / 在线状态 / 回复率 / 排序分。
- AC-04 PASS：`PostcardReader.listReplyHealthMetrics(userIds)` 仅聚合 `DELIVERED` 匿名收发计数、不读正文；两阶段纯函数匹配引擎覆盖 14 天活跃边界、双向排除标签、Jaccard+交集权重（0.55）、`< 3` 收信样本贝叶斯先验 `0.5`（0.30）、活跃指数衰减（0.15）与确定性防过载轻扰动（`encounter-fields.spec.ts`、`encounter-pool.spec.ts`、`encounters.spec.ts` 通过）。
- AC-05 PASS：`pnpm check:test-focus` PASS（232 文件，0 禁用标记）；`VERIFY_TASK=OL-01 E2E_TASK=OL-01 pnpm verify` **11/11 PASS**（exit 0；API 单元 70 文件 / 485 用例、Web 单元 45 / 328、集成 57 / 480、契约 94 路径、架构 6/6、E2E 83/83、smoke 32/32）；经用户 2026-12-01 按实测批准上调 `jsTotalKb: 820 -> 830 KB`（`entryKb: 160` / `cssTotalKb: 120` 不动），`pnpm report:web-bundle` 实测 entry **134.6** / JS **825.0** / CSS **116.6** KB；证据 `artifacts/verification/OL-01/verify/2026-12-01T11-37-17-515Z`。
- 遗留与下一步：Web JS 余量 `5.0 KB`（CSS 余量 `3.4 KB`），后续票据需继续关注懒加载体积；`pnpm test:visual` 未运行（不进 verify）。等待新的任务指令。

## 1. 上一任务：PASS3-01 共途类型（ONE_OFF / ONGOING）、手动完成、提前结束与个人收纳（DONE，2026-12-01）

- 范围与结果：按 `tasks/passages-3/01-types-completion-and-archive-split.md` 完成共途 3.0 首张切片（完整归档 `tasks/archive/PASS3-01.md`）；`VERIFY_TASK=PASS3-01 E2E_TASK=PASS3-01 pnpm verify` 11/11 PASS（构建 entry 134.2 / JS 818.3 / CSS 116.5 KB，预算 160 / 820 / 120 KB），`pnpm verify:migrations` 42/42 PASS；证据 `artifacts/verification/PASS3-01/verify/2026-12-01T08-08-48-202Z`。更早任务 `NOTEBOOK-HOME-REDESIGN`、`NOTEBOOK-BINDING`、`PASSAGES-COVER` 与 `UI-TW-03` 见历史记录。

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
5. 体积余量小：entry 160 / JS 720 / CSS 80 KB，最新实测 **129.4 / 719.8 / 78.8 KB**（JS 约 0.2 KB、CSS 约 1.2 KB）。最大分片是 Tiptap 运行时（约 290 KB）；下一次前端改动必须先实测增量。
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

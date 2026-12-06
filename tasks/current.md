# 当前开发任务

状态：**ROLES-P0-07 已完成实现与快测回归（in-progress，待补跑全量 `pnpm verify`）**（2026-12-06）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 0. 本次任务：ROLES-P0-07 统一 pgvector 向量引擎与每日相遇语义推荐

- 票据来源：`tasks/roles-p0/07-pgvector-embedding-and-semantic-encounters.md`（`in-progress`）
- 规范依据：`docs/roles_dev_spec.md`（`U-07`、第三章 §2）、`docs/adr/0016-unified-pgvector-and-privacy-boundary.md`
- 授权范围与验收条件：
  1. 数据库与共享 `EmbeddingModule`：显式迁移启用 `CREATE EXTENSION IF NOT EXISTS vector`，为 `profiles` 新增 `profile_embedding Unsupported("vector(1536)")?` 与 `embedding_text_hash`（保留既有 partial unique index），为 `encounter_preferences` 新增每日修改计数列并扩展 `encounter_views.rank` 排序索引；新增共享模块 `apps/api/src/modules/embedding/` 暴露 `EmbeddingService`（`EMBEDDING_PROVIDER=mock|openai`，测试缺省 `mock` 隔离外网；入参严禁含私人明信片/手记/手帐、`email`、`gender` 或 `ageBand`）；`pnpm verify:migrations` 重放通过。
  2. 名片向量异步刷新与偏好限次：`ProfileService.updateForUser` 更新 `bio`/`topicTags`/`languages` 后触发 `profile_embedding` 异步更新（按 `embedding_text_hash` 去重，提供可等待收尾句柄）；对修改 `EncounterPreference` 增加自然日实际变更配额计数校验（超限返回 `429 RATE_LIMITED` 防二分反推他人隐藏属性）。
  3. 日级快照分页与语义排序：移除 `ENCOUNTER_DAILY_COUNT = 3` 截断上限，按自然日生成全部高匹配推荐池快照并记录 `EncounterView.rank`，扩展 `GET /api/v1/encounters/daily?cursor=&limit=` 支持游标分页，`createInvitation` 按当日完整有效快照校验；`ProfileReader` 经 `ProfileRepository` 查询 `pgvector` `<=>` 余弦相似度并交由 `encounter-pool.ts` Stage 2 与回复健康度（0.30）、活跃衰减（0.15）融合排序（无向量时平滑降级 Jaccard），保留全部硬过滤边界；响应卡严禁暴露向量分值、`lastActiveAt`、`replyRate`、`gender` 或 `ageBand`。
  4. 前端升级：`EncountersView.vue` 更新页头文案并支持「加载更多」分页浏览当日推荐卡片，保持无横向溢出、键盘可达与 CSS 体积预算受控。
  5. OpenAPI 与客户端类型同步；本轮执行 `prisma generate`、`pnpm verify:migrations`、静态检查、契约/架构检查、单元与针对性集成测试、前端构建与体积预算检查。

### 本轮实测（2026-12-06，Review 6+5 问题收口后复测全通）

- 前置环境：`pgvector 0.8.7` 已针对本机 `/opt/homebrew/opt/postgresql@17/bin/pg_config` 编译安装，并在 `template1`、`somewhere_dev`、`somewhere_test` 启用 `vector` 扩展。
- `pnpm --filter @somewhere/api exec prisma generate` → **PASS（exit 0）**。
- `pnpm verify:migrations`（`BypassSandbox: true`，含 `pg_restore --no-comments` 跨环境兼容改造后实测）→ **PASS（exit 0）**：54/54 迁移重放一致，手写 partial unique index 完好，`schema.prisma` 无差异（证据：`artifacts/verification/MEM2-12/migration/2026-12-06T09-07-37-741Z`）。
- 静态、契约与构建检查 → **全部 PASS（exit 0）**：
  - `pnpm lint` PASS（0 warnings）；
  - `pnpm typecheck` PASS；
  - `pnpm check:test-focus` PASS（扫描 250 个测试文件，0 `skip`/`only`/`todo`）；
  - `pnpm check:web-css` PASS；
  - `pnpm test:architecture` PASS（6 项依赖边界检查全部通过，含新增 `EmbeddingModule` 白名单）；
  - `pnpm test:contract` PASS（104 条 OpenAPI 路径与 `packages/api-client/src/generated.ts` 完全一致）；
  - `pnpm build && pnpm check:web-bundle` PASS：**entry 137.3 / JS 861.3 / CSS 118.8 KB**（预算 **160 / 900 / 120 KB**；CSS 零增量，余量约 1.2 KB）。
- 单元与针对性集成回归 → **全部 PASS（exit 0）**：
  - `pnpm --filter @somewhere/api test:unit`：**72 文件 / 531 用例 PASS**（2.89s，含 `embedding.spec.ts` 14 例、`encounter-cursor.spec.ts` 6 例、`encounter-pool.spec.ts` 21 例）；
  - `pnpm --filter @somewhere/web test:unit`：**52 文件 / 440 用例 PASS**（5.97s，含 `encounters-view.spec.ts` 8 例）；
  - 关联 API 集成测试（`prepare-test-db.mjs` + `encounters.spec.ts` + `encounters-semantic.spec.ts` + `profile.spec.ts`，`BypassSandbox: true`，5.72s）：**3 文件 / 32 用例 PASS**（覆盖并发偏好配额 429 与单事务无半更新、并发首次快照锁行一致、乱序异步写回字段条件丢弃、非拉丁脚本单位向量与注入零向量排除 `NaN`、`participate=false` 零调用与退选清 `NULL`、方案 A 零标签重合经 `<=>` 召回排第一且保留双向排除标签/性别/年龄/语言/城市硬过滤）。
- 未执行：全量 `pnpm verify`（含其余集成回归、Playwright E2E 与 `test:smoke`）、`pnpm test:visual`、`EMBEDDING_PROVIDER=openai` 真实端点联调（仅过 `mock` 离线单测；`ROLES-P0-07` 状态暂保持 `in-progress`）。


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

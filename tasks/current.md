# 当前开发任务

状态：**无进行中任务**（最近完成 `ROLES-P0-09`，2026-12-06）。产品发布的既有 Blocker 见 `tasks/release-gate/`。**不要 commit / stash / reset / 清理工作区**，除非用户明确下令。

## 0. 最近完成任务：ROLES-P0-09 双人书房定向候选发起与合册/期满/封锁态收口（DONE，2026-12-06）

- 票据来源：`tasks/roles-p0/09-shared-space-candidates-sealing-and-closure.md`（`done`）
- 规范依据：`docs/roles_dev_spec.md`（`U-16`、第三章 §3）
- 授权范围与验收条件：
  1. 定向候选发起与识别码兜底：`NotebookSpacesController`（路由前缀收敛至 `memories/notebooks`）新增 `GET /api/v1/memories/notebooks/candidates`，跨模块调用 `PenpalReader`、`PassageReader`、`BlockPolicy`、`ProfileReader` 与 `SharedSpaceRepository` 返回互为信友或已完成共途且未封锁、无开放书房的候选对象；`MemoriesView.vue` 优先点选候选卡片发起并折叠手动识别码输入；`SettingsView.vue` 新增个人 `userId` 一键复制条。
  2. 合册实时清单与锁内复算：`VolumeSealRepository.manifestFacts` 严格仅纳入 `unlockAt <= now` 的已到期附页与非 `RESTRICTED` 的珍藏引用；`VolumeSealService.confirm` 在 `withVolumeLock` 行锁内按实时 `NOW()` 复算 `manifestHash`（含到点解锁导致哈希变化时清理/作废并触发 `VOLUME_SEAL_INVALIDATED` 中性通知，返回 `409`）；合册后珍藏变为 `RESTRICTED` 时保留历史版位与 `sealedManifestHash`，由阅读层实时替换为合规占位。
  3. 整理期届满冻结态（`FROZEN_UNSEALED`）：限制 `canConfirmVolumeSeal` 仅允许 `GRACE` 阶段确认，`LOCKED` 无 `sealedAt` 统一推导为 `FROZEN_UNSEALED`，清理旧单方确认，读取层关闭未发布草稿与截止点后才解锁的附页，前端隐藏确认入口并呈现期满只读冻结态。
  4. 封锁降级归档态（`CLOSED_UNSEALED`）：改造 `SharedSpaceAccess.read` 对既有成员遇到单向/双向封锁不再直接 `404`，而是按 `ENDED` 呈现 `CLOSED_UNSEALED`（或已合册 `SEALED`）只读态，放行历史已发布读取并阻断一切写入与合册确认（`409 SHARED_SPACE_ENDED`），保留作者本人撤回；管理员与第三人访问书房/年册/草稿/未到期附页仍统一 `404`。
  5. OpenAPI 与客户端类型同步，Web 构建体积继续满足 `entry <= 160 KB`、`JS <= 900 KB`、`CSS <= 120 KB`，全量 `VERIFY_TASK=ROLES-P0-09 E2E_TASK=ROLES-P0-09 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS。

### 本轮实测（2026-12-06，Review 收口后全量 11 步门禁 PASS）

- Review 收口清单：
  - ① `unsealedSurpriseCutoffAt` CLOSED_UNSEALED 取 `min(graceEndAt, endedAt?, blockedAt?)`：期满后再封锁 / 结束绝不后移截止点（`annual-volume.spec.ts` + `notebook-closure.spec.ts` AC-6 回归）。
  - ② `VolumeSealService.confirm` LOCKED 清理改为锁内 `tx` 提交后再抛 409；哈希不一致只清旧版本票（`deleteStaleConfirmations`）、只通知旧票持有人，最新版本持票人保票且零提醒；`VolumeSealInvalidationWatcher.watchInTx` 只快照同版本持票人（`notebook-seal-manifest.spec.ts` AC-6 / AC-7 回归）。
  - ③ 抗探测：封锁降级 DTO 投影 `endedAt = blockedAt`（DB 不落库，解封恢复 ACTIVE），与主动结束呈现完全一致（`notebook-spaces.spec.ts` / `notebook-closure.spec.ts` 断言对齐）。
  - ④ `findOpenPair` / `listOpenPairCounterpartIds` 注入 `now` 并过滤 `expiresAt > now`，自然过期邀请不再永久占位（`notebook-candidates.spec.ts` AC-5 回归）。
  - ⑤ `NotebookBindingDeck.vue` 期满 / 关闭席位徽记 `ended`、文案「未确认」（`notebook-shelf.spec.ts` W1 断言）。
  - ⑥ 新增 `VolumeManifestService` 承接 RESTRICTED 实时复检；`VolumeSealRepository` 移除跨模块 `PostcardReader` 注入。
  - ⑦ 查询去重（`SharedSpaceAccess` 单次封锁查询、`NotebookSurpriseReader` 单次 `listMemberships`、`withdraw` 复用锁内事实）；拆出 `SettingsUserIdCard.vue`（`SettingsView.vue` 降至 470 行）；`test-backdate-volume.mjs` 默认 3 年；`useSharedSpaces` 候选失败本地降级；珍藏计数仅统计 `available`；`roles_dev_spec.md` 总表同步。
- 主会话全量 11 步门禁 `VERIFY_TASK=ROLES-P0-09 E2E_TASK=ROLES-P0-09 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify`（`BypassSandbox: true`，零数据库迁移）→ **11/11 全部 PASS（exit 0）**：
  - 证据目录：`artifacts/verification/ROLES-P0-09/verify/2026-12-06T15-58-46-642Z`；
  - `lint` PASS（3.7s，0 warnings）、`typecheck` PASS（3.0s，4 包）、`build` PASS（8.0s）、`check:web-css` PASS（0.1s）；
  - `check:web-bundle` PASS（0.1s）：entry **137.5 / 160 KB**、JS **875.2 / 900 KB**、CSS **118.8 / 120 KB**（76 JS / 39 CSS，CSS 0 B 新增）；
  - `test:unit` PASS（7.5s）：API **72 文件 / 541 用例** + Web **53 文件 / 461 用例**；
  - `test:integration` PASS（110.1s）：**71 文件 / 576 用例**；
  - `test:contract` PASS（0.8s，104 条路径与生成客户端一致）、`test:architecture` PASS（0.1s，6 项）；
  - `test:e2e` PASS（151.8s，**84 passed**）、`test:smoke` PASS（3.9s，**31 项**）；
  - 另有 `pnpm check:test-focus` PASS（257 文件，0 禁用标记）。
- 未执行：`pnpm test:visual`、`pnpm verify:migrations`（本轮零迁移且未调整全局视觉基线）。
- 已知边界：媒体字节 / 票据仍按 MEM2-07 封锁优先统一 404（`media-access.spec.ts` 既有断言保留）；U-16 的封锁只读降级覆盖文本阅读层，媒体层不放宽。U-17 Worker 唤醒与 U-18 导出未实现（不在本票据范围）。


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

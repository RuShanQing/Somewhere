# 当前开发任务 · TASK-015

状态：**DONE（TASK-015 已完成并通过门禁，等待下一任务指令）**

任务名称：**PAS-02 切片：完成判定由双方已送达明信片自动决定**

任务类型：P0 共途 / 完成判定

优先级：P0

变更授权：本文件授权范围内；TASK-014 验收记录已归档到 `tasks/archive/TASK-014.md`。

## 1. 背景与目标

PRD 规定共途的 MVP 完成条件是「双方各寄一张已成功送达的明信片」，`POST /passages/{id}/complete` 应由服务端判断，不能相信前端标记。TASK-007 当时没有投递链路，先提供了手动完成端点；TASK-012/013 补齐回信与双城日记后，这个缺口会让「一封都没寄」的共途也能被标记完成。

本任务只做：

```text
双方各有一封 DELIVERED 明信片（同一 passage）
→ Worker 投递后自动 COMPLETED
→ 写一条 COMPLETED 事件
→ 移除手动完成端点与按钮
```

不实现通知、续程、信友联动、共同手帐或新的状态维度。

## 2. 已确认的范围决策

| 决策 | 结论 |
|---|---|
| 完成条件 | 同一 `passage_id` 内，两名参与者各自至少有一封 `status=DELIVERED` 的明信片 |
| 发送者判定 | 按 `sender_id` 去重；两名参与者都必须出现在已送达发送者集合中 |
| 受限内容 | `RESTRICTED`、`IN_TRANSIT` 都不计入完成条件 |
| 触发方 | `PostcardDeliveryService.deliverDue()` 在投递后调用完成判定；不新增 Worker |
| 补偿 | 每轮扫描执行一次已完成候选的对账；历史遗漏可在下一轮自动补上 |
| 事件 actor | 最近一封已送达明信片的发送者；必须是该共途参与者 |
| 共途类型 | 仅 `ONE_OFF` 自动完成；`ONGOING` / `SEASONAL` 保持 `ACTIVE`，可继续交换并形成多页，归档结束 |
| 只允许 ACTIVE | `ARCHIVED` 是终态，不自动改成 COMPLETED；`COMPLETED` 重复判定为 NOOP |
| 通信意愿 | 停泊 / `CLOSED` 不阻止已经发生的完成；完成不回写 `consent_state` |
| 双城日记 | 仍由既有 `MemoryService.generateDueDiaries()` 独立生成，不依赖 `progress_status` |
| 手动完成 | **移除** `POST /api/v1/passages/{id}/complete` 与 Web「完成这段共途」按钮 |
| 数据库 | 不新增表、不新增列、不做数据迁移；使用既有 `postcards`、`passages`、`passage_events` |
| 通知 | 不做；完成状态在下次读取共途时可见 |

## 3. 功能范围

### 3.1 领域与仓储

- 新增纯函数 `apps/api/src/modules/passage/domain/passage-completion.ts`：
  - `isBilateralDeliveryComplete(participantIds, deliveredSenderIds)`。
- `PassageRepository` 增加 `findByIdWithParticipants(id)`；不改变既有写操作语义。
- 新增 `PassageCompletionService`：
  - 读取共途与参与者；
  - 只处理 `ACTIVE`；
  - 用纯函数确认双方都已送达；
  - 复用 `applyProgressAction('COMPLETE')` 写状态与事件；
  - 并发归档导致的 `PASSAGE_STATE_CONFLICT` 视为 NOOP。
- `PassageModule` 导出 `PassageCompletionService`。

### 3.2 投递链路

- `PostcardRepository` 增加只读查询：
  - `findBilateralDeliveredPassages(limit)`：只读 `postcards`，按 `passage_id` 分组，返回 `{ passageId, senderIds, actorId }`；
  - 不 join `passages`，不跨模块读取共途表。
- `PostcardDeliveryService.deliverDue()`：
  1. 执行既有投递；
  2. 调用完成判定对账；
  3. 返回投递数量。
- 单个候选完成失败不阻塞同批其它候选；完成失败不回滚已投递的明信片，下一轮扫描重试。
- `run-delivery-once` 与 Worker 不需要新增调用。

### 3.3 API / Web

- 删除 `POST /api/v1/passages/:id/complete`。
- `PassageService.complete()` 删除；`archive` 保持不变。
- `packages/api-client` 删除 `completePassage`；契约路径从 44 降到 43。
- `PassageDetailView` 删除完成按钮、`complete` action 与成功文案；ACTIVE 时显示说明：
  - 「双方各有一封明信片送达后，这段共途会自动完成；你也可以随时归档。」
- 已完成共途仍显示「已完成」徽标与信友入口；不显示手动完成入口。

## 4. 明确不做

- 不新增 `COMPLETION_PENDING`、`completed_by`、`delivery_count` 或任何新表/列。
- 不改变停泊、续程、归档、信友、封锁、记忆可见性规则。
- 不改变明信片投递时间、在途保密、回信规则。
- 不增加通知、已读、倒计时或“等待完成”提醒。
- 不做历史数据回填迁移；由 Worker 对账自然补上。
- 不做 PAS-04 续程、PAS-06 信友发起新共途、举报、角色扩展。

## 5. 工作拆分

- [x] `T15-01` 任务卡、`specs/09`、`specs/00-index.md`、`docs/architecture.md`、`docs/testing.md` 口径。
- [x] `T15-02` RED：完成纯函数、投递后自动完成、未满足条件、归档终态、并发幂等、手动端点 404。
- [x] `T15-03` 领域纯函数、`PassageRepository.findByIdWithParticipants`、`PassageCompletionService`。
- [x] `T15-04` `PostcardRepository` 候选查询与 `PostcardDeliveryService` 对账接入。
- [x] `T15-05` 删除手动完成端点/服务/客户端，重生成 OpenAPI 与契约。
- [x] `T15-06` Web 详情页移除按钮并补充自动完成说明。
- [x] `T15-07` 调整集成、E2E、Smoke；全量 `pnpm verify`。
- [x] `T15-08` 故障注入、证据归档、文档同步。

## 6. 验收条件

### AC-01 · 自动完成

Given 同一段 ACTIVE `ONE_OFF` 共途内 A、B 各有一封 `IN_TRANSIT` 明信片已到期；When Worker 投递；Then 两封都 `DELIVERED`，共途变为 `COMPLETED`、`completedAt` 非空、恰好一条 `COMPLETED` 事件；`canSend=false`。

### AC-02 · 未满足条件

Given 只有 A 送达、或 A 有两封而 B 没有、或 B 的明信片为 `RESTRICTED`、或共途已 `ARCHIVED`、或共途为 `ONGOING/SEASONAL`；When Worker 投递/对账；Then 共途保持 `ACTIVE` 或 `ARCHIVED`，不写 `COMPLETED` 事件；`ONGOING/SEASONAL` 仍可继续交换并生成多页日记。

### AC-03 · 幂等与并发

Given 两封都已送达；When Worker 重复扫描或两个进程并发扫描；Then 共途只完成一次，`COMPLETED` 事件恰好一条；重复完成不改变 `completedAt`。

### AC-04 · 手动入口移除

Given 任一参与者；When 调用 `POST /api/v1/passages/:id/complete`；Then 404，不改变状态、不写事件；Web 不再显示「完成这段共途」。

### AC-05 · 回归

- 停泊 / 续程 / 归档语义不变；归档后仍可读；重复归档幂等。
- 完成不回写双方 `consent_state`；停泊或 `CLOSED` 不阻止已发生的完成。
- 双城日记仍由两封已送达生成，列表/详情权限不变。
- 信友资格仍只依据 `completedAt`，新自动完成可正常请求信友。
- 既有邮局、回信、封锁、邀请、故事、认证测试保持通过。

### AC-06 · 数据库与契约

- 无新增迁移；既有 `passages`、`postcards`、`passage_events` 约束不变。
- OpenAPI 移除 `/api/v1/passages/{id}/complete`；路径总数为 43；客户端生成一致。
- 响应字段白名单不变，不泄露正文、email、作者 ID 或坐标。

### AC-07 · Web

Given 双方各有一封已送达；When 参与者打开共途详情；Then 显示「已完成」、隐藏「写一张明信片」、不显示完成按钮；390px 无横向溢出；归档仍可用。

### AC-08 · 回归与门禁

TASK-001～014 全部测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行并 exit 0；故障注入后返回非 0 并恢复。

## 7. 开发步骤

1. 文档口径与本任务卡。
2. RED：纯函数矩阵、投递后完成、未满足条件、归档终态、并发幂等、手动 404。
3. 领域纯函数与完成服务。
4. 投递仓储候选查询与 Worker 对账接入。
5. 删除手动端点/服务/客户端并重生成契约。
6. Web 详情调整。
7. 集成、E2E、Smoke 调整与全量回归。
8. 故障注入、证据归档、文档同步。

## 8. 执行记录（完成后填写）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-10-31（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 代码变更 | `passage/domain/passage-completion.ts`；`PassageRepository.findByIdWithParticipants`；`PassageCompletionService`；`PostcardRepository.findBilateralDeliveredPassages`；`PostcardDeliveryService` 投递后对账；删除 `POST /passages/:id/complete`、`PassageService.complete` 与 Web 完成按钮；`seed-passage.mjs --completed`；OpenAPI 客户端与契约；集成/E2E/Smoke |
| 新增 / 更新测试 | 后端单元 22 文件 / 149 用例（新增 1 文件 / 4 用例）；Web 单元 11 文件 / 72 用例（不变）；集成 14 文件 / 143 用例（净增 3 条）；契约 43 条路径（移除 1 条手动完成）；Playwright 25 用例（修改回信/共途/信友路径，数量不变）；Smoke 23 项（修改信友完成准备与手动 404 检查，数量不变） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后再次 `pnpm verify` |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-015/final-verify.log`、`artifacts/verification/TASK-015/verify/2026-10-31T08-50-15-526Z` |
| 未通过 / 阻塞 | 无遗留阻塞。实现中发现 `ONGOING` 共途若也自动完成，会导致 TASK-013 的多页日记不可达；已收敛为仅 `ONE_OFF` 自动完成，`ONGOING/SEASONAL` 保持 ACTIVE 直到归档，并有集成测试覆盖 |
| 验收结论 | **DONE · PASS** |

### 8.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 自动完成 | 集成：`ONE_OFF` 双方各一封投递后 `COMPLETED`、`completedAt` 非空、恰一条 `COMPLETED` 事件、`canSend=false`、许可仍为 ALLOW | PASS |
| AC-02 未满足条件 | 集成：只有一方送达、同一方两封、另一方 `RESTRICTED` 均保持 ACTIVE；已归档共途保持 ARCHIVED 且不写 `COMPLETED`；`ONGOING` 多页交换仍可继续 | PASS |
| AC-03 幂等与并发 | 集成：重复扫描不重复事件；自动完成与归档并发时终态为 COMPLETED/ARCHIVED 且事件不超过 1 条 | PASS |
| AC-04 手动入口移除 | 集成：`POST /passages/:id/complete` 返回 404 且不改变状态；Web E2E 无完成按钮；Smoke 断言 404 | PASS |
| AC-05 回归 | 停泊/续程/归档、回信、双城日记、信友资格、封锁、邀请、故事、认证测试全部通过；日记在停泊且自动完成后仍可读 | PASS |
| AC-06 数据库与契约 | 无新增迁移；契约 43 条路径，OpenAPI 与客户端一致；字段白名单不变 | PASS |
| AC-07 Web | E2E：回信送达后共途显示「已完成」、无完成按钮、无写信入口；390px 无横向溢出；归档仍可用 | PASS |
| AC-08 回归与门禁 | 单元 149、Web 72、集成 143、契约 43、E2E 25、Smoke 23 全部通过；`pnpm verify` 9/9 PASS；故障注入 integration + E2E FAIL、exit 1 | PASS |

补充说明：

- RED：完成纯函数模块不存在时单元测试失败（`red-completion-unit.log`）；自动完成未实现、手动端点仍存在时集成 2 条失败（`red-completion-api.log`）。
- 失败证明：临时关闭 `PostcardDeliveryService` 的完成对账后，集成「双方各一封送达后自动完成」与 E2E 回信用例失败，`pnpm verify` 在 `test:integration` 与 `test:e2e` 判 FAIL、exit 1；日志 `red/verify-failure-proof.log`、`red/verify-gate-failure.log`。恢复后全量门禁 9/9 PASS。
- 设计收敛：`ONE_OFF` 自动完成；`ONGOING/SEASONAL` 保持 ACTIVE，可继续交换并形成多页，归档结束。这样既满足“双方各一封送达后完成”，也不破坏 TASK-013 的多页日记。
- 状态：完成不写 `consent_state`；停泊/`CLOSED` 不阻止已发生的送达事实。事件 `actor_id` 为最近一封已送达明信片的发送者。
- 历史数据：无回填迁移；历史 ACTIVE `ONE_OFF` 共途若已满足条件，会在下一次 Worker 对账时自动完成。
- 仍未实现：通知、PAS-04 续程专门入口、PAS-06 信友发起新共途、举报与角色扩展。

## 9. 下一步

TASK-015 已完成并验收。下一任务建议从 PAS-04 续程、PAS-06 信友发起新共途、通知或举报中选择一个 P0 缺口，待批准。不自动进入下一任务。

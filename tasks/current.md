# 当前开发任务 · TASK-022

状态：**DONE（TASK-022 已完成并通过门禁，等待下一任务指令）**

任务名称：**NOTICE-02 切片：审核结论站内通知 `STORY_REVIEW_DECIDED`**

任务类型：P0 通知

优先级：P0

变更授权：本文件确认后才授权范围；TASK-021 验收记录已归档到 `tasks/archive/TASK-021.md`。

## 1. 背景与目标

`specs/13-notifications.md` 的 NOTICE-02 把三种通知列为 P0，但 TASK-019 只实现了 `POSTCARD_DELIVERED`：

- `STORY_REVIEW_DECIDED`：作者提交的公开故事获得审核结论；
- `ACCOUNT_SECURITY`：需要用户处理的账号安全事件；
- 当前作者只能回 `/discover/mine` 自己看状态，故事被驳回或因举报下架都没有任何提示。

本任务只做：

```text
MODERATOR 通过 / 驳回 / 下架某篇城市故事
→ 事务提交后立即写入一条 STORY_REVIEW_DECIDED 通知
→ 通知只指向故事 ID，不含审核原因、正文、审核员身份
→ 同一审核动作重复写入 / Worker 对账仍只有一条
→ 作者在 /notifications 看到，页头未读红点随之增加
```

不实现账号安全通知、通知偏好、邮件、实时推送与批量已读，也不改变任何审核规则。

## 2. 与既有规范的关系

| 来源 | 要求 | 本任务处理 |
|---|---|---|
| `specs/13` NOTICE-02 | `STORY_REVIEW_DECIDED` 属 P0，仅通知状态，不公开审核详情 | 新增通知类型与目标类型 |
| `specs/13` NOTICE-03 | 同一事件只生成一条；通知不携带正文、昵称、城市 | `(user_id, kind, event_key)` 唯一键 + 最小字段 |
| `specs/13` NOTICE-04/05 | 复用 `GET /notifications`、未读数与 dismiss；不改变读取权 | 不新增端点 |
| `specs/12` SAFETY-02/04 | 审核结论来自故事审核动作，包括举报下架 | 复用 `story_review_actions`，不读取举报人或私人内容 |
| `docs/architecture.md` §4 | `NotificationModule` 单向依赖其他模块的 Reader | 新增独立 Writer 模块，避免 `Story ⇄ Notification` 循环 |
| `AGENTS.md` §4 不变量 3 | 不显示公开已读回执、在线状态、催促回复 | 审核结论不是社交已读，不显示审核员与已读状态 |

## 3. 已确认决策（2026-11-02 grilling）

| 编号 | 决策 | 结论 |
|---|---|---|
| R22-D1 | 生成方式 | 拆出 `NotificationWriterModule`：决策事务提交后立即 best-effort 写入；Worker 按窗口对账补发。依赖方向为 `Story → Writer`、`Notification → Story + Writer`，Writer 只依赖 Prisma，无模块循环 |
| R22-D2 | 覆盖结论 | `APPROVE`、`REJECT`、`REMOVE` 全部通知，包含举报触发的下架与城市满容量排队中的通过 |
| R22-D3 | 跳转目标 | 统一 `/discover/mine`；通知不携带审核状态 |
| R22-D4 | 补发窗口 | 最近 7 天的审核动作，唯一键去重；超过 7 天的停机不再补发，写入 `specs/13` |
| R22-D5 | 事件键 | `story_review_decided:<reviewActionId>`，长度在 `VARCHAR(120)` 内 |
| R22-D6 | 通知时间 | `createdAt` 使用审核动作时间，保证列表顺序与补发一致 |
| R22-D7 | 失败处理 | 通知写入失败不回滚审核；只记结构化日志，由 Worker 在 7 天窗口内补齐 |
| R22-D8 | 作者自身动作 | 作者撤回或删除故事不通知；只处理审核员的审核结论 |
| R22-D9 | 内容最小化 | 不保存、不返回审核原因、审核员、举报人、标题或正文 |

## 4. 功能范围

### 4.1 数据库

新增第 20 次迁移：

- `NotificationKind` 增加 `STORY_REVIEW_DECIDED`；
- `NotificationTargetType` 增加 `STORY`；
- `story_review_actions` 增加 `created_at` 索引，供窗口扫描；
- 不新增表、不回填既有通知、不在同一迁移中使用新枚举值写数据。

### 4.2 后端

**Writer 模块**（`modules/notification/writer/`）：

- `NotificationWriterModule` 只导入 `PrismaModule`，导出 `NotificationWriter`；
- `NotificationWriter.createStoryReviewDecisions(rows)` 接收 `{ userId, storyId, actionId, createdAt }`，生成 `event_key` 并 `createMany({ skipDuplicates: true })`；
- 不读取、不依赖 Story / Postcard / Passage。

**Story 侧**：

- `StoryRepository.decideStory` 返回值增加本次写入的 `reviewActionId`（内部返回结构，不改 HTTP 响应）；
- `StoryService` 在事务提交后调用 Writer，`try/catch` 记录结构化日志；失败不影响审核结果；
- `removeStoryForModeration` 复用 `decideStory`，因此举报下架自动通知；
- `StoryModule` 导入 `NotificationWriterModule`，不导入 `NotificationModule`。

**Notification 侧**：

- 新增 `StoryReviewReader.listReviewActionsBetween(from, to)`，只返回 `{ actionId, storyId, authorId, action, createdAt }`，不返回标题、正文、原因码或审核员；
- `NotificationService.syncStoryReviewDecisions(now)` 按 7 天窗口读取动作并调用 Writer；
- `NotificationModule` 导入 `StoryModule` 与 `NotificationWriterModule`；
- Worker 与 `run-delivery-once` 增加该同步；失败只记日志，不影响投递、日记或审核。

### 4.3 契约

- 路径数仍为 54；`NotificationKind`、`NotificationTargetType` 枚举各增加一个值。
- `packages/api-client` 重新生成；契约检查断言两个新枚举值，且通知 DTO 不含标题/正文/原因/审核员/举报人/email。

### 4.4 Web

- `notificationLabel` 增加「你的城市故事有了结果」；
- `STORY` 目标统一链接 `/discover/mine`；
- 列表、未读红点、标记已处理与分页复用现状，不新增页面。

### 4.5 架构检查

- `tests/architecture/check-boundaries.mjs` 的 `PUBLIC_MODULE_API` 增加 `notification-writer.service`；
- `docs/architecture.md` 记录 Writer 模块职责与两条依赖边，明确 Writer 不反向依赖 Story。

## 5. 明确不做

- `ACCOUNT_SECURITY` 通知、通知偏好、邮件、实时推送、批量已读；
- 审核原因、审核员身份、故事标题/正文、举报人信息；
- 作者本人撤回或删除故事的通知；
- 修改审核状态机、城市容量、排队提升或举报裁决规则；
- 后台通知管理、通知导出；
- 内容策展人角色（`CURATOR` 已于 2026-11-05 从角色模型移除）、私人内容举报、`RESTRICT`。

## 6. 工作拆分

- [x] `T22-01` 归档 TASK-021；grilling 确认第 3 节决策。
- [x] `T22-02` RED：单元事件键、集成三种结论与去重、契约枚举、E2E/Smoke 入口。
- [x] `T22-03` 第 20 次迁移与 Prisma Client。
- [x] `T22-04` `StoryRepository.decideStory` 返回动作 ID；新增 `StoryReviewReader`。
- [x] `T22-05` `NotificationWriterModule` 与 Story 决策后的即时写入、失败隔离。
- [x] `T22-06` `syncStoryReviewDecisions` 与 Worker / `run-delivery-once` 接入。
- [x] `T22-07` 契约、客户端、Web 文案与跳转。
- [x] `T22-08` 集成 / E2E / Smoke 补齐。
- [x] `T22-09` 全量 `pnpm verify`、故障注入、证据归档与文档同步。

## 7. 验收条件

### AC-01 · 结论覆盖与即时性

`APPROVE`、`REJECT`、`REMOVE` 各生成一条通知；举报触发的 `REMOVE` 同样生成；作者撤回或删除不生成；审核员本人不收到通知；审核成功后无需等待 Worker 即可看到通知。

### AC-02 · 去重、补发与失败隔离

同一审核动作重复写入、重复 Worker 扫描或并发同步都只有一条；删除通知后重新同步可在 7 天窗口内补齐；通知写入失败不影响审核状态与故事可见性。

### AC-03 · 权限与隐私

只有故事作者能读到这条通知；他人通知、非法 UUID、不存在统一 404；通知与响应不含标题、正文、审核原因、审核员 ID、举报人、email 或会话。

### AC-04 · 契约

路径数仍 54；`NotificationKind` 含 `STORY_REVIEW_DECIDED`、`NotificationTargetType` 含 `STORY`；生成客户端与 OpenAPI 完全一致。

### AC-05 · Web

作者在 `/notifications` 看到对应文案与未读红点，点击进入 `/discover/mine`；标记已处理与分页不回归；390px 与键盘可用。

### AC-06 · 回归与门禁

TASK-001～021 既有测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行 exit 0；故障注入后返回非 0 并恢复。

### AC-07 · 文档

`specs/13` 状态与 7 天补发窗口、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步；明确 `ACCOUNT_SECURITY` 与通知偏好仍未实现。

## 8. 开发步骤

1. 确认进入实现，RED：事件键、三种结论、即时写入、去重、补发、权限、契约、Web。
2. 迁移与 Prisma Client。
3. `decideStory` 返回动作 ID、`StoryReviewReader`。
4. `NotificationWriterModule` 与 Story 即时写入。
5. 同步服务与 Worker 接入。
6. 契约、客户端与 Web。
7. 集成 / E2E / Smoke、全量门禁、故障注入与证据归档。

## 9. 执行记录（已完成）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-02（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 决策 | D1–D9 全部确认（第 3 节）；D1 选择独立 Writer 模块 |
| 代码变更 | 第 20 次迁移 `20261102110000_add_story_review_notifications`（两个枚举值 + `story_review_actions(created_at)` 索引）；`notification/domain/notification.ts`；`notification/writer/`（Module / Service / Repository）；`StoryRepository.decideStory` 返回 `reviewActionId` 并新增窗口读取；`StoryReviewReader`；`StoryService` 即时写入与失败隔离；`NotificationService.syncStoryReviewDecisions`；Worker / `run-delivery-once` 接入；架构白名单；Web 文案与 `/discover/mine` 跳转；契约枚举断言 |
| 新增 / 更新测试 | 后端单元 29 文件 / 189 用例（新增 1 文件 / 3 用例，更新 1 条旧断言）；Web 单元 14 文件 / 87 用例（文案断言更新）；集成 21 文件 / 215 用例（新增 1 文件 / 8 条）；契约 54 条路径（新增两个枚举值）；Playwright 36 用例（新增 1 条，含 390px 断言）；Smoke 30 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后重跑目标用例 |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-022/verify/2026-11-02T11-04-29-360Z` |
| 未通过 / 阻塞 | 无遗留阻塞。旧单元测试曾断言 `STORY_REVIEW_DECIDED` 不是已知类型，本任务按新行为更新该断言并保留 `ACCOUNT_SECURITY` 仍被拒绝的校验；未放宽类型检查 |
| 验收结论 | **DONE · PASS** |

### 9.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 结论覆盖与即时性 | 集成：`APPROVE`、`REJECT`、举报 `REMOVE` 各一条，作者撤回 0 条；审核返回后立即读到，`createdAt` 等于审核动作时间；E2E 通过审核台操作后作者红点出现 | PASS |
| AC-02 去重、补发与失败隔离 | 集成：删除后同步补齐、二次同步 0 条、8 天前动作不补发；临时约束阻断通知插入时审核仍成功；Smoke：补发后仍只有 1 条 | PASS |
| AC-03 权限与隐私 | 集成：审核员与第三人通知为空；他人标记已处理 404；响应不含标题、正文、原因、审核员 ID、email | PASS |
| AC-04 契约 | `pnpm test:contract`：54 条路径；两个枚举值存在；生成产物与 OpenAPI 完全一致 | PASS |
| AC-05 Web | E2E：文案「你的城市故事有了结果」、页头红点、390px 无横向溢出、点击进入 `/discover/mine` 并看到故事 | PASS |
| AC-06 回归与门禁 | 后端单元 189、Web 单元 87、集成 215、契约 54、E2E 36、Smoke 30 全部通过；`pnpm verify` 9/9 PASS | PASS |
| AC-07 文档 | `specs/13`、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步；明确 `ACCOUNT_SECURITY` 与通知偏好未实现 | PASS |

补充说明：

- RED：新常量与函数不存在时单元测试 3 条失败、exit 1（`red/red-story-notification-unit.log`）。
- 故障注入：临时注释 `StoryService` 的即时写入调用，集成 4 条 FAIL、exit 1（`red/verify-failure-proof.log`）；恢复后 8/8 PASS。
- 架构：新增 `NotificationWriterModule`（只依赖 Prisma）；`StoryModule → Writer`、`NotificationModule → Story + Writer`，架构检查通过，无循环依赖。
- 契约：路径数仍 54，未新增端点；`NotificationKind` 与 `NotificationTargetType` 各增加一个值。
- 仍未实现：`ACCOUNT_SECURITY`、通知偏好、邮件、实时推送、批量已读、审核详情展示。

## 10. 下一步

等待新的任务指令。建议候选：私人内容举报证据流程（需先做最小化与审计设计）、`RESTRICT` 写入口与通用安全处置、`ACCOUNT_SECURITY` 通知，或共同手帐。未经批准不自动进入下一任务。

## 11. 后续变更记录

### 2026-11-05 · 移除规划角色 `CURATOR`（文档变更，无代码影响）

用户决定：后台账号角色不再保留「城市故事策展人 `CURATOR`（管理精选城市故事和专题）」，角色集固定为 `USER | MODERATOR | ADMIN`。

- 变更性质：**仅文档 / 产品设计变更**。`apps/`、`packages/`、`apps/api/prisma/`、`tests/`、`scripts/` 中从未出现 `CURATOR`，`UserRole` 枚举、迁移、`RolesGuard`、OpenAPI 契约与现有测试均不受影响，因此本轮不新增 RED/GREEN 代码测试。
- 同步文件：`specs/15-roles-and-permissions.md`（角色定义、权限矩阵、数据模型、R4 阶段、验收项）、`specs/02-auth.md` AUTH-09、`specs/12-safety-and-moderation.md` SAFETY-09、`specs/00-index.md`、`docs/PRD.md` §1.2、`docs/architecture.md` §14 与版本范围、`docs/testing.md` §12、`README.md`、`AGENTS.md` §4 不变量 11。
- 保留不改：`tasks/archive/*` 与 `docs/testing.md` 第 20/21 节的历史实测记录按当时状态保留（属于已归档证据）。
- 未执行：未运行 `pnpm verify` 等代码门禁（无代码变更）；仅做文档术语与交叉引用一致性检查。
- 遗留风险：`docs/architecture.md` §13.22/§13.23 的历史「仍未实现：`CURATOR`」条目按当时记录保留，阅读时以 §14 为准；若未来重新评估策展能力，需另立任务卡重做角色、数据模型与公开谓词设计。

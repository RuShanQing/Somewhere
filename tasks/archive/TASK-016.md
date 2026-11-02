# 当前开发任务 · TASK-016

状态：**DONE（TASK-016 已完成并通过门禁，等待下一任务指令）**

任务名称：**PAS-04 切片：续程邀请、新的 Passage ID 与旧共途保留**

任务类型：P0 共途 / 续程

优先级：P0

变更授权：本文件授权范围内；TASK-015 验收记录已归档到 `tasks/archive/TASK-015.md`。

## 1. 背景与目标

PRD 的 PAS-04 要求“创建新 Passage ID，旧共途内容不被改写”。TASK-014 的邀请只能来自故事，TASK-015 补上了自动完成，但仓库仍没有“从上一程发起下一程”的产品入口。

本任务只做：

```text
已完成/已归档的共途
→ 参与者发起续程邀请
→ 对方接受
→ 新的 Passage ID（ACTIVE）
→ 旧共途的主题、状态、时间、信件与日记不变
```

不实现 PAS-06 信友发起新共途、通知、共同手帐、地图渲染、角色扩展或认证改动。

## 2. 已确认的范围决策

| 决策 | 结论 |
|---|---|
| 来源 | 只能从 `COMPLETED` / `ARCHIVED` 共途发起；`ACTIVE` 返回 409 |
| 发起人 | 必须是上一程的参与者；非参与者、`ADMIN` 非参与者统一 404 |
| 接收者 | 上一程的另一名参与者；对方必须 `OPEN`，任一方向封锁拒绝 |
| 同意 | 续程仍走邀请/接受；不提供直接创建新共途的 HTTP 入口 |
| 新共途 | 新 UUID、`kind=ONE_OFF`、`ACTIVE`、两名参与者、`previous_passage_id` 指向上一程 |
| 旧共途 | 不自动归档、不改主题、不改进度、不改时间、不复制/删除信件与日记 |
| 来源字段 | 邀请必须恰好有一个来源：`story_id` 或 `previous_passage_id` |
| 重复 | 同一对用户最多一个 PENDING；除上一程外还有未归档共途时拒绝 |
| 限额 | 继承每日 2 次邀请限额 |
| 主题 | 新主题 1–80 字符；可以沿用或改写上一程主题 |
| 回链 | 新共途返回 `previousPassage`；旧共途不新增反向字段 |
| 通知 | 不做；续程邀请在 `/passages` 邀请区域可见 |

## 3. 功能范围

### 3.1 数据库

新增一次迁移 `20261031120000_add_passage_continuation`：

- `passages.previous_passage_id UUID NULL`
  - FK → `passages(id)` `ON DELETE RESTRICT`
  - `CHECK (previous_passage_id IS NULL OR previous_passage_id <> id)`
  - 索引 `(previous_passage_id)`
- `passage_invitations.story_id` 改为可空
- `passage_invitations.previous_passage_id UUID NULL`
  - FK → `passages(id)` `ON DELETE RESTRICT`
  - `CHECK ((story_id IS NOT NULL) <> (previous_passage_id IS NOT NULL))`
  - 索引 `(previous_passage_id)`
- 不新增表、不新增正文、不做数据回填。

### 3.2 后端接口

| Method | Path | 说明 |
|---|---|---|
| POST | `/api/v1/passages/:id/continue` | body 只含 `topic`；创建 PENDING 续程邀请，返回 `InvitationDto` |

规则：

- 未登录 401 `AUTH_REQUIRED`；
- 非参与者、非法 UUID、`ADMIN` 非参与者：404 `RESOURCE_NOT_ACCESSIBLE`；
- `ACTIVE` 上一程：409 `PASSAGE_STATE_CONFLICT`；
- 对方非 `OPEN`：403 `INVITATION_NOT_ALLOWED`；
- 封锁：403 `CONTACT_BLOCKED`；
- 已有 PENDING：409 `INVITATION_ALREADY_PENDING`；
- 除上一程外还有未归档共途：409 `INVITATION_STATE_CONFLICT`；
- 主题非法：422 `VALIDATION_ERROR`；
- 创建不生成明信片。

接受仍使用 `POST /api/v1/invitations/:id/accept`；事务内创建新共途并写入 `previous_passage_id`。

### 3.3 DTO / 契约

- `PassageSummaryDto` 增加 `previousPassage: { id, topic } | null`。
- `InvitationDto` 增加 `previousPassage: { id, topic } | null`。
- `CreateContinuationInvitationDto` 只含 `topic`；来源由路径解析。
- 不返回 email、正文、作者 ID、坐标、密码或会话字段。
- OpenAPI 路径从 43 增至 44；重新生成客户端。

### 3.4 Web

- `/passages/:id`：`COMPLETED/ARCHIVED` 时显示「开启下一程」；展示「续自」链接。
- 新增 `/passages/:id/continue`：旧主题上下文、下一程主题、提交、四态。
- `/passages` 邀请区域：续程邀请显示「续自：旧主题」。
- 修复同一路由组件切换 `:id` 时不重新加载的问题。
- 390px 无横向溢出、键盘可用；不显示通知/已读/倒计时。

## 4. 明确不做

- PAS-06 信友发起新共途；
- 自动归档旧共途、旧共途反向 `continuedBy` 字段、续程树/多级时间线；
- 复制旧主题、信件正文、日记或记忆；
- 通知、邀请附言、用户搜索；
- 修改 TASK-015 的自动完成规则；
- 修改故事邀请开关、认证、会话、密码、角色；
- 举报、`RESTRICTED` 写入口、地图渲染、善意接力、共同手帐。

## 5. 工作拆分

- [x] `T16-01` 任务卡、`specs/09` PASSAGE-12、`specs/00-index`、`docs/architecture`、`docs/testing` 口径。
- [x] `T16-02` RED：续程资格纯函数、创建/接受、旧共途不变、数据库来源约束、契约、E2E、Smoke。
- [x] `T16-03` 迁移与 Prisma 自关联；更新清库顺序（如需要）。
- [x] `T16-04` 邀请来源可空、续程创建服务、接受事务写入 `previous_passage_id`。
- [x] `T16-05` DTO、OpenAPI、客户端与契约。
- [x] `T16-06` Web：详情入口、续程页、邀请区域、路由参数刷新。
- [x] `T16-07` E2E、Smoke、全量 `pnpm verify`。
- [x] `T16-08` 故障注入、证据归档、文档同步。

## 6. 验收条件

### AC-01 · 创建续程邀请

Given 一段 `COMPLETED` 或 `ARCHIVED` 共途的参与者；When `POST /passages/:id/continue`；Then 201 PENDING，`previousPassage` 正确，`story=null`；ACTIVE 409；非参与者/ADMIN 404；对方非 OPEN 403；封锁 403；重复 PENDING 409；除上一程外有未归档共途 409；主题 1–80。

### AC-02 · 接受与旧共途不变

Given 接收者接受续程邀请；When 事务完成；Then 新 Passage ID 与旧 ID 不同，`previousPassage` 指向旧 ID，新共途 ACTIVE、两名参与者、`canSend=true`；旧共途主题、进度、`completedAt/archivedAt`、信件与日记不变；不自动归档旧共途。

### AC-03 · 数据库

只有一次新增迁移；空库可重放；`story_id` 可空、`previous_passage_id` 外键、来源恰好一个检查、自指检查、索引存在；无来源邀请与自指上一程被数据库拒绝。

### AC-04 · 列表与 DTO

续程邀请在 `incoming/outgoing` 中显示 `previousPassage`；故事邀请为 `null`；列表不返回 email、正文、作者 ID、坐标。

### AC-05 · Web

详情页 `COMPLETED/ARCHIVED` 可进入续程页；续程页提交后显示等待回应；邀请区域显示「续自」；接受后新详情显示「续自」并可寄信；旧详情仍显示原状态；390px 无横向溢出；键盘可用。

### AC-06 · 回归与门禁

TASK-001～015 全部测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行并 exit 0；故障注入后返回非 0 并恢复。

### AC-07 · 安全

续程不绕过封锁、接信状态、参与者校验或每日限额；`ADMIN` 无私人内容直通权限；响应/日志无 email、正文、坐标、密码或会话。

## 7. 开发步骤

1. 文档口径与任务卡。
2. RED：续程纯函数、创建/接受、旧共途不变、数据库约束、契约、E2E、Smoke。
3. 迁移与 Prisma Client。
4. 邀请来源与接受事务。
5. DTO、OpenAPI 与契约。
6. Web 页面与路由刷新。
7. E2E、Smoke、全量回归。
8. 故障注入、证据归档、文档同步。

## 8. 执行记录（完成后填写）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-10-31（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 代码变更 | 第 15 次迁移 `20261031120000_add_passage_continuation`；`passages.previous_passage_id`；`passage_invitations.story_id` 可空 + `previous_passage_id` + 来源恰好一个检查；`continuationCreateBlockReason`；`PassageInvitationService.createContinuation`；接受事务写入 `previous_passage_id`；`POST /passages/:id/continue`；`PassageSummaryDto`/`InvitationDto` 增加 `previousPassage`；`CreateContinuationInvitationDto`；Web 详情「开启下一程」「续自」、`/passages/:id/continue`、邀请区域「续自」、详情路由参数刷新；OpenAPI/客户端/契约/E2E/Smoke |
| 新增 / 更新测试 | 后端单元 22 文件 / 153 用例（新增 4 条续程资格）；Web 单元 11 文件 / 74 用例（新增 2 条续程提示）；集成 15 文件 / 153 用例（新增 1 文件 / 10 条）；契约 44 条路径（新增 1 条）；Playwright 26 用例（新增 1 条）；Smoke 24 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后再次 `pnpm verify` |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-016/final-verify.log`、`artifacts/verification/TASK-016/verify/2026-11-01T05-48-17-128Z` |
| 未通过 / 阻塞 | 无遗留阻塞。首次 E2E 暴露 `/passages/:id` 参数切换时组件复用旧详情；已增加路由参数 watch 并复跑通过 |
| 验收结论 | **DONE · PASS** |

### 8.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 创建续程 | 集成：ACTIVE 409；COMPLETED/ARCHIVED 201；非参与者/ADMIN 404；RESTING 403；封锁 403；重复 PENDING 409；另有未归档共途 409；主题 1–80 | PASS |
| AC-02 接受与旧共途不变 | 集成：新 UUID、`previousPassage` 正确、新 ACTIVE/两名参与者/`canSend=true`；旧主题、进度、完成时间不变；新共途可寄信 | PASS |
| AC-03 数据库 | 第 15 次迁移；`story_id` 可空、`previous_passage_id` 外键、来源恰好一个检查、自指检查、索引；无来源邀请与自指上一程被拒绝 | PASS |
| AC-04 列表与 DTO | 续程邀请显示 `previousPassage`；故事邀请为 `null`；字段白名单无 email/正文/作者 ID/坐标 | PASS |
| AC-05 Web | E2E：已完成详情 → 开启下一程 → 对方接受 → 新详情「续自」/旧主题链接/可寄信；旧详情仍已完成；390px 无横向溢出 | PASS |
| AC-06 回归与门禁 | 单元 153、Web 74、集成 153、契约 44、E2E 26、Smoke 24 全部通过；`pnpm verify` 9/9 PASS；故障注入 integration/E2E/Smoke FAIL、exit 1 | PASS |
| AC-07 安全 | 续程不绕过参与者、接信状态、封锁与限额；`ADMIN` 非参与者 404；响应无 email/正文/坐标/密码/会话 | PASS |

补充说明：

- RED：`continuationCreateBlockReason` 缺失时续程单元失败（`red-continuation-unit.log`）；`POST /passages/:id/continue` 未注册时集成 404（`red-continuation-api.log`）。
- 失败证明：临时在接受事务中丢弃 `previousPassageId` 后，集成续程用例、E2E 与 Smoke 均失败，`pnpm verify` 在 `test:integration`、`test:e2e`、`test:smoke` 判 FAIL、exit 1；日志 `red/verify-failure-proof.log`、`red/verify-gate-failure.log`。恢复后全量门禁 9/9 PASS。
- 设计：新共途 `kind=ONE_OFF`；旧共途不自动归档、不复制内容、不新增反向链接；续程仍走邀请/接受，没有直接创建新 Passage 的 HTTP 入口。
- 迁移：第 15 次迁移在测试库应用；开发库如未升级需运行 `pnpm db:migrate`。
- 仍未实现：PAS-06 信友发起新共途、通知、举报、角色扩展、续程树/多级时间线。

## 9. 下一步

TASK-016 已完成并验收。下一任务建议从 PAS-06 信友发起新共途、通知或举报中选择一个 P0 缺口，待批准。不自动进入下一任务。

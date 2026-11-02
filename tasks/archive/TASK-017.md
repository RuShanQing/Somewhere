# 当前开发任务 · TASK-017

状态：**DONE（TASK-017 已完成并通过门禁，等待下一任务指令）**

任务名称：**PAS-06 信友发起新共途（复用 PAS-04 续程链路）**

任务类型：P0 共途 / 信友

优先级：P0

变更授权：本文件授权范围内；TASK-016 验收记录已归档到 `tasks/archive/TASK-016.md`。

## 1. 背景与目标

PRD 的 PAS-06 要求“信友发起新共途”，并明确仍需满足接信、频率、屏蔽与双方同意规则。TASK-010 完成双向信友，TASK-014 完成故事来源邀请，TASK-016 完成从已完成/已归档共途发起续程。仓库仍没有从信友关系进入新共途的产品入口。

本任务只做：

```text
已建立（ACTIVE）的信友
→ 从 /penpals 进入「发起新共途」
→ 服务端取双方最近一段已结束共途作为上一程
→ 创建 PENDING 续程邀请
→ 对方接受
→ 新的 Passage ID（ACTIVE）
→ 旧共途、旧信件、旧日记不变
```

不实现通知、独立 `source=PENPAL` 数据模型、共同手帐、地图渲染、举报、角色扩展或认证改动。

## 2. 已确认的范围决策

| 决策 | 结论 |
|---|---|
| 来源 | 只允许 `derivePenpalStatus = ACTIVE` 的信友；单方同意、已撤销、非信友统一 404 |
| 语义 | PAS-06 是“从信友关系进入，接在双方最近一段已结束共途之后”；复用 PAS-04 续程 |
| 上一程 | 由服务端选择 `COMPLETED/ARCHIVED` 中 `completedAt/archivedAt` 较晚的一段；客户端不传 `previousPassageId` |
| 数据模型 | 不新增迁移、表、列或枚举；邀请仍写 `story_id=NULL`、`previous_passage_id=上一程` |
| 发起人 | 必须是有效信友；自己 422；`ADMIN` 非信友同样 404 |
| 接收者 | 信友对方；必须 `receptionMode=OPEN`；任一方向封锁拒绝 |
| 同意 | 仍走邀请/接受；不提供直接创建共途的 HTTP 入口 |
| 新共途 | 新 UUID、`kind=ONE_OFF`、`ACTIVE`、两名参与者、`previous_passage_id` 指向上一程 |
| 旧共途 | 不自动归档、不改主题、不改进度、不改时间、不复制/删除信件与日记 |
| 重复 | 同一对用户最多一个 PENDING；除上一程外还有未归档共途时拒绝 |
| 限额 | 继承每日 2 次邀请限额，所有来源共享 |
| 主题 | 1–80 字符；可以沿用上一程主题，也可以写新主题 |
| 响应 | 新接口只返回 `{ id, state, expiresAt }`，不跨模块导入完整 `InvitationDto` |
| Web 预判 | 不新增 `canStartPassage` 字段；先由服务端 409 + 友好文案处理 |
| 撤销信友 | 不自动取消已经发出的具体邀请；拒绝/取消/封锁仍可用；共途内通信由参与者许可与封锁独立控制 |
| 通知 | 不做；邀请在 `/passages` 邀请区域可见 |

## 3. 功能范围

### 3.1 数据库

**无迁移。** 复用现有：

- `passages.previous_passage_id`；
- `passage_invitations.story_id`（可空）、`previous_passage_id`、`pending_pair_key`；
- 既有“来源恰好一个”“同一对用户最多一个 PENDING”“接受事务创建唯一共途”约束。

### 3.2 后端接口

| Method | Path | 说明 |
|---|---|---|
| POST | `/api/v1/penpals/:counterpartId/passage-invitations` | body 只含 `topic`；创建 PENDING 续程邀请，返回 `{ id, state, expiresAt }` |

规则：

- 未登录 401 `AUTH_REQUIRED`；
- 自己 422 `VALIDATION_ERROR`；
- 非有效信友、非法 UUID、`ADMIN` 非信友：404 `RESOURCE_NOT_ACCESSIBLE`；
- 对方非 `OPEN`：403 `INVITATION_NOT_ALLOWED`；
- 封锁：403 `CONTACT_BLOCKED`；
- 已有 PENDING：409 `INVITATION_ALREADY_PENDING`；
- 除上一程外还有未归档共途：409 `INVITATION_STATE_CONFLICT`；
- 每日第 3 次：429 `RATE_LIMITED`；
- 主题非法：422 `VALIDATION_ERROR`；
- 创建不生成明信片。

接受仍使用 `POST /api/v1/invitations/:id/accept`；事务内创建新共途并写入 `previous_passage_id`。

### 3.3 DTO / 契约

- 新增 `CreatePenpalPassageInvitationDto`，只含 `topic`。
- 新增 `PenpalPassageInvitationDto`，只含 `id/state/expiresAt`。
- `PassageReader` 增加只读 `findLatestEndedWith(userId, counterpartId)`，只返回 `{ id, topic }`。
- 不返回 email、正文、作者 ID、坐标、密码或会话字段。
- OpenAPI 路径从 44 增至 45；重新生成客户端。

### 3.4 Web

- `/penpals` 的「已建立」卡片增加「发起新共途」；收到/发出的请求不显示。
- 新增 `/penpals/:counterpartId/passage`：对方上下文、主题输入、提交、四态。
- `/passages` 邀请区域继续用「续自：上一程主题」；不新增分支。
- 提交成功后提示等待回应，并可前往 `/passages` 查看。
- 390px 无横向溢出、键盘可用；不显示通知/已读/倒计时。

## 4. 明确不做

- 独立 `source=PENPAL` 枚举、迁移或数据回填；
- 通知、邀请附言、用户搜索、按邮箱/昵称邀请；
- 直接创建共途（`POST /passages`）或手动完成端点；
- 多人共途、群聊、群组邀请；
- 共同手帐、续程树/多级时间线、旧共途反向链接；
- 举报、`RESTRICTED` 写入口、角色扩展、后台用户管理；
- 地图渲染、善意接力、完整 Profile；
- 注册、登录、密码、会话、邮箱验证、找回密码、账号删除；
- 修改 TASK-010 信友规则、TASK-014 邀请规则、TASK-015 自动完成规则、TASK-016 续程规则。

## 5. 工作拆分

- [x] `T17-01` 任务卡、`specs/09` PASSAGE-13、`specs/10` PENPAL-08、`specs/00-index`、`docs/architecture`、`docs/testing` 口径。
- [x] `T17-02` RED：信友资格纯函数、最近已结束共途选择、接口 404、契约缺路径、E2E 缺路由。
- [x] `T17-03` GREEN 后端：`PassageReader.findLatestEndedWith`、导出 `PassageInvitationService`、`PenpalService.startPassage`、Controller、DTO。
- [x] `T17-04` 契约、OpenAPI、客户端生成与契约断言。
- [x] `T17-05` Web：`/penpals` 入口、新页面、错误文案、路由与响应式。
- [x] `T17-06` 集成 / E2E / Smoke 补齐；旧回归。
- [x] `T17-07` 全量 `pnpm verify`、故障注入、证据归档。
- [x] `T17-08` 文档同步与验收记录。

## 6. 验收条件

### AC-01 · 创建邀请

Given 两名用户是 ACTIVE 信友且有至少一段已结束共途；When `POST /penpals/:counterpartId/passage-invitations`；Then 201 PENDING，`storyId=NULL`，`previousPassageId` 为最近一段，`pendingPairKey` 非空，不创建明信片；自己 422；非信友/单方/已撤销/`ADMIN` 非信友 404；对方 `RESTING` 403；封锁 403；重复 PENDING 409；另有未归档共途 409；第 3 次 429；主题 1–80。

### AC-02 · 接受与旧共途不变

Given 接收者接受邀请；When 事务完成；Then 新 Passage ID 与旧 ID 不同，`previousPassage` 指向旧 ID，新共途 ACTIVE、两名参与者、`canSend=true`；旧共途主题、进度、`completedAt/archivedAt`、信件与日记不变；不自动归档旧共途；不自动改变信友状态或参与者许可。

### AC-03 · 数据库

无新增迁移；空库可重放既有迁移；`passage_invitations` 来源检查、自指检查与 `pending_pair_key` 唯一约束仍有效；无来源邀请与自指上一程被数据库拒绝。

### AC-04 · 契约与响应

新增 1 条路径（44 → 45）；`CreatePenpalPassageInvitationDto` 只含 `topic`；`PenpalPassageInvitationDto` 只含 `id/state/expiresAt`；响应无 email、正文、昵称、坐标、密码或会话字段。

### AC-05 · Web

`/penpals` 已建立卡片可进入新页面；提交后显示等待回应；`/passages` 显示「续自：上一程主题」；接受后新详情显示「续自」并可寄信；旧详情仍显示原状态；390px 无横向溢出；键盘可用。

### AC-06 · 回归与门禁

TASK-001～016 全部测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行并 exit 0；故障注入后返回非 0 并恢复。

### AC-07 · 安全

有效信友、接信状态、封锁、每日限额、PENDING、未归档共途检查不被绕过；`ADMIN` 无私人内容直通权限；撤销信友不自动取消已发出的具体邀请（拒绝/取消/封锁仍可用）；响应/日志无 email、正文、坐标、密码或会话。

## 7. 开发步骤

1. 文档口径与任务卡。
2. RED：纯函数、接口、契约、E2E。
3. 后端读取最近已结束共途与信友入口。
4. DTO、OpenAPI 与契约。
5. Web 页面与路由。
6. 集成/E2E/Smoke 与全量回归。
7. 故障注入、证据归档、文档同步。

## 8. 执行记录（已完成）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-01（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 代码变更 | 本任务无迁移；`penpal/domain/penpal-passage.ts`；`passage/domain/passage-continuation.ts`；`PassageRepository.listEndedBetween`；`PassageReader.findLatestEndedWith`；`PassageModule` 导出 `PassageInvitationService`；`PenpalService.startPassage`；`POST /penpals/:counterpartId/passage-invitations`；`CreatePenpalPassageInvitationDto` / `PenpalPassageInvitationDto`；Web `/penpals/:counterpartId/passage`、`/penpals` 入口、错误文案；OpenAPI/客户端/契约/E2E/Smoke |
| 新增 / 更新测试 | 后端单元 24 文件 / 162 用例（新增 2 文件 / 9 用例）；Web 单元 11 文件 / 76 用例（新增 2 条）；集成 16 文件 / 164 用例（新增 1 文件 / 11 条）；契约 45 条路径（新增 1 条）；Playwright 27 用例（新增 1 条）；Smoke 25 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后再次 `pnpm verify` |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-017/final-verify.log`、`artifacts/verification/TASK-017/verify/2026-11-01T08-21-59-437Z` |
| 未通过 / 阻塞 | 无遗留阻塞。首次 E2E 归档断言因标题与状态文案同时匹配而失败，改为 `.form-status` 后通过 |
| 验收结论 | **DONE · PASS** |

### 8.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 创建邀请 | 集成：ACTIVE 信友 201；自己 422；单方/已撤销/非信友/ADMIN 非信友 404；RESTING 403；封锁 403；重复 PENDING 409；另有未归档共途 409；主题 1/80/81；第 3 次 429；不创建明信片 | PASS |
| AC-02 接受与旧共途不变 | 集成：新 UUID、`previousPassage` 正确、ACTIVE、两名参与者、`canSend=true`；旧主题/进度/完成时间/参与者许可/日记/明信片不变；新共途可寄信 | PASS |
| AC-03 数据库 | 无迁移；数据库仍拒绝无来源邀请与自指上一程；`pending_pair_key` 唯一约束生效 | PASS |
| AC-04 契约与响应 | 45 条路径；`CreatePenpalPassageInvitationDto` 只含 `topic`；`PenpalPassageInvitationDto` 只含 `id/state/expiresAt`；无 email/正文/昵称/坐标/密码/会话 | PASS |
| AC-05 Web | E2E：有效信友 → 发起新共途 → 对方接受 → 新详情「续自」/可寄信 → 旧详情仍已完成 → 390px 无横向溢出；键盘可聚焦入口 | PASS |
| AC-06 回归与门禁 | 单元 162、Web 76、集成 164、契约 45、E2E 27、Smoke 25 全部通过；`pnpm verify` 9/9 PASS；故障注入 integration/E2E/Smoke FAIL、exit 1 | PASS |
| AC-07 安全 | 有效信友、接信状态、封锁、限额、PENDING、未归档共途均不可绕过；`ADMIN` 非信友 404；撤销信友后具体邀请仍可接受、封锁后接受 403；响应无 email/正文/坐标/密码/会话 | PASS |

补充说明：

- RED：纯函数缺失时单元测试失败（`red/red-penpal-passage-unit.log`）；接口未实现时集成 11 条失败（`red/red-penpal-passage-api.log`）；契约缺路径（`red/red-penpal-passage-contract.log`）；E2E 缺「发起新共途」入口（`red/red-penpal-passage-e2e.log`）。
- 失败证明：临时在接受事务中丢弃 `previousPassageId` 后，集成、E2E 与 Smoke 均失败，`pnpm verify` exit 1；日志 `red/verify-failure-proof.log`。恢复后全量门禁 9/9 PASS。
- 设计：PAS-06 复用 PASSAGE-12 的续程邀请与接受事务；服务端选择双方最近一段已结束共途；不新增 `source=PENPAL`、不新增迁移、不复制旧内容。
- 撤销信友不自动取消已发出的具体邀请；共途内通信由 `passage_participants` 与封锁独立控制。该语义已由集成用例锁定。
- 仍未实现：独立 `source=PENPAL` 模型、通知、举报、续程树/反向链接、共同手帐。

## 9. 下一步

TASK-017 已完成并验收。下一任务建议从 SEC-01 举报与通用安全处置、通知或角色扩展中选择一个剩余缺口，待批准。不自动进入下一任务。

# 当前开发任务 · TASK-023

状态：**DONE（TASK-023 已完成并通过门禁，等待下一任务指令）**

任务名称：**NOTICE-07 切片：账号安全通知 `ACCOUNT_SECURITY`**

任务类型：P0 通知

优先级：P0

变更授权：用户于 2026-11-05 明确同意按推荐顺序执行本任务；TASK-022 已归档到 `tasks/archive/TASK-022.md`。

## 1. 背景与目标

`specs/13` NOTICE-02 把三种通知列为 P0，前两种已由 TASK-019（`POSTCARD_DELIVERED`）与 TASK-022（`STORY_REVIEW_DECIDED`）实现，`ACCOUNT_SECURITY` 一直空缺。

本任务只做一件最小且真实可触发的事：

```text
已登录用户 A 在另一处成功登录
→ 单活动会话规则撤销 A 原来的活动会话
→ 同一事务之后为 A 写入一条 ACCOUNT_SECURITY 通知
→ 通知只说明「账号在别处登录」，不带设备、IP、城市、邮箱或会话值
→ 同一新会话只产生一条；首次登录、主动退出、会话过期都不产生
```

不实现密码修改、找回密码、邮箱验证、异地/设备识别、IP 或 User-Agent 采集、邮件推送、通知偏好与实时提醒。

## 2. 与既有规范的关系

| 来源 | 要求 | 本任务处理 |
|---|---|---|
| `specs/13` NOTICE-02 | `ACCOUNT_SECURITY` 属 P0，不包含凭证与明文密码 | 只写入事件类型与自己的用户 ID |
| `specs/13` NOTICE-03 | 同一事件只生成一条；不提前预览正文；不施压 | `(user_id, kind, event_key)` 唯一键，事件键含新会话 ID |
| `specs/13` NOTICE-04 | 复用既有列表 / 未读数 / dismiss 端点 | 不新增 HTTP 端点，路径数仍 54 |
| `specs/02` AUTH | 单活动会话：登录成功后撤销其他活动会话 | 复用 `SessionService.rotateForUser`，不改变登录语义 |
| `specs/15` ROLE-08 | 后台角色不获得私人内容直通权限 | 通知不含任何私人内容，`ADMIN` 也读不到他人通知 |
| `AGENTS.md` §4 不变量 9 | 不收集精确位置与实时定位 | 不采集 IP、User-Agent、设备指纹或城市 |

## 3. 已确认决策（2026-11-05，用户授权按推荐执行）

| 编号 | 决策 | 结论 |
|---|---|---|
| R23-D1 | 唯一触发源 | 只有「登录成功且撤销了至少一个仍然有效的活动会话」才通知；首次登录、主动退出、会话自然过期都不通知 |
| R23-D2 | 有效会话判定 | 仅统计 `revoked_at IS NULL AND expires_at > now` 的会话；过期会话不触发通知，也不再写入 `revoked_at` |
| R23-D3 | 事件键 | `account_security:session_replaced:<newSessionId>`，每次登录唯一，重复写入由唯一键去重 |
| R23-D4 | 写入时机 | 会话轮换成功后 best-effort 立即写入；失败只记结构化日志，不影响登录结果 |
| R23-D5 | 补发 | 不做 Worker 对账：`sessions.revoked_at` 无法区分「被新登录顶替」与「主动退出」，派生会造假 |
| R23-D6 | 跳转目标 | 新增 `NotificationTargetType.ACCOUNT`，`target_id` 为本人用户 ID；Web 链接 `/settings` |
| R23-D7 | 内容最小化 | 不保存、不返回登录时间之外的信息；不出现 email、会话值、IP、UA、设备、城市 |
| R23-D8 | 模块方向 | `AuthModule → NotificationWriterModule`（Writer 只依赖 Prisma），避免 `Auth ⇄ Notification` 循环 |

## 4. 功能范围

### 4.1 数据库

新增第 21 次迁移：

- `NotificationKind` 增加 `ACCOUNT_SECURITY`；
- `NotificationTargetType` 增加 `ACCOUNT`；
- 不新增表、不改列、不回填、不在同一迁移中写入新枚举值。

### 4.2 后端

**领域层**（`notification/domain/notification.ts`）：

- `NOTIFICATION_KINDS` 增加 `ACCOUNT_SECURITY`，`NOTIFICATION_TARGET_TYPES` 增加 `ACCOUNT`；
- 新增 `accountSecuritySessionReplacedEventKey(sessionId)` 与 `ACCOUNT_SECURITY_EVENT_PREFIX = 'account_security:session_replaced'`，长度在 `VARCHAR(120)` 内。

**Writer**：

- `NotificationWriter.createAccountSecurity({ userId, sessionId, createdAt })`，内部 `createMany({ skipDuplicates: true })`；
- 仓储只写 `kind/targetType=ACCOUNT/targetId=userId/eventKey/createdAt`。

**Auth**：

- `SessionRepository.revokeOthers` 只撤销 `expires_at > now` 的活动会话，并返回数量；
- `SessionService.rotateForUser` 返回 `{ session, revokedCount }`；
- `AuthService.login` 在 `revokedCount > 0` 时调用 Writer，`try/catch` 记录 `account_security_notification_failed userId=…`；
- `AuthModule` 导入 `NotificationWriterModule`。

### 4.3 契约

- 路径数仍为 54；`NotificationKind` 与 `NotificationTargetType` 各增加一个值；
- `packages/api-client` 重新生成；契约检查断言新枚举值，并断言通知 DTO 仍不含 email、会话、IP、UA。

### 4.4 Web

- `notificationLabel` 增加「你的账号在别处登录」；
- `ACCOUNT` 目标链接 `/settings`；
- 列表、未读红点、标记已处理与分页复用现状，不新增页面；
- 通知页说明文字补充「账号安全提醒只说明发生了什么，不含设备与位置」。

### 4.5 架构检查

- 无需新增白名单条目（Writer 模块已存在）；`tests/architecture/check-boundaries.mjs` 保持通过。

## 5. 明确不做

- 密码修改、找回密码、邮箱验证、账号删除；
- 登录失败次数、异地登录、设备指纹、IP、User-Agent、城市识别；
- `ACCOUNT_SECURITY` 的其他触发源（角色变更、封锁、举报处理）；
- Worker 补发、邮件、实时推送、通知偏好、批量已读；
- 通知详情页与安全操作入口；
- 任何私人内容、凭证或邮箱字段。

## 6. 工作拆分

- [x] `T23-01` 归档 TASK-022，确认决策 R23-D1～D8。
- [x] `T23-02` RED：领域事件键、集成两条登录、契约枚举、Web 文案。
- [x] `T23-03` 第 21 次迁移与 Prisma Client。
- [x] `T23-04` Writer 写入入口与 Auth 即时通知、失败隔离。
- [x] `T23-05` 契约、客户端与 Web 文案 / 跳转。
- [x] `T23-06` 集成 / E2E / Smoke 补齐。
- [x] `T23-07` 全量 `pnpm verify`、故障注入、证据归档与文档同步。

## 7. 验收条件

### AC-01 · 触发与幂等

已登录用户在别处成功登录后，本人恰好收到一条 `ACCOUNT_SECURITY`；首次登录、主动退出、过期会话不产生；同一新会话重复写入仍只有一条；第 2 次被顶替产生第 2 条。

### AC-02 · 失效隔离

通知写入失败不影响登录成功与 Cookie 下发；旧会话仍被正确撤销；日志不含会话值、email 或密码。

### AC-03 · 权限与隐私

只有本人能读到这条通知；他人列表为空、标记已处理 404；响应与数据库行不含 email、会话值、IP、UA、设备、城市、正文。

### AC-04 · 契约

路径数仍 54；`NotificationKind` 含 `ACCOUNT_SECURITY`、`NotificationTargetType` 含 `ACCOUNT`；生成客户端与 OpenAPI 完全一致。

### AC-05 · Web

`/notifications` 显示「你的账号在别处登录」并链接 `/settings`；未读红点、标记已处理、分页与 390px 布局不回归。

### AC-06 · 回归与门禁

TASK-001～022 既有测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行 exit 0；故障注入后返回非 0 并恢复。

### AC-07 · 文档

`specs/13` NOTICE-07、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步；明确仍不实现密码修改、设备识别与通知偏好。

## 8. 开发步骤

1. RED：领域事件键、两条登录的集成断言、契约枚举、Web 文案。
2. 第 21 次迁移与 Prisma Client。
3. Writer 写入与 Auth 即时通知。
4. 契约、客户端与 Web。
5. E2E / Smoke、全量门禁、故障注入与证据归档。

## 9. 执行记录

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-05（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 决策 | R23-D1～D8 全部按第 3 节执行；唯一触发源为「登录顶替有效旧会话」 |
| 代码变更 | 第 21 次迁移 `20261105120000_add_account_security_notifications`（两个枚举值）；`notification/domain/notification.ts` 新增类型、前缀与事件键；`NotificationWriter` / 仓储新增 `createAccountSecurity`；`SessionRepository.revokeOthers` 只撤销有效会话并返回数量；`SessionService.rotateForUser` 返回 `{ session, revokedCount }`；`AuthService.login` 即时写入与失败隔离；`AuthModule` 导入 `NotificationWriterModule`；Web 文案与 `/settings` 跳转；契约枚举断言 |
| 新增 / 更新测试 | 后端单元 30 文件 / 192 用例（新增 1 文件 / 3 用例，更新 1 条旧断言）；Web 单元 14 文件 / 87 用例（新增 1 条断言）；集成 22 文件 / 221 用例（新增 1 文件 / 6 条）；契约 54 条路径（新增两个枚举值）；Playwright 37 用例（新增 1 条）；Smoke 31 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后重跑目标用例 |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-023/verify/2026-11-05T03-24-30-500Z` |
| 未通过 / 阻塞 | 无。旧单元测试曾断言 `ACCOUNT_SECURITY` 不是已知类型，本任务按新行为更新并保留未知类型仍被拒绝的校验 |
| 验收结论 | **DONE · PASS** |

### 9.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 触发与幂等 | 集成：别处登录后本人恰好一条、`target.type=ACCOUNT`、旧会话 401；注册/退出/过期会话 0 条；连续两次顶替 2 条且事件键不同 | PASS |
| AC-02 失效隔离 | 集成：临时约束阻断通知插入时登录仍 201、新会话可用、旧会话仍 401；日志只含 userId | PASS |
| AC-03 权限与隐私 | 集成：他人列表为空、他人 dismiss 404；响应不含 email、会话值、IP、UA、城市 | PASS |
| AC-04 契约 | `pnpm test:contract`：54 条路径；`ACCOUNT_SECURITY` 与 `ACCOUNT` 存在；生成产物与 OpenAPI 一致 | PASS |
| AC-05 Web | E2E：第二上下文登录后 `/notifications` 显示「你的账号在别处登录」、未读红点 1、页面无 email，点击进入 `/settings` | PASS |
| AC-06 回归与门禁 | 后端单元 192、Web 单元 87、集成 221、契约 54、E2E 37、Smoke 31 全部通过；`pnpm verify` 9/9 PASS | PASS |
| AC-07 文档 | `specs/13` NOTICE-07、`specs/02` AUTH-05、`specs/00-index`、`docs/architecture` §13.25、`docs/testing` §23、`README`、任务卡同步 | PASS |

补充说明：

- RED：实现前领域单测 3 条失败（`accountSecuritySessionReplacedEventKey is not a function`）、Web 文案断言 1 条失败；红灯终端输出未单独归档，最终以绿灯与故障注入为准。
- 故障注入：临时跳过 `AuthService` 的即时通知调用，账号安全集成用例 3 条 FAIL、exit 1（`artifacts/verification/TASK-023/red/verify-failure-proof.log`）；恢复后 6/6 PASS。
- 实现偏差：`api-client:generate` 只在找不到 `dist/tools/export-openapi.js` 时才构建，首次生成用了旧的编译产物；改为先 `pnpm --filter @somewhere/api build` 再生成后契约通过。脚本本身未改。
- 仍未实现：密码修改、找回密码、邮箱验证、登录失败提醒、设备/异地识别、通知偏好、邮件与实时推送。

## 10. 下一步

等待新的任务指令。候选：Web 健壮性切片（全局错误恢复、chunk 失效、可访问性与 bundle 门禁）、私人内容举报证据流程、`RESTRICT` 写入口、共同手帐。未经批准不自动进入下一任务。

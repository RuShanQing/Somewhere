# 当前开发任务 · TASK-019

状态：**DONE（TASK-019 已完成并通过门禁，等待下一任务指令）**

任务名称：**NOTICE-01 切片：明信片送达站内通知、通知中心与未读红点**

任务类型：P0 通知

优先级：P0

变更授权：本文件授权范围内；TASK-018 验收记录已归档到 `tasks/archive/TASK-018.md`。

## 1. 背景与目标

`specs/13-notifications.md` 把“来信通知”列为 P0，但仓库至今没有任何通知实现：TASK-004 的 Worker 只把在途信改为已送达，不产生任何提示；用户只能自己刷新邮局页面才发现新来信。TASK-018 之后，`specs/00-index.md` 把下一任务建议为“私人内容举报证据流程、`RESTRICT`、通知或角色扩展”四选一，经确认选择通知。

本任务只做：

```text
Worker 投递一封明信片（IN_TRANSIT → DELIVERED）
→ 收件人得到一条站内通知 POSTCARD_DELIVERED
→ 通知不含正文、昵称、城市或寄件人 ID，只指向明信片 ID
→ 重复 / 并发 Worker 扫描仍只有一条
→ 收件人在 /notifications 看到列表，在页头看到未读红点
→ 标记已处理后未读数减少，通知仍可回看
```

不实现审核结论通知、账号安全通知、通知偏好、邮件发送、实时推送，也不改动任何既有业务规则。

## 2. 已确认的范围决策

| 决策 | 结论 |
|---|---|
| 通知类型 | 只做 `POSTCARD_DELIVERED`；`STORY_REVIEW_DECIDED`、`ACCOUNT_SECURITY` 留后续任务 |
| 目标类型 | 只做 `POSTCARD`；多态字段预留，不开放第二种 target |
| 生成时机 | Worker 投递后派生同步；投递失败无通知，通知写入失败下一轮补 |
| 一致性 | 秒级最终一致；不为通知引入跨模块事务 |
| 幂等 | 唯一键 `(user_id, kind, event_key)` + `skipDuplicates`；`event_key = postcard_delivered:<postcardId>` |
| 内容最小化 | 通知只存 `user_id / kind / target / event_key / 时间`；不存正文、昵称、城市、寄件人 ID |
| 收件人 | 只有明信片收件人得到通知；寄件人不得看见对方的通知 |
| 未读 | `dismissed_at IS NULL` 即未读；未读数只统计本人 |
| 已读语义 | 只有“标记已处理”，没有“全部已读”“自动已读”或按时间窗自动清除 |
| 已处理通知 | 仍出现在列表，带 `dismissedAt`，可回看，不能再次标记 |
| 权限 | 仅本人；他人通知、非法 UUID、不存在统一 404 |
| 通知与读取权 | 通知不构成第二条内容通道；点击后仍走 `GET /postcards/:id` 原有权限 |
| 生成窗口 | 最近 7 天已送达记录；按 `deliveredAt` 升序；重复扫描由唯一键去重 |
| 实时性 | 不做 SSE / WebSocket / 推送；页头未读数在路由切换与操作后刷新 |
| 认证 | 不改注册、登录、密码、会话、角色；仅新增一个受保护资源与回归 |

## 3. 功能范围

### 3.1 数据库

新增一次迁移 `20261101120000_add_notifications`（第 17 次）：

- 枚举 `NotificationKind`：`POSTCARD_DELIVERED`。
- 枚举 `NotificationTargetType`：`POSTCARD`。
- 表 `notifications`：
  - `id UUID PK`
  - `user_id UUID NOT NULL` FK → `users(id)` `ON DELETE CASCADE`
  - `kind NotificationKind NOT NULL`
  - `target_type NotificationTargetType NOT NULL`
  - `target_id UUID NOT NULL`（多态引用，不建 `postcards` 外键）
  - `event_key VARCHAR(120) NOT NULL`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `dismissed_at TIMESTAMPTZ NULL`
- 约束：
  - 唯一键 `(user_id, kind, event_key)`；
  - 检查 `dismissed_at IS NULL OR dismissed_at >= created_at`。
- 索引：`(user_id, created_at DESC, id DESC)`。
- 不新增回复表、偏好表、邮件队列表；不回填历史信件；不修改既有业务表。

### 3.2 后端接口

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/notifications?cursor=&limit=` | 登录用户 | 本人通知列表，按创建时间倒序；返回 `items`、`nextCursor`、`unreadCount` |
| GET | `/api/v1/notifications/unread-count` | 登录用户 | 页头未读红点；返回 `{ unreadCount }` |
| POST | `/api/v1/notifications/:id/dismiss` | 登录用户 | 标记已处理；幂等；返回 `{ id, dismissedAt }` |

规则：

- 未登录 401 `AUTH_REQUIRED`；
- 他人通知、不存在、非法 UUID：404 `RESOURCE_NOT_ACCESSIBLE`；
- `limit` 非整数或超出 1–50：422 `VALIDATION_ERROR`；`cursor` 无法解码：422；
- 重复 dismiss 幂等，返回首次 `dismissedAt`，不新增行、不报错；
- 列表与未读数都只含本人；响应不含 email、密码、会话、正文、昵称、城市、坐标、寄件人 ID；
- 通知不改变明信片状态、不改变读取权、不改变未读数以外的任何业务字段。

### 3.3 DTO / 契约

- `NotificationTargetDto`：`type`、`id`。
- `NotificationDto`：`id`、`kind`、`target`、`createdAt`、`dismissedAt`。
- `NotificationListDto`：`items`、`nextCursor`、`unreadCount`。
- `NotificationUnreadCountDto`：`unreadCount`。
- `NotificationDismissResponseDto`：`id`、`dismissedAt`。
- `NotificationListQueryDto`：`cursor?`、`limit?`。
- OpenAPI 路径从 48 增至 51；重新生成客户端并更新契约检查。

### 3.4 生成链路

- `PostcardModule.PostcardReader` 新增窄读取接口 `listDeliveredBetween(from, to)`：只返回 `{ postcardId, receiverId, deliveredAt }`，不返回正文、寄件人、城市。
- `NotificationModule.NotificationService.syncDeliveredPostcards(now?)`：按 7 天窗口读取已送达记录，生成 `event_key`，`createMany({ skipDuplicates: true })`，返回新增条数。
- `src/worker/main.ts` 在 `deliverDue()` 之后调用一次，独立 `try/catch`：通知失败只记结构化日志，不回滚投递、不阻塞双城日记。
- `src/tools/run-delivery-once.ts` 同样调用，输出新增 `notifications` 字段。
- 不新增 Worker 进程、队列、定时器或第三方服务。

### 3.5 Web

- 新增 `/notifications`：列表、加载态、空态、错误态与重试、标记已处理、加载更多、390px 无横向溢出、键盘可达。
- 页头“通知”入口带未读红点：数字 + `aria-label="未读通知 N 条"`；`0` 时不显示。
- 通知文案只说“有一封信到了”，不出现寄件人昵称、城市、正文摘要。
- 点击通知进入 `/postcards/:id`；该信不可读时由详情页原有 404 提示兜底。
- 未读数在进入页面、标记已处理、路由切换后刷新；不使用 `localStorage` 记录已读。

## 4. 明确不做

- `STORY_REVIEW_DECIDED`、`ACCOUNT_SECURITY`、通知偏好、邮件/SMTP、批量已读、通知删除、通知搜索；
- SSE / WebSocket / 浏览器推送 / 移动推送；
- 任何新的明信片、故事、共途、信友、记忆业务；
- 私人内容举报、证据读取、`RESTRICT`、`MODERATOR`、角色管理、`moderation_actions`；
- 修改认证、会话、Origin、限流、投递延迟公式、封锁、故事审核与记忆权限；
- 在通知中携带正文或任何可用于绕过既有读取权的字段；
- 地图渲染技术；只做既有可见性回归，不展开共途邀请专项测试。

## 5. 工作拆分

- [x] `T19-01` 归档 TASK-018；任务卡、`specs/13` NOTICE-06、`specs/00-index`、`docs/architecture`、`docs/testing`、`README` 口径。
- [x] `T19-02` RED：通知纯函数、接口、契约、E2E 失败用例。
- [x] `T19-03` 迁移与 Prisma：`notifications` 表、枚举、唯一键、检查、索引；清库顺序。
- [x] `T19-04` 后端窄读：`PostcardReader.listDeliveredBetween` 与仓储查询。
- [x] `T19-05` 后端接口：`NotificationRepository`、`NotificationService`、列表 / 未读数 / dismiss。
- [x] `T19-06` Worker 接入：`worker/main.ts`、`run-delivery-once.ts`。
- [x] `T19-07` DTO、OpenAPI（48 → 51）、客户端、Web 通知页与未读红点。
- [x] `T19-08` 集成 / E2E / Smoke 补齐、全量 `pnpm verify`、故障注入、证据与文档同步。

## 6. 验收条件

### AC-01 · 通知生成

Given 一封已到期明信片；When 运行真实投递；Then 收件人恰好一条 `POSTCARD_DELIVERED`，寄件人 0 条；投递前投递不产生通知。

### AC-02 · 幂等与并发

Given 已生成一条通知；When 连续两次、并发两次执行同步；Then 数据库仍只有一条，第二次返回新增 0，不抛错。

### AC-03 · 接口与权限

匿名三个接口 401；本人列表按时间倒序；他人通知读取与 dismiss 均 404；非法 UUID 404；非法 `limit` / `cursor` 422；重复 dismiss 幂等返回同一 `dismissedAt`；`unreadCount` 只统计本人未处理通知。

### AC-04 · 数据库

只有一次新增迁移；空库可重放；枚举、表、唯一键、检查、索引存在；无回填；不修改既有业务表；清库顺序包含 `notifications`；数据库拒绝重复 `(user_id, kind, event_key)` 与 `dismissed_at < created_at`。

### AC-05 · 内容最小化

通知响应与数据库行都不含正文、昵称、城市、坐标、寄件人 ID、密码、会话；通知列表不是第二条内容通道；点击后仍走 `GET /postcards/:id` 权限。

### AC-06 · Web

`/notifications` 四态完整；标记已处理后列表与未读数同步更新；刷新后保持；页头红点在未读 > 0 时显示数字、0 时隐藏；390px 无横向溢出；键盘可操作；无催促回复、已读回执或连续通信天数。

### AC-07 · 安全与回归

`ADMIN` 不因角色获得他人通知；封锁、故事审核、举报、投递、共途自动完成、双城日记、信友与认证回归保持通过；Worker 通知失败不回滚投递。

### AC-08 · 门禁与文档

`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行 exit 0；故障注入后返回非 0 并恢复；`specs/13`、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步。

## 7. 开发步骤

1. 文档口径与任务卡。
2. RED：纯函数、接口、契约、E2E。
3. 迁移与 Prisma Client。
4. 窄读接口与通知模块。
5. Worker 与单次投递工具接入。
6. DTO、OpenAPI 与客户端。
7. Web 通知页与未读红点。
8. 集成 / E2E / Smoke、全量门禁、故障注入与证据归档。

## 8. 执行记录（已完成）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-01（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 代码变更 | 第 17 次迁移 `20261101120000_add_notifications`；`notifications` 表、2 个枚举、唯一键、检查与索引；`notification/domain/notification.ts`、`NotificationRepository`、`NotificationService`、`NotificationsController`；`PostcardReader.listDeliveredBetween` 与仓储查询；Worker 与 `run-delivery-once` 接入派生同步；`NotificationDto`/`NotificationListDto`/`NotificationUnreadCountDto`/`NotificationDismissResponseDto`；Web `/notifications`、页头未读红点、共享徽标与文案、路由与样式 |
| 新增 / 更新测试 | 后端单元 26 文件 / 170 用例（新增 1 文件 / 4 用例）；Web 单元 13 文件 / 83 用例（新增 1 文件 / 3 用例）；集成 18 文件 / 185 用例（新增 1 文件 / 11 条）；契约 51 条路径（新增 3 条）；Playwright 30 用例（新增 2 条）；Smoke 27 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后再次 `pnpm verify` |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-019/final-verify.log`、`artifacts/verification/TASK-019/verify/2026-11-01T13-05-04-955Z` |
| 未通过 / 阻塞 | 无遗留阻塞。首次 E2E 失败两处：写信页同时存在两个 `role=status`，改为按文案断言；`getByText('已处理')` 与说明文案同名前缀导致 strict mode 冲突，改用 `.status-pill` 定位。均为断言选择器问题，未删除任何断言 |
| 验收结论 | **DONE · PASS** |

### 8.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 通知生成 | 集成：在途信同步 0 条；投递后同步 1 条且寄件人 0 条；数据库在 `deliverDue` 后仍为 0，证明通知由派生同步产生 | PASS |
| AC-02 幂等与并发 | 集成：连续两次同步 1 → 0；并发两次同步新增 0，数据库仍 1 行 | PASS |
| AC-03 接口与权限 | 集成：匿名三个接口 401；空列表与未读 0；他人/不存在/非法 UUID 404；`limit` 0/51/非整数与非法 cursor 422；重复 dismiss 返回同一时间；21 条分页无重复无遗漏且倒序 | PASS |
| AC-04 数据库 | 第 17 次迁移；`notifications`、`NotificationKind`/`NotificationTargetType`、唯一键、检查与索引；数据库拒绝重复 event key 与倒置 `dismissed_at`；清库顺序含 `notifications` | PASS |
| AC-05 内容最小化 | 集成：响应不含正文、昵称、寄件人 ID、城市、email、密码、会话；数据库行仅 8 个字段；点击后仍走 `GET /postcards/:id` | PASS |
| AC-06 Web | E2E：未投递无红点→送达后红点为 1→通知只显示「有一封信到了」→点击读到正文→标记已处理后红点消失、刷新保持、按钮消失；390px 无横向溢出；键盘可聚焦 | PASS |
| AC-07 安全与回归 | `ADMIN` 他人通知 404 且列表为空；Worker 通知失败不影响投递与日记（独立 try/catch）；邮局、共途自动完成、双城日记、信友、封锁、故事、举报与认证回归全部通过 | PASS |
| AC-08 门禁与文档 | 单元 170、Web 83、集成 185、契约 51、E2E 30、Smoke 27 全部通过；`pnpm verify` 9/9 PASS；`specs/13`、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步 | PASS |

补充说明：

- RED：`notification/domain/notification` 与 `notification.service` 不存在时单元/集成直接加载失败（`red/red-notification-unit.log`、`red/red-notification-api.log`、`red/red-notification-web.log`）；OpenAPI 缺 3 条路径（`red/red-notification-contract.log`）；E2E 访问 `/notifications` 落入 404 页（`red/red-notification-e2e.log`）。
- 失败证明：临时让 `syncDeliveredPostcards` 只计算不写入并返回 0 后，`pnpm verify` 在 integration、E2E、Smoke 三处判 FAIL、exit 1（`red/verify-failure-proof.log`）；恢复后全量门禁 9/9 PASS。
- 设计：通知是投递事实的派生数据，Worker 每轮重扫最近 7 天已送达记录，唯一键 `(user_id, kind, event_key)` + `skipDuplicates` 保证幂等；通知失败不回滚投递，下一轮补齐。
- 未读数：`GET /notifications/unread-count` 独立接口，页头在登录状态变化、路由切换与标记已处理后刷新；`0` 时不渲染红点。
- 迁移：第 17 次迁移；开发库已 `pnpm db:deploy` 升级，测试库由 `prepare-test-db` 重放。
- 仍未实现：`STORY_REVIEW_DECIDED`、`ACCOUNT_SECURITY`、通知偏好、邮件发送、批量已读、实时推送。

## 9. 下一步

完成 TASK-019 后，建议下一任务从 `MODERATOR` 最小切片（R1）、私人内容举报证据流程或 `RESTRICT` 中选择，待批准。不自动进入下一任务。

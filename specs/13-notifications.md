# NOTICE · 来信提醒与通知偏好

**优先级：来信通知 P0；细化设置 P1** · 归属：NotificationModule

> 实现状态（2026-12-18，PASS3-04A + ROLES-P1-05）：13 种通知类型均已实现——既有四类 `POSTCARD_DELIVERED`（Worker 投递后派生同步）、`STORY_REVIEW_DECIDED`（独立 Writer 审核事务后即时写入 + 7 天补发）、`ACCOUNT_SECURITY`（登录顶替旧会话）、`POSTCARD_RESTRICTED`（私人明信片受限裁决，**随机延迟窗口脱敏派发**，见第 10 节），八类异步协作事件（共途邀请收到 / 回应、源故事失效取消、信友单方请求、书房邀请、合册确认失效、双城日记生成、举报裁决结果，见第 10 节），以及 `NOTEBOOK_SURPRISE_UNLOCKED`（隐藏附页到期中性唤醒，U-17 / ROLES-P1-05，见第 11 节）。含 `notifications` 表（`deliver_after` 延迟释放字段）、列表 / 未读数 / 标记已处理、`/notifications` 页面与页头未读红点。代码见 `apps/api/src/modules/notification/` 与 `apps/web/src/features/notifications/`。**未实现**：通知偏好、邮件发送、批量已读、实时推送。各类型的写入与幂等细节见第 6–11 节。

## NOTICE-01 目标

只在真正重要的时刻提醒用户：一张明信片已经抵达、需要处理自己的账号安全事件。减少负担，不催促回信。

## NOTICE-02 P0 通知类型

| 事件 | 产生时机 | 内容 |
|---|---|---|
| `POSTCARD_DELIVERED` | Worker 把在途明信片成功改为 DELIVERED 后 | “有一封来自远方的信到了” |
| `STORY_REVIEW_DECIDED` | 本人提交的公开故事获得审核结论 | 仅通知状态，不公开审核详情 |
| `ACCOUNT_SECURITY` | 需要用户处理的账号安全事件 | 不包含凭证、明文密码 |

首版可以只支持站内通知和有限的邮箱提醒接口预留；外部推送和营销通知不作为 P0 必需能力。

## NOTICE-03 重要约束

- 通知绝不提前预览未送达信件的正文，也不展示收件人位置。
- 对于同一个成功投递事件，重试 / 重复 Worker 运行只能生成一条相同通知（唯一业务键）。
- 不发送“对方已读”“怎么还不回信”“连续几天没写信”等压力性提醒。
- 通知只由真实业务事件触发，不能由客户端伪造“已到达”事件。
- 用户可关闭非安全性的通知；关闭通知不改变邮寄状态或内容访问权。
- 已封锁用户的昵称、内容等敏感信息应被安全处理，不因通知泄露。

## NOTICE-04 数据与 API

`notifications(id, user_id, kind, target_type, target_id, event_key, deliver_after?, created_at, dismissed_at)`。
唯一键 `event_key, user_id, kind`（或等价去重方案）。读取接口只返回 `deliver_after IS NULL OR deliver_after <= NOW()` 的条目（见第 10 节）。

- `GET /api/v1/notifications`：本人列表（分页）。
- `POST /api/v1/notifications/:id/dismiss`：本人标记已处理。
- `PATCH /api/v1/notifications/preferences`：P1 细化通知偏好。

通知列表不应返回私人明信片正文、邮件完整地址或他人报告详情。

## NOTICE-05 验收

- 同一张信多次 Worker 扫描只产生一次到达通知。
- 提前未送达时，不产生正式到达通知，不返回正文。
- 不能读取或标记他人的通知。
- 用户暂时不打开 App，也不会丢失真正已送达的站内通知。
- 不产生已读催促、回信排行、连续通信天数或强制转发提醒。

## NOTICE-06 送达通知最小切片（TASK-019 实现）

> 2026-11-01 实现并验收。只做 `POSTCARD_DELIVERED`；其它通知类型仍为规划。

### 6.1 目标与边界

- Worker 把明信片改为 `DELIVERED` 后，收件人得到一条站内通知；寄件人不得看到对方的通知。
- 通知只指向明信片 ID，不复制正文、不携带昵称、城市或寄件人 ID；点击后仍走原有 `GET /postcards/:id` 权限。
- 通知不改变明信片状态、读取权、封锁规则或投递时间。
- 未读数用于页头红点；`0` 时不显示。已处理通知仍保留在列表。
- 不做审核结论通知、账号安全通知、通知偏好、邮件、实时推送与批量已读。

### 6.2 数据模型

- 枚举 `NotificationKind`（`POSTCARD_DELIVERED`）、`NotificationTargetType`（`POSTCARD`）。
- `notifications`：`id`、`user_id`、`kind`、`target_type`、`target_id`、`event_key`、`created_at`、`dismissed_at?`。
- 唯一键 `(user_id, kind, event_key)`；`event_key = postcard_delivered:<postcardId>`，保证同一投递事件只生成一条。
- `target_id` 为多态引用，不建 `postcards` 外键；明信片状态由服务层校验。
- 检查 `dismissed_at IS NULL OR dismissed_at >= created_at`；索引 `(user_id, created_at DESC, id DESC)`。
- 不保存任何信件正文、昵称、城市、坐标或寄件人 ID。

### 6.3 生成

- Worker 组合根在 `PostcardDeliveryService.deliverDue()` 之后调用 `NotificationService.syncDeliveredPostcards()`。
- 扫描窗口为最近 7 天已送达记录，按 `deliveredAt` 升序；重复扫描由唯一键去重，`createMany` 使用 `skipDuplicates`。
- 通知生成失败不回滚已完成的投递，也不阻塞双城日记生成；下一轮扫描按唯一键补齐。
- 不为通知新增 Worker 进程、消息队列或第三方服务。

### 6.4 API

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/notifications?cursor=&limit=` | 登录用户 | 本人列表，倒序；返回 `items`、`nextCursor`、`unreadCount` |
| GET | `/api/v1/notifications/unread-count` | 登录用户 | 页头未读红点；返回 `{ unreadCount }` |
| POST | `/api/v1/notifications/:id/dismiss` | 登录用户 | 标记已处理；幂等；返回 `{ id, dismissedAt }` |

错误：401 `AUTH_REQUIRED`；404 `RESOURCE_NOT_ACCESSIBLE`（他人 / 不存在 / 非法 UUID）；422 `VALIDATION_ERROR`（非法 `limit`、无法解码的 `cursor`）。

响应字段白名单：

- `NotificationDto`：`id`、`kind`、`target{type,id}`、`createdAt`、`dismissedAt`；
- 不返回正文、昵称、城市、坐标、寄件人 ID、email、密码或会话；
- 已处理通知 `dismissedAt` 非空且保持不变；重复 dismiss 不改变时间。

### 6.5 Web

- `/notifications`：列表、加载 / 空 / 错误与重试、标记已处理、加载更多、390px、键盘可用。
- 页头通知入口显示未读数红点；`0` 时隐藏；`aria-label` 说明未读条数。
- 未读数在进入页面、标记已处理与路由切换后刷新；不使用浏览器存储记录已读。

### 6.6 验收

- 投递前无通知；投递后收件人恰好一条，寄件人零条。
- 重复与并发同步仍只有一条；已处理通知重复标记幂等。
- 他人通知读取与标记均 404；匿名 401；非法参数 422。
- 响应无正文、昵称、城市、寄件人 ID、email、密码或会话字段。
- 通知不改变明信片状态与读取权；既有邮局、共途、日记、信友、封锁、故事、举报与认证回归通过。
- 数据库拒绝重复 `(user_id, kind, event_key)` 与倒置的 `dismissed_at`。

## 7. TASK-022 审核结论通知（已实现）

> 2026-11-02 完成实现与验收。该次范围仅限 `STORY_REVIEW_DECIDED`；`ACCOUNT_SECURITY` 与 `POSTCARD_RESTRICTED` 已分别由 TASK-023 / TASK-025 补齐（见第 8、9 节）；通知偏好仍未实现。

### 7.1 触发与覆盖

- 管理员对城市故事执行 `APPROVE`、`REJECT`、`REMOVE` 后，为故事作者生成一条 `STORY_REVIEW_DECIDED`；
- 举报裁决触发的 `REMOVE` 复用同一路径；
- 城市容量满时的 `APPROVE` 也通知，排队细节不写入通知；
- 作者本人撤回或删除故事不通知；审核管理员本人不收到通知。

### 7.2 生成与补发

- 审核事务提交后，由独立 `NotificationWriter` 模块 best-effort 写入；失败只记结构化日志，不回滚审核；
- Worker 与 `run-delivery-once` 按最近 7 天的 `story_review_actions` 对账补发；
- 事件键 `story_review_decided:<reviewActionId>`；`(user_id, kind, event_key)` 唯一键保证幂等；
- 通知 `createdAt` 使用审核动作时间；超过 7 天的停机窗口不再补发。

### 7.3 字段与跳转

- 通知只保存 `user_id / kind / target_type=STORY / target_id=storyId / event_key / created_at`；
- 不保存、不返回审核原因、审核人 ID、举报人、故事标题或正文；
- Web 统一跳转 `/discover/mine`，未读数与「标记已处理」复用现有逻辑。

### 7.4 验收

- 三种审核结论各生成一条，审核成功后无需等待 Worker；
- 重复写入、重复扫描、并发同步均不产生第二条；删除通知后 7 天内可补齐；
- 只有作者可读；他人、非法 UUID、不存在统一 404；
- 响应与数据库行不含标题、正文、原因、审核人、举报人、email 或会话；
- 既有送达通知、故事审核、举报、投递与角色测试全部保持通过。

### 7.5 实现记录（TASK-022）

- 数据：第 20 次迁移 `20261102110000_add_story_review_notifications` 只执行 `ALTER TYPE ... ADD VALUE` 两次，并新增 `story_review_actions(created_at)` 索引；无回填。
- Writer：`notification/writer/` 下的独立 `NotificationWriterModule` 只依赖 Prisma，导出 `NotificationWriter`；Story 与 Notification 均可使用，避免模块循环。
- 即时写入：`StoryService` 在审核事务提交后调用 Writer，失败只写结构化日志，不回滚审核；事件键为 `story_review_decided:<reviewActionId>`。
- 补发：`StoryReviewReader.listReviewActionsBetween` 只返回动作 ID、故事 ID、作者 ID、动作与时间；Worker 与 `run-delivery-once` 按 7 天窗口对账。
- 读取：`NotificationService.syncStoryReviewDecisions()` 使用与即时写入相同的唯一键，重复扫描不产生第二条。
- Web：`STORY_REVIEW_DECIDED` 文案为「你的城市故事有了结果」，`STORY` 目标统一链接 `/discover/mine`。
- 契约：当时路径数 54（当前 91，见 `apps/api/openapi.json`）；`NotificationKind` 与 `NotificationTargetType` 各增加一个值，客户端重新生成。
- 仍未实现：通知偏好、邮件、实时推送、批量已读、审核详情展示。

## 8. TASK-023 账号安全通知（已实现）

> 2026-11-05 完成实现与验收。范围仅限 `ACCOUNT_SECURITY`；密码修改、找回密码、邮箱验证、设备识别与通知偏好仍未实现。

### 8.1 触发与边界

- 唯一触发源：登录成功且撤销了至少一个**仍然有效**的旧会话（单活动会话被顶替）；
- 首次登录、主动退出、会话自然过期都不产生通知；
- 已过期但未撤销的会话不触发通知，也不再写入 `revoked_at`；
- 不采集也不保存 IP、User-Agent、设备指纹、城市或登录地点。

### 8.2 生成与幂等

- `SessionService.rotateForUser` 返回本次顶替的有效会话数，`AuthService.login` 在数量大于 0 时调用 `NotificationWriter.createAccountSecurity()`；
- 事件键 `account_security:session_replaced:<newSessionId>`，`(user_id, kind, event_key)` 唯一键保证一次登录只产生一条；
- 写入在登录成功后 best-effort 执行，失败只记 `account_security_notification_failed userId=…`，不影响登录与旧会话撤销；
- **不做补发**：`sessions.revoked_at` 无法区分「被新登录顶替」与「主动退出」，Worker 派生会造假事件。

### 8.3 字段与跳转

- 通知只保存 `user_id / kind=ACCOUNT_SECURITY / target_type=ACCOUNT / target_id=userId / event_key / created_at`；
- 不保存、不返回 email、会话值、IP、UA、设备、城市或任何私人内容；
- Web 文案「你的账号在别处登录」，点击进入 `/settings`；未读数与「标记已处理」复用现有逻辑。

### 8.4 验收

- 在别处登录后本人恰好一条，旧会话立即 401；他人列表为空且标记已处理 404；
- 首次登录、主动退出后再登录、旧会话已过期都不产生通知；
- 通知写入失败时登录仍成功、旧会话仍被撤销；
- 响应与数据库行不含 email、会话值、IP、UA、设备或城市；
- 当时契约路径 54（当前 91），`NotificationKind` 含 `ACCOUNT_SECURITY`、`NotificationTargetType` 含 `ACCOUNT`；
- 既有送达通知、审核结论通知、邮局、角色与认证测试全部保持通过。

### 8.5 实现记录（TASK-023）

- 数据：第 21 次迁移 `20261105120000_add_account_security_notifications` 只执行两次 `ALTER TYPE ... ADD VALUE`；无回填、无新表。
- 会话：`SessionRepository.revokeOthers` 只撤销 `revoked_at IS NULL AND expires_at > now` 的会话，返回数量即被顶替的有效会话数。
- 写入：复用 TASK-022 的独立 `NotificationWriterModule`；`AuthModule → NotificationWriterModule`，不产生 `Auth ⇄ Notification` 循环。
- 不补发：Worker 与 `run-delivery-once` 未接入本类型，README 与架构文档同步说明。
- 仍未实现：密码修改、找回密码、邮箱验证、登录失败提醒、设备/异地识别、通知偏好、邮件与实时推送。

## 9. TASK-025 安全处置通知（已实现；PASS3-04A 起按第 10 节防侧信道规则派发）

> 2026-11-05 完成实现与验收。范围仅限 `POSTCARD_RESTRICTED`；不覆盖用户级处置、申诉结果或日记页处置。
> **本节 9.2 的「target_type=POSTCARD、点击进详情」为历史口径，已被 PASS3-04A（第 10.2 节）取代：现为 SYSTEM 脱敏 + 随机延迟释放，不可跳转。**

### 9.1 触发与边界

- 唯一触发源：私人明信片举报被裁决为 `RESTRICT_POSTCARD`（见 [12-safety-and-moderation.md](12-safety-and-moderation.md) SAFETY-11）；
- 只通知**被处置内容的发件人**；举报人、其他参与者与公众都不收到；
- 只说明「一张明信片因安全处理已受限」，不包含举报人、举报原因、证据片段、正文或工作人员身份；
- 不补发：一次处置只通知一次，失败只记日志。

### 9.2 字段与跳转

- `kind = POSTCARD_RESTRICTED`，`target_type = POSTCARD`，`target_id = 明信片 ID`；
- 事件键 `postcard_restricted:<postcardId>`，`(user_id, kind, event_key)` 唯一；
- Web 文案「一张明信片因安全处理已受限」，点击进入 `/postcards/:id`，详情显示「暂时受限」且不返回正文。

### 9.3 验收

- 处置后发件人恰好一条，举报人零条；
- 重复裁决 409 时不新增通知；
- 通知与响应不含 email、举报人、原因、正文或会话；
- 契约：`NotificationKind` 含 `POSTCARD_RESTRICTED`；当时路径数 55（当前 91）。

## 10. 异步协作全事件通知与受限通知延迟防侧信道（PASS3-04A，已实现）

> 2026-12-05 实现。权威口径：`docs/roles_dev_spec.md` `U-19`（并见 `U-11` / `U-17` / `U-20` / `A-03`）与票据 `tasks/passages-3/04a-async-notifications-and-delayed-restriction.md`；本节取代 2026-11-30 的 PASS3-04 旧草稿（旧草稿的 `PASSAGE_STARTED` / `PASSAGE_COMPLETED` / `PENPAL_REQUEST_RECEIVED` 与「拒绝不通知」口径不再适用）。复用独立叶子模块 `NotificationWriterModule`（只依赖 PrismaModule 与全局配置），不引入 `Passage / Penpal / Notebook / Memory ⇄ Notification` 循环依赖。

### 10.1 数据模型与延迟释放

- `NotificationKind` 共 12 值：既有 4 类 + `PASSAGE_INVITATION_RECEIVED`、`PASSAGE_INVITATION_RESPONDED`、`INVITATION_CANCELLED_SOURCE_INVALID`、`PENPAL_CONSENT_REQUESTED`、`SHARED_SPACE_INVITED`、`VOLUME_SEAL_INVALIDATED`、`DIARY_PAGE_CREATED`、`REPORT_RESOLVED`。
- `NotificationTargetType` 共 11 值：`POSTCARD`、`STORY`、`ACCOUNT`、`SYSTEM`、`PASSAGE`、`INVITATION`、`PENPAL`、`SHARED_SPACE`、`ANNUAL_VOLUME`、`DIARY`、`REPORT`。
- `notifications.deliver_after TIMESTAMPTZ(3)` 可空；索引 `(user_id, deliver_after, created_at DESC, id DESC)`。仅增量迁移（`ALTER TYPE ... ADD VALUE IF NOT EXISTS` + `ADD COLUMN` + `CREATE INDEX`），不重建表。
- **读侧强制过滤**：`GET /notifications`、`GET /notifications/unread-count`、`POST /notifications/:id/dismiss` 一律只命中 `deliver_after IS NULL OR deliver_after <= NOW()`（服务端时间）；未到点的通知完全不可见，dismiss 返回 404 `RESOURCE_NOT_ACCESSIBLE`。到期自动释放，无需 Worker。
- 唯一键 `(user_id, kind, event_key)` 不变；`event_key <= 120` 字符，仅库内去重，API 永不返回。

### 10.2 POSTCARD_RESTRICTED 防侧信道（U-19 / A-03）

- 触发源不变：私人明信片举报被裁决 `RESTRICT_POSTCARD`，只通知发件人。
- 写入：`targetType = SYSTEM`、`targetId = randomUUID()`（严禁明信片 ID、收件人 ID 或举报 ID）；`eventKey = postcard_restricted:<postcardId>` 仅作库内去重。
- 延迟：服务端在 `[POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS, POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS]`（缺省 30 分钟～6 小时，校验 min >= 0 且 max >= min）内均匀随机取样 `deliverAfter`，且 **`createdAt = deliverAfter`**，避免 createdAt 暴露裁决瞬时时间、并保证 `dismissed_at >= created_at` 检查约束恒成立。
- 前端：中性文案「一张明信片因安全处理已受限」，SYSTEM 目标渲染纯文本，不跳转。
- 不补发：一次处置只通知一次，失败只记结构化日志。

### 10.3 协作事件覆盖

| `NotificationKind` | 触发源 | 接收人 | `targetType` / `targetId` | 事件键 |
|---|---|---|---|---|
| `PASSAGE_INVITATION_RECEIVED` | 创建共途邀请（故事 / 续程 / 相遇） | 邀请接收者 | `INVITATION` / `invitationId` | `passage_inv_recv:<invitationId>` |
| `PASSAGE_INVITATION_RESPONDED` | 邀请被接受（APPLIED）或拒绝（APPLIED） | 邀请发起人 | 接受：`PASSAGE` / `passageId`；拒绝：`INVITATION` / `invitationId` | `passage_inv_resp:<invitationId>` |
| `INVITATION_CANCELLED_SOURCE_INVALID` | 源故事撤回或管理员下架（同事务作废 PENDING 邀请） | 各被作废邀请的发起人 | `INVITATION` / `invitationId` | `inv_cancel_source:<invitationId>` |
| `PENPAL_CONSENT_REQUESTED` | 同意信友且本次新形成单方等待（ONE_SIDED） | 尚未同意的对方 | `PENPAL` / `requesterId` | `penpal_req:<requesterId>:<receiverId>:<consentedAtMs>` |
| `SHARED_SPACE_INVITED` | 创建书房邀请成功 | 受邀方 | `SHARED_SPACE` / `spaceId` | `shared_space_inv:<invitationId>` |
| `VOLUME_SEAL_INVALIDATED` | 整理期（GRACE）未合册年册的 manifestHash 变化且已有确认票（装帧改版 / 书页发布 / 编辑 / 撤回 / 珍藏引用） | 持确认票的成员 | `ANNUAL_VOLUME` / `volumeId` | `vol_seal_inv:<volumeId>:<userId>:<新哈希前 16 位>` |
| `DIARY_PAGE_CREATED` | Worker / run-once 生成双城日记新页 | 该页双方参与者 | `DIARY` / `diaryPageId` | `diary_created:<diaryPageId>:<userId>` |
| `REPORT_RESOLVED` | 举报裁决落库（DISMISS / REMOVE_STORY / RESTRICT_POSTCARD） | 举报人 | `REPORT` / `reportId` | `report_resolved:<reportId>` |

- **统一取消文案**：源故事撤回与管理员下架产生完全一致的 `INVITATION_CANCELLED_SOURCE_INVALID` 类型与前端文案，不区分来源。
- **幂等边界**：邀请回应只在 `APPLIED` 时写入（`ALREADY_ACCEPTED` / `NOOP` 不重发）；信友重复同意（changed=false）与双方互同（ACTIVE）不发请求通知；合册失效提醒按新哈希短前缀去重，哈希不变不重发。
- **仍严禁通知**：邀请被发起人撤回、邀请过期、单方停泊（`PAUSED`）、提前结束（`ENDED`）、撤销信友许可、未回复催促或已读回执。
- **隐私白名单**：通知行与响应不保存、不返回共途主题、明信片正文、托管草稿正文、书页标题、对方昵称、城市或 email；Web 仅展示中性文案并按安全路由跳转（`INVITATION` → `/passages`、`PASSAGE` → `/passages/:id`、`PENPAL` → `/penpals`、`SHARED_SPACE` → `/memories/notebooks/:id`、`ANNUAL_VOLUME` → `/memories`、`DIARY` → `/memories/diaries/:id`、`REPORT` → `/settings`、`SYSTEM` / 未知 → 纯文本不跳转）。
- **容错与幂等**：所有写入在主业务事务提交后 best-effort 执行，失败只记结构化 ID 日志，不回滚主业务；全部 `createMany({ skipDuplicates: true })` 依赖唯一键幂等。`NotificationWriter.createVolumeSealInvalidated` 同时导出供后续合册 / 附页解锁（U-17）复用。

### 10.4 验收

- 8 类协作事件均生成恰好一条中性通知，重复调用或重试幂等；撤回、过期、停泊、提前结束、撤销信友产生零条通知。
- 管理员置 `RESTRICTED` 后发件人不会即时收到通知；随机延迟到期后收到的通知不含信件 ID、收件人标识或送达时间戳；未到点时列表 / 未读数 / dismiss 完全不可见。
- 响应与数据库行不含主题、正文、昵称、城市或 email；他人通知仍统一 404。
- 仅通过增量迁移扩展枚举与字段，不重建 `notifications` 表；既有四类通知与两条手写 partial unique index 回归通过。

## 11. 隐藏附页到期中性唤醒（U-17 / ROLES-P1-05）

- **触发扫描与游标防饥饿**：Worker（`apps/api/src/worker/main.ts`）与联调工具（`run-delivery-once.ts`）每轮调用 `NotificationService.syncUnlockedSurprises` → `NotebookSurpriseReader.listDueForWakeup`；基于 `notifiedAt IS NULL AND revokedAt IS NULL AND unlockAt <= now` 键集游标分页扫描（单轮最多扫描 1000 条、返回至多 200 条可唤醒对象），跳过已撤销、非 `PUBLISHED` 书页、已结束书房、双人封锁（`SafetyService`）、`SEALED` 或过 cutoff（`FROZEN_UNSEALED` / `CLOSED_UNSEALED` 且 `unlockAt > cutoffAt`）记录。
- **中性通知与安全路由**：对接收方（同书房另一位活跃成员）写入 `kind = NOTEBOOK_SURPRISE_UNLOCKED`、`targetType = NOTEBOOK_ENTRY`、`targetId = entryId`、`eventKey = notebook_surprise_unlocked:<surpriseId>`；`GET /notifications` 额外校验成员权限并填充脱敏路由上下文 `spaceId` / `volumeId`，Web 文案固定为中性提示「共同手帐里有一页隐藏附页已到开启时间」，点击直达 `/memories/notebooks/:spaceId?entry=:entryId&volume=:volumeId`，严禁泄露 `payloadJson` 正文、附件文件名或倒计时暗示。
- **幂等与未决合册失效联动**：事务内先比对解锁前一毫秒快照与当前 `manifestHash`（`preUnlockHash !== currentHash`），若存在未决单方合册确认且持有哈希非当前最新哈希，则清除过期确认票并向剩余确认持有者写入 `VOLUME_SEAL_INVALIDATED`；同时写入 `NOTEBOOK_SURPRISE_UNLOCKED` 并更新 `notebook_surprises.notified_at`。

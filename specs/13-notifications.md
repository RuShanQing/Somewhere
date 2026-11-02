# NOTICE · 来信提醒与通知偏好

**优先级：来信通知 P0；细化设置 P1** · 归属：NotificationModule

> TASK-019 实现状态（2026-11-01）：已实现 `POSTCARD_DELIVERED` 最小切片——`notifications` 表、`GET /notifications`、`GET /notifications/unread-count`、`POST /notifications/:id/dismiss`、Worker 投递后派生同步、`/notifications` 页面与页头未读红点。**未实现**：`STORY_REVIEW_DECIDED`、`ACCOUNT_SECURITY`、通知偏好、邮件发送、批量已读、实时推送。详见 NOTICE-06。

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

`notifications(id, user_id, kind, target_type, target_id, event_key, created_at, dismissed_at)`。
唯一键 `event_key, user_id, kind`（或等价去重方案）。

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

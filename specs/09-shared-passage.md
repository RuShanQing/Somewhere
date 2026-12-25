# PASSAGE · 共途：共同经历、续程、停泊与归档

**优先级：P0** · 主导航：共途 · 归属：PassageModule

> 实现状态（2026-12-24）：共途 1.0/2.0/3.0 全部能力均已实现并验收（`PASS3-01`～`04b`）——含类型收敛（开放 `ONE_OFF / ONGOING`、移除 `SEASONAL`）、`ONGOING` 手动完成（`POST /api/v1/passages/:id/complete`，`bilateral_delivered_at` 硬校验）、经历级提前结束（`POST /api/v1/passages/:id/end`）与参与者级个人收纳（`POST/DELETE /api/v1/passages/:id/archive`）分离、可选首封明信片托管（`PostcardEscrowModule`，见 `docs/adr/0013`）、仅计 `ACTIVE` 并发上限（非信友 1 / 信友 3）、全来源 30 天拒绝冷却、有效信友免邀请直开新程、邀请异步收口（封锁 / 限制单 / 来源故事失效联动）、旅程时间轴与双邮戳在途防泄密，以及相关站内通知。只读旅程视图见 [19-passages-2.md](19-passages-2.md)。代码见 `apps/api/src/modules/{passage,journey}/` 与 `apps/web/src/features/passages/`。未实现：共途举报。共同手帐书房仍是独立授权（`modules/notebook/`），不由共途完成自动产生。邀请专项压力矩阵不展开。

## PASSAGE-01 目标

两个人因共同的主题而通信，完成一段可被保存的经历。共途不是好友列表，不是必须永久持续的聊天；可以完成、停泊或归档，也可以在双方自愿情况下重新开启下一程。

**本文件定义共途业务状态与权限，不包含邀请环节的专项测试方案。**

> 边界：`PassagePolicy.canSend` 叠加 `BlockPolicy`，封锁优先于共途许可；共途 DTO 不携带信友状态；`PassageReader.hasCompletedPassageWith` 只向信友模块提供「是否曾完成共途」的只读资格，不暴露主题或正文。
>
> TASK-012 实现（2026-10-30）：回信能力补齐 PAS-02 的“两封均已送达”。回信必须显式引用被回应的信，一张原信最多一次回信；回信不创建共途、不改变任何一方许可，也不代表成为信友。详见 `specs/05-postcards-delivery.md` POSTCARD-09 与本文件 PASSAGE-09。

## PASSAGE-02 共途类型与页面

- `ONE_OFF`：完成一次主题明信片交换后，可形成一页双城日记。
- `ONGOING`：围绕一个主题继续交换，但不会自动变成信友。
- `SEASONAL`：按季节低频分享（后续增强，可在 P0 仅作为主题标签）。
- 首页展示：正在进行的共途、当前主题、寄出的明信片、停泊 / 归档状态、已产生的共同记忆。
- “写明信片”进入通用编辑器，携带 `passageId`；服务端仍独立检查通信许可。TASK-008 已实现：收件人由服务端解析为共途对方，发送时强制 `PassagePolicy.canSend`。

## PASSAGE-03 将三组状态分离

### 经历进度 `passages.progress_status`

`ACTIVE | COMPLETED | ARCHIVED`。
- `ACTIVE`：共同经历尚未完成。
- `COMPLETED`：同一共途内双方各有一封 `DELIVERED` 明信片后，由 Worker 在投递后自动置为完成；不由参与者手动标记，也不相信前端按钮。无需继续也算成功。
- `ARCHIVED`：不再出现在进行中列表；已授权记忆可继续阅读。
- 归档是**经历级**状态，由任一参与者在 `ACTIVE` 或 `COMPLETED` 时触发，双方视图同时离开「进行中」；归档不删除历史、不改任何一方的 `consent_state`，也不自动公开或擦除记忆。TASK-007 按此语义实现，PASSAGE-06 中「归档本人视图」的措辞据此收敛。

### 每人当前通信意愿 `passage_participants`

`consent_state = ALLOW | PAUSED | CLOSED`，由该参与者独立控制。
- `ALLOW`：允许在这段共途中继续新的通信行为。
- `PAUSED`：本人暂时停泊；不接收新的共途互动请求。
- `CLOSED`：不再允许新的联系；历史查看权独立判断。
- 停泊到期**不自动**把 `PAUSED` 改成 `ALLOW`，必须经本人再次操作。
- `CLOSED` 由后续安全处置或信友撤销产生；TASK-007 只实现只读判定与拒绝，**不提供写入口**。

### 记忆访问权限

由 MemoryModule 单独判断 `PRIVATE / SHARED / REVOKED / REMOVED`，不能仅由 `passages.progress_status` 推导。

这三组状态不能合并成一个 `isFriend` 或 `isActive` 布尔值。

## PASSAGE-04 核心规则

1. 创建共途必须先明确共同主题、参与者和双方同意的通信范围；不能把浏览故事视为自动同意长期联系。
2. 一人停泊时不再创建新的共途邮寄行为；另一人可继续自己的其他共途与个人记忆。
3. 已经正式寄出的信原则上按原有时间送达；封锁/严重违规由安全政策另行拦截。
4. 完成一次交换后可以归档，也可以自愿继续另一主题；**不自动升级为信友**。
5. 归档不会自动删除历史已到达的通信与有权查看的双城日记。
6. 不显示对方在线状态、已读回执、亲密度、关系等级或回信倒计时。
7. 共途参与者只有两位；首版不支持群聊或多人共同编辑器。

## PASSAGE-05 数据模型与约束

- `passages(id, topic, kind, progress_status, created_at, updated_at, completed_at?, archived_at?)`
- `passage_participants(passage_id, user_id, consent_state, paused_at?, last_confirmed_at?)`
- `passage_events(id, passage_id, actor_id, event_type, metadata_redacted, created_at)`：记录改变状态的操作，禁止保存信件正文。

数据库唯一键 `(passage_id,user_id)`；参与者数必须恰好为 2（由服务层 + 事务约束）。写操作保证权限检查与状态修改在同一事务中，避免并发乱序。`resume_after` 暂不建列：本阶段不存在自动恢复任务，避免出现无人写入、语义又被误读为「到期自动续程」的字段。

## PASSAGE-06 API（建议）

| Method | URL | 规则 |
|---|---|---|
| GET | `/api/v1/passages?status=ALL\|ACTIVE\|COMPLETED\|ARCHIVED` | 我参与的共途列表；缺省 `ALL` |
| GET | `/api/v1/passages/:id` | 仅本人参与者读取；非参与者统一 404 |
| POST | `/api/v1/passages/:id/pause` | 只暂停本人授权；重复调用幂等 |
| POST | `/api/v1/passages/:id/resume` | 恢复本人意愿，但不覆盖他人状态 |
| POST | `/api/v1/passages/:id/continue` | 从已完成/已归档共途发起续程邀请；接受后创建新的 Passage ID |
| POST | `/api/v1/passages/:id/archive` | 经历级归档，不擅自删除对方的内容 |

关系发起的双方同意流程由 TASK-014 实现：故事作者显式开启邀请，读者创建 PENDING 邀请，接收者接受后才在事务内创建共途。TASK-016 增加“从上一程续程”的第二种来源：已完成/已归档共途的参与者可以发起续程邀请，对方接受后创建新的 Passage ID，旧共途不被改写。**仍然不提供** `POST /api/v1/passages`；公开创建接口会让一方替另一方表达同意，违反 PASSAGE-04.1。完成由 TASK-015 改为投递链路自动判定，**不提供** `POST /api/v1/passages/:id/complete`；测试夹具仍可用非生产脚本建立历史共途或已完成共途，但邀请、接受、续程与自动完成路径必须通过 HTTP/Worker 验证。

详情与列表返回本人可观察的 `permissions.canSend`，由 `PassagePolicy` 计算：查看者是参与者、恰好两名参与者、进度为 `ACTIVE`、双方均为 `ALLOW` 时才为 true。记忆可见性不参与该判定，也不由 `progress_status` 推导。

跨模块发送权限必须通过 `PassagePolicy.canSend` 提供，不能在邮局里硬编码状态。TASK-008 已接入邮局：由 `PassageReader.findSendContext()` 统一解析参与者与许可，`PostcardModule` 不直接访问共途表。TASK-009 起，`PassageService` 计算 `canSend` 时叠加 `BlockPolicy`；任一方向存在封锁时 `canSend=false`，邮局发送返回 403 `CONTACT_BLOCKED`，不会落到 409。封锁不修改 `passage_participants`，解除后原有许可恢复。

## PASSAGE-07 异常

- 无权限者访问共途详情 → 404 / 403（避免枚举）。
- 处于 `CLOSED` 或被封锁 → 拒绝新的通信行为。
- 一人停泊但对方试图恢复关系 → 不能强制改变停泊者的意愿。
- 归档后仍应能按用户权限在纪念册中访问对应页面。
- 一方退出不应让系统自动删除另一方已合法保留的内容；删除与公开传播另行遵循隐私政策。

## PASSAGE-08 验收（不含邀请专项测试）

- 一段共途完成后不自动成为信友；用户仍可阅读有权限的双城日记。
- 停泊 / 关闭阻断新的共途发送，但不在普通情形下取消已经发出的 ETA。
- 到期时不会自动恢复他人的通信授权。
- 双方独立授权；不能通过切换共途状态替另一方改变意愿。
- 一段经历归档后在进行中列表消失，但纪念册按其独立权限仍可读取。
- 封锁和安全拦截优先于曾经的共途权限。
- 双方各有一封已送达明信片后，共途自动完成且只写一条 `COMPLETED` 事件；只有一方送达、另一方受限或共途已归档时不完成。
- 完成不改双方通信意愿，不自动成为信友；归档不会删除已完成的 `completedAt` 或历史。
- 手动完成端点不存在；前端只展示完成状态，不提供完成按钮。

## PASSAGE-09 回信与双向交换闭环（TASK-012 已实现）

> 2026-10-30 实现并验收。本节只补齐 PAS-02 缺失的“第二封信”，不涉及邀请环节。

### 9.1 规则

- 回信只能由原信收件人发起，且原信必须已 `DELIVERED`、属于某段共途。
- 回信自动继承原信的 `passage_id` 与对方参与者，不新建共途、不改共途进度。
- 一张原信最多一次回信；第二次回信返回 409 `POSTCARD_ALREADY_REPLIED`。
- 任一方停泊、共途已完成或已归档、任一方封锁时，不能新建回信；已寄出的回信仍按原定时间送达。
- 回信不改变任何一方的 `consent_state`，也不建立信友关系。

### 9.2 与 PAS-02 的关系

PAS-02 的“两封均已送达才完成一次双向交换”在 TASK-012 之后才具备完整数据基础：

```text
A 寄出原信（DELIVERED）
→ B 回信（reply_to_postcard_id = A 的原信，DELIVERED）
→ 形成一次完整双向交换
```

共途的 `progress_status` 仍是独立维度：回信完成不自动把 `ACTIVE` 改为 `COMPLETED`，也不影响记忆访问权限（见 PASSAGE-03）。

### 9.3 验收

- 回信落库后，原信与回信可通过 `reply_to_postcard_id` 可靠配对。
- 原信未送达、非参与者、非共途、已回信、停泊或封锁时，不能产生回信。
- 回信不改变双方许可、共途状态或信友关系。
- 已寄出的回信不受后续停泊影响，仍按既定时间送达。

## PASSAGE-10 邀请、接受与创建（TASK-014 实现）

> 2026-10-31 实现并验收。本节只覆盖 PAS-01 与 DIS-03 的最小切片；邀请是共途唯一的创建入口，不提供 `POST /passages`。

### 10.1 来源与作者授权

- 邀请只能来自一篇满足既有公开条件的城市故事。
- 故事作者通过 `stories.invite_opt_in` 显式决定是否接收邀请；默认 `false`，既有故事不回填为 `true`。
- 作者可以在故事通过审核后随时开启或关闭；开关不改变审核状态、发布时间或公开内容，也不需要重新审核。
- 关闭开关只阻止**新的**邀请；已经收到的 PENDING 邀请不自动失效，仍由接收者拒绝或接受。
- 故事撤回/下架后不再产生新邀请；已收到的邀请在列表中显示 `story=null`，接收者仍可拒绝。

### 10.2 邀请内容

- 邀请只携带共同主题（1–80 个 Unicode 字符，去首尾空白后非空），不携带信件正文、自由附言、媒体或模板。
- 邀请阶段**不创建** `postcards` 或 `postcard_drafts`；接受后双方通过既有邮局写第一张明信片。
- 邀请不进入「在途信件」，不显示送达时间，也不消耗每日寄信额度。

### 10.3 状态与权限

- 邀请状态：`PENDING | ACCEPTED | DECLINED | CANCELLED | EXPIRED`。
- 只有故事作者是接收者；发起人不能邀请自己。
- 创建时接收者必须 `receptionMode = OPEN`；`RESTING/CLOSED` 不接收新的相遇。
- 任一方向封锁优先：创建/接受返回 403 `CONTACT_BLOCKED`；拒绝与取消仍可用，避免留下无法清理的邀请。
- 同一对用户最多一个 `PENDING` 邀请，由 `pending_pair_key` 可空唯一列保证；A→B 与 B→A 不能同时各留一个。
- 同一对用户已有未归档共途时，拒绝新邀请，避免同时出现两段进行中的共途。
- 每账号滚动 24 小时最多创建 2 次邀请；失败请求不计数。
- 非参与者、非接收者、非发起人、`ADMIN` 非参与者统一 404，不暴露邀请是否存在。

### 10.4 接受事务

1. 锁定邀请行并确认查看者是接收者。
2. 已 `ACCEPTED` 且同一接收者：幂等返回已创建的共途。
3. 已过期：写为 `EXPIRED` 并返回 409。
4. 非 `PENDING`：409。
5. 封锁：403，邀请保持 `PENDING`。
6. 创建 `passages`（`kind=ONE_OFF`、`ACTIVE`）、两条 `passage_participants`（`ALLOW`）与一条 `CREATED` 事件；事件元数据只含 `invitationId` 与目标状态，不含主题或正文。
7. 条件更新邀请为 `ACCEPTED`、写入 `passage_id`、`responded_at`，清空 `pending_pair_key`。
8. 任一步失败整事务回滚；并发接受只允许一段共途。

### 10.5 过期与清理

- 默认 7 天过期，配置项 `PASSAGE_INVITATION_TTL_DAYS`。
- `GET /invitations` 只按 `expires_at > now` 过滤，不写库，遵守「GET 不修改状态」。
- 创建新邀请、接受、拒绝、取消时，才把过期记录持久化为 `EXPIRED` 并清空 key。
- 不做定时 Worker；过期不自动创建共途，也不自动恢复任何许可。

### 10.6 API

| Method | Path | 说明 |
|---|---|---|
| GET | `/api/v1/invitations?state=PENDING\|CLOSED` | 缺省返回本人收到的与发出的待回应邀请；`CLOSED` 返回最近 30 天已结束的邀请（终态按回应时间计，过期未清理的按过期时间计） |
| POST | `/api/v1/invitations` | `{ storyId, topic }`；201 `PENDING` |
| POST | `/api/v1/invitations/:id/accept` | 接收者接受；200 `PassageSummaryDto` |
| POST | `/api/v1/invitations/:id/decline` | 接收者拒绝；200 `{ id, state }` |
| POST | `/api/v1/invitations/:id/cancel` | 发起人取消；200 `{ id, state }` |
| PATCH | `/api/v1/stories/:id/invite-opt-in` | 作者开关；200 `{ id, acceptsPassageInvites }` |

响应字段白名单：邀请 ID、方向、主题、故事 `{ id, title } | null`、对方 `{ id, nickname }`、状态、创建/过期时间、`passageId`（仅已接受时非空）。不得返回 email、故事正文、作者 ID、坐标、明信片正文或会话字段。

### 10.7 验收

- 未开启邀请的故事不能创建邀请；作者开关前后公开详情同步。
- 同一对用户不能同时存在两个 PENDING；第 3 次/24 小时被拒绝。
- 接受只由接收者完成，事务内恰好一段共途；并发接受、重复接受、拒绝后接受、过期后接受均有确定结果。
- 拒绝/取消不创建共途，不清除既有权内容。
- 封锁优先于创建与接受；历史共途与已送达信件读取权不因邀请失败改变。
- 邀请通过后，双方仍按既有共途许可寄信；邀请本身不建立信友关系、不生成双城日记。

## PASSAGE-11 完成判定（TASK-015 实现）

> 2026-10-31 实现并验收。完成从“参与者点击按钮”改为“投递链路自动判定”；不新增表、列或迁移。

### 11.1 完成条件

- 同一 `passage_id` 内，恰好两名参与者各自至少有一封 `status = DELIVERED` 的明信片。
- 自动完成仅适用于 `kind = ONE_OFF`：它代表一次主题交换。`ONGOING` / `SEASONAL` 可以继续交换并形成多页日记，保持 `ACTIVE` 直到参与者归档；它们不会因为第一次送达被提前结束。
- 按 `sender_id` 去重；只有一方送达、同一方多封、另一方 `RESTRICTED/IN_TRANSIT` 都不算完成。
- 只有 `progressStatus = ACTIVE` 才自动完成；`ARCHIVED` 是终态，`COMPLETED` 重复判定为 NOOP。
- 完成与 `consent_state` 无关：停泊或 `CLOSED` 不阻止已经发生的送达事实；完成不回写任何一方的许可。
- 完成不自动建立信友、不生成双城日记；日记仍由 MemoryModule 根据已送达配对独立生成。

### 11.2 触发与事务

- `PostcardDeliveryService.deliverDue()` 在既有投递后执行一次完成对账；不新增 Worker、不新增定时任务。
- `PostcardRepository` 只读 `postcards`，按 `passage_id` 分组返回 `{ passageId, senderIds, actorId }`；不 join 或读取 `passages` 表。
- `PassageCompletionService` 读取共途与参与者，使用纯函数 `isBilateralDeliveryComplete` 判定，并复用 `applyProgressAction('COMPLETE')` 在同一事务内更新 `progress_status`、`completed_at` 与 `passage_events`。
- 事件 `actor_id` 使用最近一封已送达明信片的发送者；必须是该共途参与者。事件元数据只含 `fromStatus` / `toStatus`，不保存正文或主题。
- 并发扫描或重复扫描只允许一次状态更新与一条 `COMPLETED` 事件；并发归档导致的 `PASSAGE_STATE_CONFLICT` 视为 NOOP。
- 单个候选失败不阻塞同批其它候选；已投递的明信片不回滚，下一轮对账重试。

### 11.3 历史数据

- 不提供数据回填迁移。
- 历史 `ACTIVE` 共途如果已经满足双方各一封 `DELIVERED`，会在下一次 Worker 对账时自动完成。
- 已经手动完成或已归档的历史共途保持原状态；归档不补写 `completed_at`。

### 11.4 API 与 Web

- **不提供** `POST /api/v1/passages/:id/complete`；调用返回 404，不改变状态、不写事件。
- Web 共途详情在 `ACTIVE` 时显示“双方各有一封明信片送达后自动完成；也可以随时归档”，不显示完成按钮。
- `COMPLETED` 状态仍显示“已完成”徽标；`canSend=false`；信友入口与归档入口按既有规则显示。

### 11.5 验收

- `ONE_OFF` 共途中两封到期明信片由 Worker 投递后，共途自动 `COMPLETED`，`completedAt` 非空，恰好一条 `COMPLETED` 事件。
- 只有一方送达、同一方多封、另一方受限时不完成；`ONGOING/SEASONAL` 不自动完成，仍可继续交换并形成多页。
- 已归档共途不因后续送达变成 `COMPLETED`；重复扫描/并发扫描不重复写事件。
- 手动完成端点 404；Web 无完成按钮；既有停泊、续程、归档、回信、日记、信友与封锁回归通过。

## PASSAGE-12 续程与新的 Passage ID（TASK-016 实现）

> 2026-10-31 实现并验收。续程是“新一程”，不是旧共途的状态回退，也不是自动建立信友。
> 本文件仍不设计信友发起新共途（PAS-06）的完整专项流程；PASSAGE-13 只记录其最小切片。

### 12.1 目标与规则

- 只有上一程的**参与者**可以从 `COMPLETED` 或 `ARCHIVED` 共途发起续程邀请；`ACTIVE` 不能续程。
- 续程不是直接创建共途：仍由发起人创建 PENDING 邀请，对方接受后才在事务内创建新的 Passage ID。
- 新共途使用新的 UUID，`kind = ONE_OFF`，`progressStatus = ACTIVE`，`previousPassageId` 指向上一程。
- 旧共途的主题、进度、`completedAt` / `archivedAt`、明信片、双城日记与个人记忆**不被改写、复制或删除**。
- 旧共途不自动归档；也不因为续程被隐藏。新共途与旧共途是两段独立经历。
- 新共途仍是两人共途；不改变参与者、不自动成为信友、不改变任何一方 `consent_state`。
- 续程不绕过封锁、接信状态、每日 2 次邀请限额、同一对用户最多一个 PENDING、以及“除上一程外还有未归档共途”检查。
- 主题 1–80 字符，去首尾空白；可以沿用旧主题，也可以写新主题。

### 12.2 数据模型

- `passages.previous_passage_id UUID NULL`：指向上一程；FK `ON DELETE RESTRICT`；自指检查 `previous_passage_id <> id`；索引。
- `passage_invitations.previous_passage_id UUID NULL`：续程邀请的来源；FK `ON DELETE RESTRICT`；索引。
- `passage_invitations.story_id` 改为可空；检查 `story_id` 与 `previous_passage_id` **恰好一个非空**。
- 不新增正文、不复制旧主题、不做数据回填。

### 12.3 API 与 DTO

- `POST /api/v1/passages/:id/continue`，body 只含 `topic`；返回 `InvitationDto`，201。
- `PassageSummaryDto` 增加 `previousPassage: { id, topic } | null`。
- `InvitationDto` 增加 `previousPassage: { id, topic } | null`；故事邀请为 `null`。
- 接受仍使用 `POST /api/v1/invitations/:id/accept`；新共途在同一事务中创建。
- 错误：未登录 401；非参与者/`ADMIN`/非法 UUID 404；`ACTIVE` 409 `PASSAGE_STATE_CONFLICT`；对方非 `OPEN` 403 `INVITATION_NOT_ALLOWED`；封锁 403 `CONTACT_BLOCKED`；重复 PENDING 409 `INVITATION_ALREADY_PENDING`；另有未归档共途 409 `INVITATION_STATE_CONFLICT`；主题非法 422。
- 不返回 email、正文、作者 ID、坐标、密码或会话字段。

### 12.4 Web

- 共途详情在 `COMPLETED/ARCHIVED` 时显示「开启下一程」；`ACTIVE` 时不显示。
- 新共途详情显示「续自」并链接上一程；旧共途不显示反向链接。
- 新增 `/passages/:id/continue`：旧主题上下文、主题输入、提交、四态。
- `/passages` 邀请区域显示「续自：旧主题」；接受后进入新共途详情。
- 同一路由组件切换 `:id` 时必须重新读取详情，不能复用旧页面数据。
- 390px 无横向溢出、键盘可用；不显示通知、已读或倒计时。

### 12.5 验收

- `COMPLETED` / `ARCHIVED` 参与者可以创建续程邀请；`ACTIVE`、非参与者、`ADMIN` 非参与者、对方 RESTING、封锁、重复 PENDING、另有未归档共途均按约定拒绝。
- 接受后新 Passage ID 与旧 ID 不同；新共途 `previousPassage` 正确、ACTIVE、两名参与者、可寄信。
- 旧共途的主题、进度、完成/归档时间、信件与日记保持不变；不自动归档旧共途。
- 数据库拒绝“无来源邀请”和“上一程指向自己”；迁移可空库重放。
- Web 详情入口、续程页、邀请区域、路由参数刷新与 390px 可用；既有共途、邮局、回信、日记、信友、封锁、故事与认证回归通过。

## PASSAGE-13 信友发起新共途（TASK-017 实现）

> 2026-11-01 实现。PAS-06 采用最小切片：从 ACTIVE 信友进入，接在双方最近一段已结束共途之后；复用 PASSAGE-12 的续程邀请与接受事务，不新增数据库迁移。
> 本节不重复展开 TASK-014 的邀请状态机、过期与并发接受专项矩阵。

### 13.1 目标与规则

- 只有 `derivePenpalStatus = ACTIVE` 的信友可以发起；单方同意、已撤销、非信友统一 404。
- 发起人不能是自己；自己返回 422。
- 接收者必须 `receptionMode = OPEN`；`RESTING/CLOSED` 返回 403 `INVITATION_NOT_ALLOWED`。
- 任一方向封锁优先：返回 403 `CONTACT_BLOCKED`。
- 服务端选择双方最近一段 `COMPLETED/ARCHIVED` 共途作为上一程，客户端不传 `previousPassageId`。
- 仍然只创建 PENDING 邀请；对方接受后才创建新的 Passage ID。**不提供** `POST /passages`。
- 同一对用户最多一个 PENDING；除上一程外还有未归档共途时 409；每日 2 次邀请限额与其他来源共享。
- 主题 1–80 字符；邀请阶段不创建明信片。
- 旧共途的主题、进度、`completedAt/archivedAt`、信件、日记与参与者许可不被改写；不自动归档旧共途。
- 撤销信友许可不自动取消已经发出的具体邀请；拒绝、取消与封锁仍可用。共途内通信由 `passage_participants` 与封锁独立控制。
- 不自动建立或撤销信友，不改变 `passage_participants.consent_state`。

### 13.2 API 与 DTO

| Method | Path | 说明 |
|---|---|---|
| POST | `/api/v1/penpals/:counterpartId/passage-invitations` | body 只含 `topic`；201 返回最小创建结果 |

- `CreatePenpalPassageInvitationDto` 只含 `topic`。
- `PenpalPassageInvitationDto` 只含 `id/state/expiresAt`；不返回完整 `InvitationDto`，避免 `PenpalModule` 跨模块导入 DTO。
- 接受仍使用 `POST /api/v1/invitations/:id/accept`；邀请列表仍由 `GET /api/v1/invitations` 返回。
- 错误：401；自己 422；非信友/非法 UUID/`ADMIN` 非信友 404；对方非 OPEN 403 `INVITATION_NOT_ALLOWED`；封锁 403 `CONTACT_BLOCKED`；重复 PENDING 409 `INVITATION_ALREADY_PENDING`；其他未归档共途 409 `INVITATION_STATE_CONFLICT`；每日第 3 次 429 `RATE_LIMITED`；主题非法 422。

### 13.3 模块边界

- HTTP 入口在 `PenpalModule`；`PenpalService` 负责信友资格、封锁、接信状态与编排。
- `PassageModule` 导出 `PassageInvitationService`，并提供只读 `PassageReader.findLatestEndedWith(userId, counterpartId)`；只返回 `{ id, topic }`。
- **禁止** `PassageModule` 反向依赖 `PenpalModule`；信友判断不得写进共途模块。
- **禁止** `PenpalModule` 直接访问 `passages` / `passage_invitations` 表；只能调用 PassageModule 公开入口。

### 13.4 Web

- `/penpals` 的「已建立」卡片显示「发起新共途」；收到/发出的请求不显示。
- 新增 `/penpals/:counterpartId/passage`：对方昵称/城市、主题输入、提交、加载/空/错误/成功四态。
- `/passages` 邀请区域继续显示「续自：上一程主题」；接受后进入新详情，旧详情保持原状态。
- 390px 无横向溢出、键盘可用；不显示通知、已读或倒计时。

### 13.5 验收

- ACTIVE 信友可以创建邀请；非信友、单方、已撤销、自己、封锁、RESTING、重复 PENDING、其他未归档共途与每日限额按约定拒绝。
- 接受后新 Passage ID 与旧 ID 不同；`previousPassage` 正确、ACTIVE、两名参与者、`canSend=true`。
- 旧共途的主题、进度、完成/归档时间、信件与日记不变；不自动归档旧共途。
- 不新增迁移；数据库来源检查、自指检查与 `pending_pair_key` 唯一约束仍有效。
## PASSAGE-14 共途 3.0 业务流程与规则演进（已实施，PASS3-01～04b）

> 2026-11-30 经产品与架构评审批准，按 `tasks/passages-3/` 分四张票据实施；架构决策见 [ADR-0013](../docs/adr/0013-passage-escrow-and-lifecycle-split.md)。本节与前文历史条目冲突之处，以本节及对应票据实施后的新口径为准。

### 14.1 类型收敛与完成判定（PASS3-01）

- **类型集合**：收敛为 `ONE_OFF`（一次交换，默认）与 `ONGOING`（持续共途），移除无实际机制的 `SEASONAL`（历史 `SEASONAL` 行迁移映射为 `ONGOING`）。所有发起入口（城市故事、主动探索、续程、有效信友以及公开信发布设定）均支持选择 `ONE_OFF / ONGOING`，建程后类型固定、不中途切换。
- **双向送达事实列**：`passages` 新增可空 `bilateral_delivered_at TIMESTAMPTZ(3)`。Worker 在投递后调用 `PassageCompletionService` 时，对 `ONE_OFF` 与 `ONGOING` 均幂等写入该时间戳（`ONE_OFF` 同时自动置为 `COMPLETED`，`ONGOING` 保持 `ACTIVE`）。历史已有 `completed_at` 的记录迁移回填 `bilateral_delivered_at = completed_at`。
- **`ONGOING` 手动完成**：新增 `POST /api/v1/passages/:id/complete`。仅允许参与者对 `kind = ONGOING`、`progressStatus = ACTIVE` 且 `bilateral_delivered_at IS NOT NULL` 的共途触发；未满足双方各至少 1 封已送达明信片时返回 409 `PASSAGE_NOT_COMPLETABLE`。`ONE_OFF` 仍禁止手动完成（返回 409），仅由 Worker 自动完成。

### 14.2 提前结束（`ENDED`）与个人收纳分离（PASS3-01）

- **经历进度枚举**：`passages.progress_status` 演进为 `ACTIVE | COMPLETED | ENDED`，新增可空 `ended_at TIMESTAMPTZ(3)` 与事件类型 `PassageEventType.ENDED`。
  - `POST /api/v1/passages/:id/end`：仅 `ACTIVE` 可由任一参与者触发（前端须二次确认并明确告知将停止双方新寄信且不可逆）。置为 `ENDED`、写 `ended_at` 与 `ENDED` 事件；**不写 `completed_at`、不发票根、不解锁信友资格**；已在途明信片按既定时间继续送达，历史记录与既有记忆保留。
- **个人收纳（参与者维度）**：`passage_participants` 新增可空 `archived_at TIMESTAMPTZ(3)`。
  - `POST /api/v1/passages/:id/archive` 写入本人 `archived_at`，`DELETE /api/v1/passages/:id/archive` 清空本人 `archived_at`（可逆）；仅影响本人列表收纳分组，**不改动 `passages.progress_status` 与对方视图**。
- **历史数据无损映射**：原 `progress_status = 'ARCHIVED' AND completed_at IS NOT NULL` 迁移还原为 `COMPLETED` 并为双方写入 `passage_participants.archived_at = passages.archived_at`；原 `progress_status = 'ARCHIVED' AND completed_at IS NULL` 迁移为 `ENDED`（`ended_at = archived_at`）。

### 14.3 可选首封明信片托管（PASS3-02）

- 陌生人 / 非信友邀请入口（城市故事、受控主动探索、续程）支持可选字段 `firstLetterBody`（1–2000 Unicode 字符，拒绝全空白；`OL-03` 落地后陌生人首信同步适用首信质量护栏）。提交时同事务在 `postcard_drafts` 创建锁定草稿，通过可空唯一外键 `escrowed_invitation_id` 关联该邀请。
- **公开信（Open Letter，`OL-02` / `OL-03`）分工**：公开信本身不创建 `ENCOUNTER` 邀请，而是在读者主动回信时经 `PassageService.createDirectForPair` 直接建立 `ACTIVE` 共途，并复用 `PostcardEscrowService.dispatchOnPassageStart` 将回信按城市距离投入 `IN_TRANSIT` 邮路（见 [18-encounters.md](18-encounters.md) ENC-14.3）。
- **隐私与锁定**：`InvitationDto` 只返回布尔字段 `hasEscrowedLetter`，接受前**绝不向接收方返回正文或摘要**；托管期间发起人在邮局不可编辑、删除或手动发送该草稿（409 `DRAFT_ESCROWED`）。
- **释放与投递**：邀请被撤回、拒绝或过期（含 Worker 定期释放已过期托管邀请）时，清空 `escrowed_invitation_id` 使草稿自动退回发起人邮局草稿箱；接收方接受时，由独立叶子模块 `PostcardEscrowModule` 在建程事务内以**接受时刻 `now`** 计算城市距离 ETA 并立即投递（不因发起人当日寄信额度已满而阻塞接收方接受；若任一方临时缺失城市则降级解锁并绑定新 `passageId` 退回草稿箱）。

### 14.4 并发上限、30 天拒绝冷却与信友直开（PASS3-03）

- **仅计 `ACTIVE` 并发上限**：并发检查从「未归档」改为仅统计双方之间 `progressStatus = ACTIVE` 的数量；`COMPLETED`（未收纳）与 `ENDED` 不再阻断新共途。非信友通过邀请路径同一对用户最多 **1** 段 `ACTIVE`；有效信友通过直开路径最多 **3** 段 `ACTIVE`。
- **30 天定向拒绝冷却**：全邀请来源（故事、主动探索 / 相遇、续程）在创建时校验：若同一发起人向同一接收者在过去 30 天内存在 `state = DECLINED` 且 `responded_at > now - 30d` 的记录，返回 403 `INVITATION_COOLDOWN`。相遇 / 探索候选池维持单次拒绝后长期不重复推荐；滚动 24 小时最多 2 次邀请总额度与 7 天有效期保持不变。
- **有效信友免邀请直开**：入口与详细规则见 [10-penpals.md](10-penpals.md) PENPAL-08；`PassageModule` 仅导出窄服务方法接收 `maxActivePassages` 与已校验的双方 ID，**不反向依赖 `PenpalModule`**。

### 14.5 通知、本程往来与共同手帐轻量入口（PASS3-03 / PASS3-04）

- 4 类克制的中性站内通知见 [13-notifications.md](13-notifications.md) 第 10 节；详情页「本程往来」只读清单见 [19-passages-2.md](19-passages-2.md) PASSAGE2-15。
- 已完成共途页与有效信友卡片提供轻量「去纪念册共建共同手帐」跳转链接（指向 `/memories`），不改变书房独立邀请授权（ADR-0004），不新增反向模块依赖。

### 14.6 当前边界

- 共途举报、公开共途 / 票根导出、图片票根、共途中途切换类型仍属非目标。
- `GET /api/v1/passages` 列表分页暂不纳入本轮，若单用户总量增长再单独评估。

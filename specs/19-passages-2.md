# PASSAGE-2 · 共途 2.0：旅程首页、双邮戳、时间轴与票根

**优先级：P0 / P1 分项（见 PASSAGE2-02）** · 主导航：共途 · 归属：`PassageModule` + 新增只读 `JourneyModule` + Web `features/passages`

> 实现状态（2026-11-13）：已按 PASS2-01…08 实施并验收（证据见 `tasks/archive/PASS2-08.md` 与 `artifacts/verification/PASS2-08/`）。本文件只定义共途 2.0 的只读呈现与入口组织；不改变 [09-shared-passage.md](09-shared-passage.md) 已实现的状态机、通信许可与投递规则。凡与本文件冲突之处，以 09 的业务状态定义为准。

## PASSAGE2-01 术语边界

- **共途**：领域实体。有独立 ID、状态机、参与者，会写库。
- **旅程**：共途的只读呈现，由双邮戳、关键事件时间轴、完成票根与续程关联组成。不落库、不可单独寻址、不参与状态机。
- **一个 Passage ID 对应一张卡片。** 同一对参与者可以有多段共途，数据层不得合并为「联系人卡」。
- 旅程的四个部分全部由既有事实现算，不得为展示新建数据表。

## PASSAGE2-02 范围与优先级

| 编号 | 组件 | 优先级 | 位置 |
|---|---|---|---|
| PASS2-01 | 旅程首页 | P0 | `/passages` |
| PASS2-02 | 多段旅程卡片 | P0 | 首页与完整列表 |
| PASS2-03 | 轻量邀请入口 | P0 | 首页标题栏 |
| PASS2-04 | 双邮戳进展 | P1 | 卡片与详情 |
| PASS2-05 | 关键事件时间轴 | P1 | 共途详情 |
| PASS2-06 | 完成票根 | P1 | 已完成的共途 |
| PASS2-07 | 续程关联与旅程序列 | P1 | 共途详情 |

这里的 P0 / P1 是共途 2.0 的内部实施顺序，不替代 PRD 的全项目优先级。

**已取消**：共途内独立的「写信灵感盒」。共途只展示当前主题与「写明信片」入口，写作与写作提示统一由邮局编辑器负责。

**暂不实施**：实时聊天与已读回执；关系亲密度、等级与连续通信统计；自动催促对方回复；全局跨用户社交动态时间轴；公开共途或公开旅程票根；图片票根导出与社交分享；共同手帐编辑；现实好友邀请码与新的信友建立流程。

## PASSAGE2-03 首页信息架构

自上而下四层，不新增顶级导航：

| 层 | 内容 |
|---|---|
| A 标题区 | 标题「那些一起走过的路」；副标题「有些故事正在发生，有些已经成为回忆。」；右上角「邀请」入口 |
| B 正在同行 | 进行中的共途卡片 |
| C 走过的路 | 已完成或已归档的共途，紧凑列表或票根卡片 |
| D 辅助入口 | 信友、发现城市故事、停泊说明 |

**数量策略**（不采用无限横向轮播作为主浏览方式）：

| 进行中数量 | 展示 |
|---|---|
| 0 | 不创建大型重复空区域 |
| 1–3 | 全部展示 |
| 4–9 | 展示最多 3 张 + 「查看全部」（就地展开，不新增路由） |
| 10+ | 完整列表 + 状态筛选 |

**排序**：

1. `ACTIVE` 且本人可执行 —— `permissions.canSend === true`，或本人 `consentState === 'PAUSED'`（可以恢复）；
2. 其他 `ACTIVE`；
3. `COMPLETED` 且未归档；
4. `ARCHIVED`（无论此前是否完成过）。

组内按 `updatedAt DESC, id DESC`，与现有仓储排序一致。不按对方回复速度、关系亲密程度或在线状态排序。

**布局**：桌面双列等宽网格，移动单列。**不做跨列首卡**——原规划中的跨列位是给旅程封面留的，本轮不做封面（见 PASSAGE2-14），因此也不保留只为封面服务的版式。

## PASSAGE2-04 旅程卡片字段

| 字段 | 规则 |
|---|---|
| `id` | 独立 Passage ID |
| `topic` | 共途主题 |
| `counterpart` | 有权展示的对方昵称与头像 |
| `cityLabels` | 双方城市，最多两项；缺失时不补默认值，也不显示占位地名 |
| `kind` | `ONE_OFF / ONGOING / SEASONAL` |
| `progressStatus` | `ACTIVE / COMPLETED / ARCHIVED` |
| `deliveryProgress` | 双邮戳摘要，见 PASSAGE2-05 |
| `canSend` | 本人实际通信许可，读 `permissions.canSend`；**前端不得由 `ACTIVE` 推断可发信** |
| `previousPassage` | 仅存在真实续程关联时显示 |

卡片不包含任何图像。视觉锚点是双方邮戳、程序化头像与排版本身。

## PASSAGE2-05 双邮戳

**定义**：每个方向独立表示投递事实。只表示投递，不表示亲密程度、回复是否及时或任何回信义务。

| 状态 | 文案 | 判定 |
|---|---|---|
| `NONE` | 尚未寄出 | 该方向没有任何 `passageId` 匹配的明信片 |
| `IN_TRANSIT` | 正在邮路上 | 该方向存在 `IN_TRANSIT` 明信片，且尚无 `DELIVERED` |
| `DELIVERED` | 已经抵达 | 该方向至少有 1 封 `DELIVERED` |
| `UNAVAILABLE` | 暂时无法确认 | 该方向只存在安全受限或其他不可判定记录 |

方向内优先级：`DELIVERED > IN_TRANSIT > UNAVAILABLE > NONE`。

**计算规则**：

- 只统计 `status = DELIVERED` 的明信片；`RESTRICTED` 不计入已抵达，也不暴露受限原因。
- 一方连续送达多封，只点亮该方向一枚邮戳，不换算成双方各一封。
- `ONE_OFF` 的完成仍由现有 Worker 在双方各有送达后自动判定；`ONGOING / SEASONAL` 即使双向已送达也不得自动完成。
- `bilateralDelivered` 仅供展示，**不得**驱动任何状态迁移。

**安全**：接口不返回正文；不返回审核内部原因；不依赖客户端时间；动画不得作为「已送达」的判据；接口异常时前端显示 `UNAVAILABLE`，不得回落为 `NONE`。

## PASSAGE2-06 关键事件时间轴

一段共途一条时间轴，只存在于详情页。首页不提供合并全部关系的动态流。

| 事件 | 文案 | 来源 | 可见性 |
|---|---|---|---|
| 共途建立 | 我们开始同行 | `passage_events.CREATED` | 双方 |
| 续程成立 | 新的一程开始了 | 本条共途的 `previousPassageId` | 双方 |
| 明信片寄出 | 一封明信片出发了 | `postcards.sentAt` | 双方 |
| 明信片送达 | 一封明信片抵达了 | `postcards.deliveredAt` | 双方 |
| 共途完成 | 这一程已经完成 | `passage_events.COMPLETED` | 双方 |
| 本人暂停 | 你选择暂时停泊 | `passage_events.PAUSED` | **仅本人** |
| 本人恢复 | 你恢复了通信许可 | `passage_events.RESUMED` | **仅本人** |
| 共途归档 | 这一程被收进历史 | `passage_events.ARCHIVED` | 双方 |

**为什么停泊只给本人看**：对方本来就能从 `counterpart.consentState` 看到「暂时停泊」这个状态，那是功能信息；而带时间戳的事件是情绪信息，会被读成冷淡或催促。状态保留，时间点不投影给对方。封锁同理——封锁只影响 `canSend`，**完全不出现在时间轴**。

**合并与分页**：

- 两个来源（事件表、明信片时间列）在读取侧合并，按 `occurredAt` 升序，同一时刻按稳定的 `(source, id)` 次序。
- 游标必须同时编码发生时间、来源与记录 ID，否则同一毫秒内的事件翻页会重复或漏项。
- 相同来源事件不得重复展示；`failed` 重试不得产生重复条目。
- 事件较多时提供「查看更多足迹」，不预加载全部历史信件正文。
- 可选 `relatedResource` 只携带有权访问的资源入口，不携带正文。

**状态**：无数据时显示「这段旅程刚刚开始」；接口失败必须显示错误与重试，不得与空态共用同一文案。

## PASSAGE2-07 续程关联与旅程序列

- 只有存在真实 `previous_passage_id` 时才呈现为续程序列。参与者相同但无关联的两段共途，不得自动编排成第一程、第二程。
- 序列回答「我们共同经历过哪几程」；单程时间轴回答「这一程发生了什么」。进入第三程时只展示第三程的事件。
- 首页始终以 Passage 为单位展示：已完成的前序进入「走过的路」，当前进行中的留在「正在同行」。
- 续程业务约束沿用 09：由邀请产生、双方同意后创建新 Passage、旧 Passage 不被重新激活、旧信件与事件不被复制、未接受的邀请不显示为已开始的旅程。

**读取**：

- `lineage` 双向：向上回溯 `previousPassage`，向下读取确实建立的后续共途。
- 每一段独立鉴权；遇到无权访问的段落即在该方向终止，返回 `truncated: true`，**不插入占位、不透露存在性**。
- 结构上不可能的环（新 Passage 只能指向更早的 Passage）仍以 visited 集合与最大深度兜底，防御脏数据。
- 存在分支时展示真实分支，不伪造唯一线性顺序。

## PASSAGE2-08 完成票根与双城日记

**显示条件**：`completedAt` 非空。这是唯一依据。

- 归档**不撤销**票根。因为 `ONE_OFF` 由投递链路自动完成，「先完成、后归档」是常态而非边界情况。归档只决定这段旅程落在「正在同行」还是「走过的路」，走过的路里可以出现带票根的已归档旅程，标注「已收进历史」。
- 归档但从未完成 → 普通历史卡片，**禁止**伪造成票根。

**票根内容**：主题、实际完成日期、双方允许显示的城市、共途类型、双向交换是否完成、双城日记入口（仅在有权访问时）、已建立的真实续程关联。

**双城日记**：

- 票根可以提供「翻开双城日记」，但日记的生成、读取与权限仍由 `MemoryModule` 负责。
- 读取端提供 `diaryAvailability`：`READY`（可读）、`PENDING`（已完成但日记尚未生成）、`NO_ACCESS`（无权或不存在）。三者必须可区分，因为 Worker 每轮扫描生成日记，存在真实窗口。
- `PENDING` 时票根保持可见，不伪造正文，允许稍后重试；不得用 404 代替这个状态。

**明确限制**：不做图片 / PDF 导出、不做社交分享、不生成公开访问链接、票根不能自动建立信友关系。

## PASSAGE2-09 轻量邀请入口

- 位置：首页标题栏右侧，文案「邀请」；存在需要本人处理的邀请时显示数量（如「邀请 2」）。
- 数量**只**表示收到且待本人处理、未过期的邀请，不表示未读消息；不使用红点、倒计时或催促动画。
- 桌面打开抽屉，移动打开适配屏幕的抽屉或底部面板；内部分「收到的邀请」与「发出的邀请」。
- 所有操作调用既有接口；**前端不得自行判断邀请仍然有效**，提交时必须由服务端重新验证。

| 状态 | 可执行操作 |
|---|---|
| 待接受 `PENDING` | 接受、拒绝 |
| 已发出待处理 `PENDING`（我方发起） | 查看、撤回（复用 `/cancel`） |
| 已接受 `ACCEPTED` | 进入对应共途 |
| 已拒绝 `DECLINED` | 查看结果 |
| 已取消 `CANCELLED` | 查看结果 |
| 已过期 `EXPIRED` | 显示不可继续 |

**历史可见性**：现有 `GET /invitations` 只返回 `PENDING` 且未过期的邀请，发起人无法得知被拒还是过期。新增 `state=PENDING|CLOSED` 查询参数，`CLOSED` 返回最近 30 天的终态邀请；`InvitationDto` 补 `passageId`（`ACCEPTED` 时用于跳转）。

**接受成功**：服务端确认后更新邀请状态 → 关闭或更新面板 → 重新获取共途列表 → 新共途进入「正在同行」→ 用户自主进入详情。**不得**在请求尚未成功时提前显示已建立共途。

**空状态**：无进行中共途但有收到的待处理邀请时，允许出现一张紧凑引导卡「有一份新的共途邀请，正在等待你的决定。」点击打开抽屉。这不是永久邀请专区，其余情况下不为邀请、信友或空态各安排大型独立板块。

## PASSAGE2-10 统一页面状态

| 状态 | 表现 |
|---|---|
| `LOADING` | 稳定加载占位 |
| `READY_WITH_DATA` | 正常内容 |
| `READY_EMPTY` | 真实空态 |
| `ERROR` | 加载失败与重试 |
| `UNAUTHORIZED` | 认证处理 |
| `UNAVAILABLE` | 当前资源不可访问 |

**不得把网络失败当成零条共途。**

首页组合状态：无共途无邀请 → 首次旅程引导；无共途有邀请 → 简洁邀请提示；有进行中共途 → 旅程卡片；仅有已完成 → 历史与票根；仅有归档 → 安静的历史列表；部分接口失败 → 保留已成功加载的区域；完整失败 → 错误与恢复操作。

详情主行为：`ACTIVE` 且 `canSend` → 写明信片；`ACTIVE` 且本人停泊 → 查看、恢复；`ACTIVE` 但暂不可发送 → 说明当前事实与权限；`COMPLETED` → 回顾，符合条件时邀请下一程；`ARCHIVED` → 只读历史；无权访问 → 通用不可访问状态。

## PASSAGE2-11 API 与数据契约

复用：`GET /passages`、`GET /passages/:id`、`GET /invitations`、邀请接受/拒绝/取消、暂停/恢复/归档、续程、明信片详情、双城日记、信友接口。

新增（`JourneyModule`，只读）：

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/passages/:id/journey` | 双邮戳、`canSend`、`diaryAvailability`、票根与续程摘要 |
| GET | `/api/v1/passages/:id/timeline?cursor=&limit=` | 权限过滤后的关键事件，游标分页 |
| GET | `/api/v1/passages/:id/lineage?cursor=&limit=` | 真实续程关联，逐段鉴权 |
| GET | `/api/v1/journeys?passageIds=` | 列表页卡片批量摘要（只读、逐段鉴权） |

扩展：`GET /api/v1/invitations?state=PENDING|CLOSED`。

**不新增** `GET /passages/overview`：现有列表一次返回全部共途，邀请接口也已按方向分组，聚合接口没有解决任何真实瓶颈。

DTO 目标契约：

| DTO | 字段 |
|---|---|
| `PassageJourneyDto` | `passageId`, `kind`, `progressStatus`, `deliveryProgress`, `keepsake`, `lineagePreview` |
| `DeliveryProgressDto` | `selfState`, `counterpartState`, `bilateralDelivered`, `asOf` |
| `JourneyEventDto` | `id`, `kind`, `occurredAt`, `source`, `relatedResource?`（文案由 Web 层映射，服务端保持语言中立） |
| `PassageLineageDto` | `items`, `currentPassageId`, `truncated`, `nextCursor` |
| `PassageKeepsakeDto` | `theme`, `completedAt`, `cityLabels`, `kind`, `bilateralDelivered`, `diaryAvailability`, `diaryId?` |

`asOf` 由服务端给出，客户端不用本机时间推断进度。

**数据**：不新增表、不新增迁移。复用 `passages`、`passage_participants`、`passage_events`、`passage_invitations`、`postcards`、`diary_pages`。`postcards(passage_id)` 与 `passage_events(passage_id, created_at)` 的现有索引足以支撑首轮读取；若真实数据量证明不足，再单独提出索引申请。

**依赖方向**：`JourneyModule` 只依赖 `PassageModule` / `PostcardModule` / `MemoryModule` 已导出的 Reader / Service，不得访问他人 Repository 或 Prisma，不得与 `PostcardModule ⇄ PassageModule` 形成循环。详见 [ADR-0003](../docs/adr/0003-passage-journey-read-model.md)。

## PASSAGE2-12 权限与异常

- 非参与者访问 `journey` / `timeline` / `lineage` 一律 404，不区分存在与无权；`ADMIN` 不构成例外。
- 邀请的接受、拒绝、撤回必须由服务端重新校验状态、有效期、封锁与限额；旧页面不得凭本地状态创建共途。
- 不泄露：未送达正文、审核内部原因、事件 `metadata`、无权访问的续程段落、邀请的存在性。
- 不依赖客户端时间：投递、完成、过期全部以服务端时间为准。
- Worker 重复处理不得产生重复送达事实或重复事件。
- 接口异常显示 `UNAVAILABLE` 与重试，不得显示为零条或「尚未寄出」。

## PASSAGE2-13 验收

| ID | 场景 | 通过条件 |
|---|---|---|
| PASS2-AT01 | 无共途首页 | 有明确、真实且不重复的空态 |
| PASS2-AT02 | 三段不同人的共途 | 分别展示独立卡片 |
| PASS2-AT03 | 十段以上共途 | 可浏览全部，不依赖无限轮播 |
| PASS2-AT04 | 同一人三段续程 | 真实关联可查看，单程数据不混合 |
| PASS2-AT05 | 同一人独立共途 | 无续程关联时不强制合并 |
| PASS2-AT06 | 收到有效邀请 | 可接受或拒绝，结果与服务端一致 |
| PASS2-AT07 | 邀请被撤回或过期 | 无法通过旧页面创建共途 |
| PASS2-AT08 | 只有一方已送达 | 只点亮该方向，不误判双向完成 |
| PASS2-AT09 | 一方多封已送达 | 不折算成双方送达 |
| PASS2-AT10 | `ONGOING/SEASONAL` 双向送达 | 不错误完成共途 |
| PASS2-AT11 | 非参与者访问时间轴 | 服务端拒绝，不返回任何事件 |
| PASS2-AT12 | 时间轴分页与重试 | 顺序稳定、无重复、无漏项 |
| PASS2-AT13 | 完成但日记未生成 | 票根正常，`PENDING` 不伪造正文 |
| PASS2-AT14 | 归档但未完成 | 不显示完成票根 |
| PASS2-AT15 | 续程邀请尚未接受 | 不显示已成立的新共途 |
| PASS2-AT16 | 封锁或暂停后旧页面仍打开 | 新操作仍被服务端拒绝 |

**非功能验收**：1440 / 1280 / 768 / 390 响应式截图；键盘导航、可见焦点与屏幕阅读器基本支持；`prefers-reduced-motion` 生效；状态同时具备文字与图形表达；关键接口具备失败、重试与过期数据恢复路径；OpenAPI 与客户端类型一致；投递 Worker 既有测试通过；样式分层与体积门禁通过；`pnpm verify` 与既有 Playwright 回归通过。

## PASSAGE2-14 依赖与非目标

**依赖**：[09-shared-passage.md](09-shared-passage.md)（状态机与许可）、[05-postcards-delivery.md](05-postcards-delivery.md)（投递事实）、[11-memories.md](11-memories.md)（双城日记）、[13-notifications.md](13-notifications.md)（送达通知）。

**非目标**：

- 旅程封面与任何形式的图片（本轮明确不做，后续单独评估图库形态与版权记录）；
- 票根导出、分享、公开链接；
- 实时聊天、已读回执、在线状态、亲密度、连续通信统计、催促；
- 全局跨用户动态流；
- 共同手帐编辑、现实好友邀请码、新的信友建立流程。

**工程约束**：

- CSS 预算由 68 KB 上调至 80 KB（2026-11-12 用户明确同意）；同时删除已无引用的 `PostcardSurface.vue` 与 `RouteTrack.vue`，不得以「新页面还要加」为由继续上调。
- 新样式一律写在组件 `<style scoped>`，不进入 `shared/styles/*.css`。
- `JourneyModule` 落地时须同步登记 `tests/architecture/check-boundaries.mjs` 的跨模块白名单，并更新 `docs/architecture.md` 与 `docs/testing.md`。
- 已知约束：`GET /passages` 不分页；若未来改为分页，`lineage` 必须承担完整树形查询，本文件的首页策略需重新评估。

## PASSAGE2-15 共途 3.0 旅程呈现补充（PASS3-01 / PASS3-04B 已落地）

> 2026-11-30 批准，与 [09-shared-passage.md](09-shared-passage.md) PASSAGE-14 配套。仍遵守 ADR-0003「旅程只读聚合、不落表、不接触明信片正文」。

- **本程往来只读清单（`PASS3-04`，`PASS3-04B` 已落地）**：
  - 单段详情端点 `GET /api/v1/passages/:id/journey` 返回 `exchanges: JourneyExchangeItemDto[]`（列表批量接口 `GET /api/v1/journeys` 不返回，避免 N+1）。
  - 字段仅含 `direction: 'SENT' | 'RECEIVED'`、`status: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED'`、`sentAt`、`deliveredAt`、`canOpen: boolean`、`postcardId: string`、`canReply: boolean`、`hasReply: boolean`；`PostcardReader.listPassageExchanges` 查询 SQL 不选 `body` 列。
  - **在途与抑止绝对隔离（U-05 / U-12）**：收件人视角**整条过滤**对方 `IN_TRANSIT` 与 `DELIVERED_SUPPRESSED` 记录，不返回 `postcardId = null` 占位行，也不泄露信件 ID；`hasReply` 只在过滤后的可见集合内判定，对方在途或被抑止的回信不计入。本人寄出的 `IN_TRANSIT` / `DELIVERED` / `RESTRICTED` 与已抵达/受限来信均可见；本人寄出的 `DELIVERED_SUPPRESSED` 保留并投影为中性 `status: 'DELIVERED'`、`deliveredAt = deliveredAt ?? deliverAt ?? sentAt`、`canOpen: true`、`canReply: false`，响应绝不出现 `DELIVERED_SUPPRESSED`。`canReply` 仅对已送达、未回过的来信开放，且随封锁/停泊/结束（`canSend`）收敛为 `false`。
  - 详情页 `JourneyExchanges` 清单为可打开信件提供「查看这封信」、为 `canReply = true` 的信件提供「去回信」（`compose?replyToPostcardId=...`）直达入口；正文读写仍全部在邮局完成。
- **时间轴与双邮戳在途隔离（`PASS3-04B` 已落地，ROLES-P0-06 补充寄件人中性投影）**：对方寄出未送达（`IN_TRANSIT`，含托管首信）或 `DELIVERED_SUPPRESSED` 的信件，不向收件人生成任何 `SENT` / `DELIVERED` 时间轴节点；双邮戳对方方向绝不返回 `IN_TRANSIT`（`DELIVERED > UNAVAILABLE > NONE`），抑止信件对收件人整条剔除。寄件人视角的 `DELIVERED_SUPPRESSED` 呈中性完结态：时间轴生成 `SENT`（`sentAt`）与 `DELIVERED`（`deliveredAt ?? deliverAt ?? sentAt`）节点，双邮戳 `selfState` 投影为 `DELIVERED`（由在途转入完结而非倒退 `NONE`）；`RESTRICTED` 仍对双方不产生任何事件。
- **`ONGOING` 双邮戳计数（`PASS3-04`，`PASS3-04B` 已落地）**：`DeliveryProgressDto` 含 `selfDeliveredCount` 与 `counterpartDeliveredCount` 客观已抵达计数（只数真实 `status === 'DELIVERED'`）；`bilateralDelivered` 仅由两侧客观计数均大于 0 判定，抑止信的中性投影绝不推进或伪造双边送达；仅在 `ONGOING` 详情下以平实文案辅助呈现，不构成打卡、排名或亲密度指标。
- **单向封锁伪装与来源解耦（`PASS3-04B` 已落地）**：对方单向封锁本人且共途仍 `ACTIVE` 时，摘要对外伪装 `counterpart.consentState = 'PAUSED'` 且 `canSend = false`（数据库行不变，解封自动恢复）；共途内写信/改草稿/发送/回信拦截返回与对方主动停泊一致的 `409 PASSAGE_STATE_CONFLICT`，本人主动封锁仍 `403 CONTACT_BLOCKED`。来源故事撤回/下架/关闭邀请不中断既有共途；摘要返回 `sourceStoryAvailable`（无来源 `null` / 公开 `true` / 非公开 `false`）与 `sourceStory`（仅公开时 `{ id, title }`），详情统一显示「原来源故事已不可访问」。
- **`ENDED` 与个人收纳呈现（`PASS3-01`）**：
  - 时间轴支持 `ENDED` 事件（「这一程提前结束了」）；完成票根仍只看 `completedAt !== null`，`ENDED` 绝不生成票根。
  - 首页「走过的路」展示已完成与已提前结束的共途，个人收纳（`me.archivedAt !== null`）归入可展开的「已收纳」分组，不影响对方视图。
  - 邀请抽屉卡片补充展示 `kind`（一次交换 / 持续共途）及 `hasEscrowedLetter` 中性标识（「对方已附首封明信片，接受后寄出」），绝不展示草稿正文。

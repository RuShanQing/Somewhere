# MEMORY · 纪念册：双城日记、共同手帐、私人手记

**优先级：双城日记与私人手记 P0；共同手帐 P1（已实现）** · 主导航：纪念册 · 归属：MemoryModule

> 实现状态（2026-11-16）：私人手记 CRUD（仅本人可见）与双城日记均已实现并验收。双城日记采用「册 / 页 / 左右」三层，一次完整交换生成一张只读双页，由 Worker 幂等生成 `diary_pages`；列表不返回正文，只读双页仅两封的收发者可读，第三人 404。代码见 `apps/api/src/modules/memory/` 与 `apps/web/src/features/memories/`。**MEM2-01（2026-11-14）**：显示名统一为「私人手记」，新增可空 `content_json` 结构化正文（第 31 条迁移，只加列、不改写旧行），见 [20-memories-2.md](20-memories-2.md)。**MEM2-02 / 03 / 04**：双人书房、年度书册框架与原创书页已落库（第 32 / 33 / 34 条迁移），见 `apps/api/src/modules/notebook/` 与 `tasks/archive/MEM2-04.md`。**MEM2-05**：书册阅读器（按可用宽度双页 / 单页、稳定 ID 目录与锚点、受控富文本渲染、五类安全状态）已实现，复用既有端点、零契约与迁移变更，见 `tasks/archive/MEM2-05.md`。**MEM2-06**：媒体前置策略（病毒扫描本地可审计替身、版权提示、清理 / 保留期可空配置、EXIF 与敏感元数据去除、短时票据纯策略、私有 key 净化）已实现，零契约 / 零迁移 / 零依赖 / 零生产凭据，见 `docs/adr/0007-media-readiness-governance.md` 与 `tasks/archive/MEM2-06.md`。**MEM2-07**：图片 / 音频卡、私有本地上传、探测 / 转码、`READY` 门控、上下文授权、配额与 Worker 清理已实现为**本地可审计替身**，不是生产级病毒扫描 / 对象存储能力，见 `docs/adr/0008-media-upload-implementation.md` 与 `tasks/archive/MEM2-07.md`。**MEM2-08**：邮局明信片单方珍藏（只存引用、动态授权、失权安全占位）已实现，见 `docs/adr/0009-postcard-reference.md` 与 `tasks/archive/MEM2-08.md`。**MEM2-09**：年度冻结与双人同版本合册（`LOCKED` / `SEALED` 写关闭、manifest 双确认、`GRACE` 可提前合册）已实现，见 `docs/adr/0010-annual-volume-freeze-and-sealing.md` 与 `tasks/archive/MEM2-09.md`。**MEM2-10**：结束书房（`ENDED`，任一方可结束、幂等、双方历史只读）与作者撤回（`withdrawn_at` 覆盖层，对方只见安全占位、作者仍可读原文、不清 `sealed_at`）已实现，见 `docs/adr/0011-exit-and-author-withdrawal.md` 与 `tasks/archive/MEM2-10.md`。MEM2-10 完整验收记 **PARTIAL**：AC-3「历史修订」因仓库无修订历史表（D8=A）未验收，缺口独立保留。**MEM2-11**：隐藏附页（受控 `surpriseRef` + 独立 `notebook_surprises` 载荷、服务端时间锁、到期冻结、逻辑撤销、秘密版本参与 manifest、媒体双上下文隔离）已实现，见 `docs/adr/0012`；不新增修订历史表。**ROLES-P0-09（U-16）**：书房定向候选发起、合册清单实时排除未到期附页与受限珍藏、期满冻结态（`FROZEN_UNSEALED`）与封锁降级归档态（`CLOSED_UNSEALED`）已实现，零迁移（生命周期动态推导）。**ROLES-P1-06（U-18）**：私人手记全集脱敏静态归档导出（`GET /api/v1/memories/personal/export`）与年度书册合法终态（`SEALED` / `FROZEN_UNSEALED` / `CLOSED_UNSEALED`）实时回表脱敏静态归档导出（`GET /api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/export`）已实现。**未实现**：公开链接 / 外链分享、双城日记删除与导出、书册举报与申诉通道、生产病毒扫描 / 对象存储 / 人工审核；隐藏附页（票据 11）已实现。

## MEMORY-01 定位与边界

纪念册不是聊天记录的镜像，也不是自动公开的社区内容：
- **双城日记**：一次完整双向生活片段交换形成的私人配对页面。
- **共同手帐**：双方明确授权、可以共同维护的长期作品（P1），按服务端年份逐年成册、默认四个日历季度章节；书页与媒体能力按票据分期实现（见 [20-memories-2.md](20-memories-2.md)）。
- **私人手记**（代码 `personal_memories`，旧称「个人记忆」）：只属于自己的独立记录，可来自自己的日常或经合法授权保留的内容。

三者存储与权限模型独立。任何私人材料**不能因为被收录进纪念册就自动成为公开城市故事**。

## MEMORY-02 双城日记的生成规则（P0）

1. 在同一段共途中，A 的一张明信片和 B 的对应回复都已经 `DELIVERED`。
2. 回复记录 `replyToPostcardId`，指向被回应的信；服务端判断二者是否属于同一共途、不同作者和有效双方权限。
3. 后台生成 `diary_pages(id, passage_id, postcard_left_id, postcard_right_id)`，唯一键防止重复形成同一对卡片。
4. 页面按两座城市的故事排列，呈现双方当时自愿提供的文本与城市级标签。
5. 未送达时**不能**通过日记接口提前读取第二张明信片的内容。
6. 一次交换结束已形成完整页；无需双方成为信友，也无需保证下一轮通信。

展示顺序建议按最早寄出、城市、时间确定，而不是随机重排。作者后续搬家不修改该页历史城市信息。

### 形态（2026-10-30 已确认）

双城日记是“册 / 页 / 左右”三层，不是持续追加的流水账（从纪念册的双城日记书封进入需要登录的 `/memories/diaries` 浏览已形成的页面列表，点开单页进入 `/memories/diaries/:id`）：

- **册 = 一段共途**：由 `passage_id` 决定，提供主题与双方；
- **页 = 一次完整交换**：`diary_pages` 一行，`left = 被回信的原信`，`right = 回信`；
- **左右 = 两封信**：只读正文、寄出时间与城市级信息。

同一段共途内发生多次交换时，**每次回信生成一张新的独立双页**；旧页不改写、不追加、不合并。相邻两页可以共享一封信（上一页的右页是下一页的左页），这是“回合”结构，不是重复存储。`ONE_OFF` 共途通常只有一页，`ONGOING` 共途会随时间累积多页。

不提供手动创建、追加、合并、编辑入口；需要双方共同编辑与历史版本的场景属于 MEMORY-05 共同手帐（P1）。

### 生成条件与口径

- **优先显式回信配对**：`right.reply_to_postcard_id = left.id`、两封均 `DELIVERED`、同一 `passage_id`、不同作者；`left` 是被回信的原信。相邻显式回信页允许共享一封信（`P1←P2` 与 `P2←P3`），`P2` 分别充当前一页右页与后一页左页。
- **错身双向送达兜底配对（已批准待实施，`PASS3-02`）**：若同一共途内双方各自寄出未引用明信片（`reply_to_postcard_id IS NULL`）且均已 `DELIVERED`（例如在途错身），Worker 在完成显式回信配对后，将尚未进入 `diary_pages`（既非已有页左页也非已有页右页）的未引用已送达明信片按 `(sent_at ASC, id ASC)` 逐对匹配一封 A→B 与一封 B→A（早寄出为 `left`，晚寄出为 `right`）生成一页双城日记。
- **唯一性与对称读取校验**：`diary_pages` 在 `(postcard_left_id, postcard_right_id)` 基础上补齐 `UNIQUE (postcard_left_id)` 与 `UNIQUE (postcard_right_id)`（保留回合链相邻页共享能力，同时阻止同一封信在并发扫描下重复充当多个左页或右页）。`PostcardReader.isPair` 与 `MemoryService.isReadablePair` 同步放通合法错身配对，读取时仍校验两封均为 `DELIVERED` 且属于同一共途双方。
- `passages.progress_status` **不参与**判定，依据 PASSAGE-03 的三状态分离；页面只保存两封明信片的引用，不复制正文；任一封变为 `RESTRICTED` 后页面不返回正文，列表同步隐藏。

## MEMORY-03 双城日记的权限

| 操作 | 双方参与者 | 第三方 | 备注 |
|---|---|---|---|
| 阅读已完成的日记页 | 在双方拥有被授予的阅读权时允许 | 拒绝 | 账号、封锁和删除政策优先 |
| 编辑原信内容 | 不允许 | 不允许 | 发送后的原文不可改 |
| 删除自己的派生收藏视图 | 允许 | 不允许 | 不擅自删除对方独立持有的记录 |
| 公开发布日记页 | 需要逐项单独授权 | 默认禁止 | 不能从“已共同拥有”推导公开许可 |
| 导出包含对方内容的作品 | 按明确授权与隐私政策 | 不允许 | P0 可不提供导出 |

共途完成、归档、停泊与信友撤销不自动清空历史；但法定删除、内容违规、撤回特定公开授权等需遵循 SafetyModule 的专项处理。

> 2026-10-30：上表的“允许删除自己的派生收藏视图”是长期权限边界，**不代表 TASK-013 已提供删除接口**；本阶段不实现日记删除、软删除或 `hidden_at` 字段。

## MEMORY-04 私人手记（P0）

`personal_memories(id, owner_id, title, body, content_json?, source_type?, source_id?, created_at, updated_at)`。

- 从纪念册的私人手记书封进入需要登录的 `/memories/notes`，在同页写作和浏览已保存的记录。
- 用户手动创建/编辑/删除只属于自己的记录，默认 `PRIVATE`。正文下方提供格式、文件附件、录音和保存。页内导航离开时，未保存的修改需要用户确认。
- 若引用已收到的明信片，只记录引用与可见性判断，不把对方原文偷偷复制成可以公开发布的资源。
- 用户可以把私人手记整理成日期顺序或主题分组，但不生成必须每日打卡的机制。
- 删除本人私人手记只删除本人视图，不影响源明信片的合法保留状态。
- TASK-011 只实现手工记录；`source_type/source_id` 未落库，避免在明信片读取授权尚未接入时制造假引用。私人性是模块级不变量，不提供 `visibility/is_public` 字段。
- MEM2-01 新增可空 `content_json`：`schemaVersion = 1` 的版本化受控节点 JSON，由服务端白名单校验；`body` 保留且始终由 `content_json` 派生，旧纯文本行 `content_json = null` 并按 `body` 降级渲染。迁移只加列，不改写旧行。

## MEMORY-05 共同手帐（P1）

票据 02 已落库双人书房、正式成员与一次性邀请（`shared_spaces`、`shared_space_memberships`、`shared_space_invitations`）；票据 03 已落库年度书册与季度章节（`annual_volumes`、`volume_chapters`）；票据 04 已落库原创书页 `notebook_entries`（草稿隔离、`revision` 409、服务端 `placedAt` / `placementKey` 稳定序、一层 ECHO），见 `apps/api/prisma/schema.prisma` 与 `tasks/archive/MEM2-04.md`。票据 05 的书册阅读器是纯前端只读视图（双页 / 单页、稳定 ID 目录与锚点、五类安全状态），复用既有列表 / 章节端点，不新增表、列或契约，见 `tasks/archive/MEM2-05.md`。书房不由共途、信友或相遇推荐自动产生，`OWNER` / `PARTNER` 只是书房内属性；年册阶段由注入的服务端时钟派生，整理期精确窗口（O-10）仍待批准。媒体资产 / 配额 / 预留 / 上下文四表已落地（票据 07，见 `docs/adr/0008`）；修订历史仍为规划实体，不得当作现有表引用。

- 双方对作品的**编辑权限**须单独确认，不等同于共途参与资格。
- 条目记录作者、版本、创建/更新时间；不允许悄悄覆盖对方修改历史。
- 重要时间标注可以单独记为事件；多媒体上传前必须规划病毒扫描、版权提示、存储清理和元数据去除。MEM2-06 已把四项落地为本地可审计替身与可空配置并逐项留证（见 `docs/adr/0007-media-readiness-governance.md` §7）；本地可审计替身上传已实现，但服务端默认关闭（`MEDIA_UPLOAD_ENABLED`），生产病毒扫描未接入；不得宣称「无扫描也安全」或「内容已审核」。
- 一人撤销共同编辑权后，停止后续写入；历史读取按单独权限政策处理。MEM2-10 已把它落为「结束书房」：任一方即可结束双方共同书写，之后一切内容写入 409（`SHARED_SPACE_ENDED`），历史只读，不删除、不公开、不自动合册。
- 作者可随时撤回自己已发布的原创内容：对方立即只看到安全占位（无正文、标题、日期、媒体），作者仍可读自己的原文，但不能再编辑或重新发布；撤回不删除行、不清 `sealed_at`，合册前会改变 `manifestHash` 使旧确认失效。
- 音乐资源以合法链接/授权方式引用，不自动抓取和重传受版权保护的音频。

当前 P1 不得被 TASK-001 自动实现。

## MEMORY-06 API（建议）

- `GET /api/v1/memories/diaries`：我有权阅读的双城日记页面列表；只返回元数据（所属共途主题、城市对、两封信的日期），**不返回正文**；按形成时间倒序分页。
- `GET /api/v1/memories/diaries/:id`：单页详情，返回左右两封正文；每次请求重新校验参与者身份与两封状态，非参与者、非法 UUID、任一封受限统一 404。
- 不提供 `POST/PATCH/DELETE /memories/diaries*`：页面只能由服务端生成，本阶段不提供删除、分享、导出。
- `GET /api/v1/memories/personal`：我的私人手记。
- `POST /api/v1/memories/personal`：新建私人手记。
- `PATCH /api/v1/memories/personal/:id`：本人编辑。
- `DELETE /api/v1/memories/personal/:id`：本人删除。
- `/api/v1/memories/notebooks/*`：票据 02～04 已实现书房、一次性邀请、书架、年册、章节与书页端点；票据 05 的阅读器与票据 06 的媒体前置策略均复用现有端点、不新增路径；票据 07 新增 4 条媒体端点（**二进制流上传** / 字节读取 / 票据 / 配额）；票据 08 新增 2 条珍藏端点（`postcard-references` 写入、`postcard-candidates` 候选）；票据 09 新增 1 条合册确认；票据 10 新增 2 条（`spaces/{id}/end` 结束书房、`entries/{entryId}/withdraw` 作者撤回）；ROLES-P0-09（U-16）新增 1 条定向候选 `GET /api/v1/memories/notebooks/candidates`（互为信友或已完成共途、未封锁且无开放书房的公开名片候选，排序 BOTH → PENPAL → COMPLETED_PASSAGE → 昵称 → userId），权威清单见 `apps/api/openapi.json`。**媒体上下文（是否已随书页发布、所属书房、隐藏附页接收人）只由服务端书页流程写入**，客户端没有登记或发布上下文的端点——否则未发布条目与隐藏附页的授权会变成可伪造的客户端输入（2026-11-16 独立评审移除原有两条写端点）。

## MEMORY-07 数据完整性与异常

- 日记页面仅由真实、已送达、授权的明信片形成；不能让前端伪造“共同完成”。
- 若已到达信件因安全问题受限，派生页面不应继续泄露其正文。
- 同一封回复不会因 Worker 重试而生成重复日记页面。
- 第三方通过猜测 URL、修改 ID、搜索接口也不得读取他人的私人作品。
- 一方退出共途不能强制擦除另一方自身写作的全部合法历史；作者的隐私撤销范围需要独立明确。

## MEMORY-08 验收

- 已完成双向交换可以生成一页且只生成一页双城日记。
- 回复尚未送达时，日记详情不得出现该回复的正文。
- 相关参与者按照授权可读；其他用户无法通过任何 API 获取。
- 私人手记默认仅本人可见，支持保存、编辑和删除。
- 关系归档不自动公开、清空或锁死既有合法记忆。
- 共同手帐的书房、年册、章节、原创书页、阅读器、媒体卡、珍藏引用、合册、结束书房、作者撤回与隐藏附页已开放；隐藏附页的秘密载荷在到期前不进入任何普通响应，统计仍按已发布书页计数一次，不用对方草稿或隐藏内容凑统计。
- 结束书房后双方仍可读到仍获授权的历史；未合册显示「未合册 · 历史只读」，已合册保留真实印章，不补造合册时间。作者撤回后对方只得到安全占位。
- U-16 终态收口：年册响应携带动态推导的 `lifecycleState`（`OPEN / GRACE / SEALED / FROZEN_UNSEALED / CLOSED_UNSEALED`，不落库、无迁移）。合册确认只允许 `GRACE`；整理期届满未双签呈现 `FROZEN_UNSEALED`（清理未决确认、关闭草稿与截止点后解锁的附页）。单向 / 双向封锁对既有成员统一按已结束只读（`CLOSED_UNSEALED`，已合册仍 `SEALED`）呈现：一切写入与合册确认 409 `SHARED_SPACE_ENDED`，历史已发布内容保留只读，作者撤回不受影响，解除封锁且未真实结束时恢复原状态；非成员与管理员仍统一 404 / 401。`manifestFacts` 与锁内复算严格排除未到 `unlockAt` 的附页与 `RESTRICTED` 珍藏；合册后珍藏受限保留版位与 `sealedManifestHash`，阅读层实时占位。媒体字节 / 票据仍按 MEM2-07 封锁优先统一 404（不暴露方向）。
- 同一段共途的多次交换形成多页；旧页不因新回信而改变。
- 相邻两页共享一封信时不视为重复内容，存储中仍只有一份正文。
- 日记列表不返回正文；详情在任一封受限时不可读。
- 不提供手动追加、合并、编辑或公开入口。

> 当前边界：私人手记与双城日记已实现并验收；共同手帐的书房、年度书册、原创书页、阅读器、媒体治理层、媒体卡（本地可审计替身）、单方珍藏、冻结 / 合册、结束书房 / 作者撤回、隐藏附页（含 Worker 到期中性唤醒 `NOTEBOOK_SURPRISE_UNLOCKED` 与未决合册确认失效联动）、合册前只读 `manifestSummary` 核对清单（仅统计已发布书页、非 `RESTRICTED` 珍藏引用与已到期附页及其季度分布，严禁泄露对方未发布草稿与未到期/过 cutoff 附页），以及私人手记与终态年度书册（`SEALED` / `FROZEN_UNSEALED` / `CLOSED_UNSEALED`）脱敏静态归档导出（`GET /api/v1/memories/personal/export` 与 `GET /api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/export`，`Cache-Control: no-store` 无缓存、每次实时回表复检 `Postcard.status`、剥离草稿/对方撤回原文/未到期或已撤销或越截止点附页/`RESTRICTED` 珍藏正文及媒体私密路径、不生成公开链接）均已实现。珍藏读取由服务端二次校验「本册双方之间 + 当前可读」；撤回与结束书房在锁内复查，不依赖前端判断。双城日记暂不提供删除或导出；书册内容无人工审核 / 举报通道；书页修订历史表未落库。

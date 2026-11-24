# 05 · 共同手帐 V17 数据模型、排序与状态机（逻辑 Prisma 契约）

> 设计契约，**不是直接复制成 Prisma Schema**。现有 Somewhere 的 ID、外键、命名和迁移历史由 Codex Phase 00 审计后对齐；当前原项目的 `diary_pages`、`personal_memories`、`postcards`、`passages` 不应被复制或破坏。

## 1. 实体关系（逻辑模型）

```mermaid
erDiagram
    User ||--o{ SpaceMembership : belongs
    SharedSpace ||--o{ SpaceMembership : has
    SharedSpace ||--o{ SpaceInvitation : invites
    SharedSpace ||--o{ Volume : owns
    SharedSpace ||--o{ MediaQuota : budgets
    Volume ||--o{ Chapter : organizes
    Volume ||--o{ Entry : drafts_in
    Volume ||--o{ BookPlacement : contains
    Entry ||--o{ EntryRevision : revisions
    Entry ||--o{ Entry : echoes
    Entry ||--o{ Surprise : embeds_reference
    BookPlacement ||--o| Entry : original_entry
    BookPlacement ||--o| PostcardReference : archived_postcard
    MediaAsset ||--o{ MediaUse : used_by
    Entry ||--o{ MediaUse : contains
    Surprise ||--o{ MediaUse : protects
    Volume ||--o{ SealConfirmation : signed
    MediaAsset ||--o{ MediaVariant : provides
    MediaAsset ||--o{ UploadSession : uploaded_by
```

`BookPlacement` 到 Entry 或 PostcardReference 为**二选一**引用，数据库 CHECK 与外键必须保证合法；实际设计可以采用等价 joined table，不强制逐表照抄。

## 2. 模型及不变量

### `SharedSpace` 和成员/邀请

- `SharedSpace`: `id`, `title`, `timeZone`（合法固定 IANA）, `status:PENDING_PARTNER|ACTIVE|PAUSED|ENDED`, `createdAtUtc`, `endedAtUtc?`, `updatedAtUtc`。
- `SpaceMembership`: `(spaceId,userId)` 唯一，历史成员身份不可被结束操作直接删除；保留 `acceptedAtUtc/status/endedAtUtc` 以判定历史访问与作者撤回。
- `SpaceInvitation`: 仅保存令牌 hash、目标用户/约束、失效时间、接受/撤回时间；同时接受最多一人加入，正式成员最多两人。第三方不得通过邀请 token 获取正文。
- **ENDED 为终止状态**，不恢复旧书房写入、不补办旧册合册。暂停允许在仍满足双方授权/安全条件时恢复。

### `Volume`

- `id`, `spaceId`, `year`, `cadence:YEAR|QUARTER`（QUARTER 仍待排期）, `quarter`, `title`, `coverTheme`, `epigraph`, `status:OPEN|GRACE|LOCKED|SEALED`, `contentRevision`, `manifestHash?`, `sealedAtUtc?`, `createdAtUtc`, `updatedAtUtc`。
- 每书房每自然年最多一个 YEAR，章节 1–3、4–6、7–9、10–12；若将来启用 QUARTER，同年制式互斥需事务或排他约束。
- 阶段转换按 `SharedSpace.timeZone` 下**本地日历**计算：年度内 OPEN、次年 Jan1–Jan30 GRACE、Jan31 00:00 进入 LOCKED（这是 V17 的可执行 30 天精确定义建议，时区要经审计/产品核准）。
- 书册可以在 OPEN/GRACE/LOCKED **提前通过合法双人确认**直接 SEALED；不得 LOCKED 自动 SEALED。任一书房 ENDED 时，非 SEALED 书册依原阶段作为未合册历史只读；不修改 `sealedAtUtc`。
- LOCKED 与 SEALED 后**内容及装帧全面不可修改**：包括 title/coverTheme/epigraph/Chapter.label、Entry 标题正文/事件日期、媒体、珍藏。隐私撤回不等于普通修订。
- 若需要 `writeClosedReason`, 可以取 `PERIOD_END|SPACE_ENDED|SEALED` 由服务端推导或记录，不得通过写书册状态伪造真实封存。

### `Chapter`

- `id`, `volumeId`, `order`, `label`, `monthStart`, `monthEnd`, `theme`，唯一 `(volumeId,order)`。年度章为日历季度，仅**入册时刻**决定所属章。
- **不可使用 `Entry.eventDate/occurredOn` 校验 Entry 必须属于该月**。跨年 GRACE 内容建议尾部补遗（如 `AppendixPlacement`/特殊章节），仍需正式产品确认；实现前不得将其硬编码为用户决议。

### `Entry`（原创）

- `id`, `volumeId`, `authorId`, `kind:DIARY|NOTE|ECHO`, `parentEntryId?`, `recipientId?`, `state:DRAFT|PUBLISHED|WITHDRAWN`, `title`, `contentJson`, `schemaVersion`, `revision`, `eventDate?`, `createdAtUtc`, `publishedAtUtc?`, `updatedAtUtc`, `withdrawnAtUtc?`。
- `ECHO.parentEntryId` 必须指向同书房已正式发布的 `NOTE`，不以原 NOTE 的时间决定 ECHO 排序；回音作者与来源作者不得被请求体伪造。无无限嵌套。
- `NOTE/ECHO` **没有**书内 `SENT/deliveredAt` 状态；统一 `DRAFT → PUBLISHED`。真实邮局 `Postcard` 是其他模块的业务，不转为 Entry。
- 草稿仅作者能读，正式发布后双方动态授权阅读；OPEN/GRACE 作者可编辑合法类型，LOCKED/SEALED 禁止所有普通 PATCH。WITHDRAWN 禁止通过历史版本/媒体回溯获取内容。
- 条目原始 `eventDate` 仅用于事实展示/用户记录，不驱动 chapter、order 或 Volume.year。
- 索引优先 `volumeId + authorId + state` 和 parent; 正式目录查询依据 `BookPlacement`。

### `BookPlacement`（所有书页统一排序）

- `id`, `volumeId`, `entryId?`, `postcardReferenceId?`, `placedAtUtc`, `orderKey`, `chapterId?`, `createdById`。
- Entry 或 PostcardReference **恰好一个**引用，且目标都属于同一 volume/space；对每个正式 Entry 最多一个 Placement；同一引用不得重复占位。
- `placedAtUtc` 从**服务端事务的有效入册时刻**确定，`orderKey` 由服务端单调分配或稳定组合键保证并发一致；不可允许客户端传入/更新。
- 目录按 `(placedAtUtc,orderKey)` 升序，升降序切换仅是 UI 展示变体，不改变持久逻辑顺序；`updatedAt`、`eventDate`、`Postcard.deliveredAt` 不得使已有 Placement 移动。
- 编辑条目后 Placement 不变；隐藏附页解锁后仍在原位；作者撤回后该位置可显示非泄密占位。

### `PostcardReference`

- `id`, `volumeId`, `postcardId`（指向现有邮局业务的主键或受控 reader token）, `createdById`, `createdAtUtc`。
- 唯一 `(volumeId,postcardId)` 以阻止同一本书重复珍藏；单方事务创建 + Placement，无第二人批准状态、不加独立撤销展示许可模型。
- 必须检查**两位书房成员与邮局信件关联、已送达、当前查看权**。正文/媒体不复制为共享 Entry；每次读取重新走 PostcardReader 动态 ACL；源失权安全占位。
- **普通从本册移出**是否实现待产品确认；不能以此为由偷偷加入展示许可黑名单。

### `EntryRevision`

- `id`, `entryId`, `version`, `title`, `contentJson`, `createdAtUtc`, `editedById`，唯一 `(entryId,version)`。
- 仅在 OPEN/GRACE 且书房 ACTIVE、作者合法情况下创建普通修订；LOCKED/SEALED 不能再新增普通版本。
- 读取每个历史版本必须继承**当前**条目和用户权限；撤回后即使有旧修订也不得公开正文。

### `Surprise`

- `id`, `entryId`, `creatorId`, `recipientId`, `style:ENVELOPE|FOLD`, `state:DRAFT|SCHEDULED|WITHDRAWN`, `payloadJson`（独立受保护表）, `schemaVersion`, `unlockAtUtc`, `unlockTimeZone`, `unlockLocalDateTime`, `genericLabel`, `showUnlockDate`, `createdAtUtc`, `withdrawnAtUtc?`。
- 作者可预览；指定接收人仅在服务器 now>=unlockAt 且书册历史授权有效且未撤回时读取。ACTIVE→ENDED 不自动撤销依然合法的未来解锁，安全封锁优先。
- 发布 Entry 时冻结秘密版本，之后作者可撤回而不能悄悄替换正文；payload 不进入普通 Entry 或历史版本快照。

### `MediaAsset / MediaUse / UploadSession / MediaQuota`

- `MediaAsset`: `id,spaceId,ownerId,uploadYear,kind:IMAGE|DRAWING|AUDIO|VIDEO,status,durationMs?,originalBytes,retainedBytes,checksum`；`AUDIO` 新内容承载上传和浏览器录音。若数据库历史有 `VOICE`，必须给兼容迁移，不丢素材。
- `MediaVariant`: 受控存储 key、字节、格式、时长等，不给客户端公开永久 URL。
- `MediaUse`: `targetKind:ENTRY|SURPRISE`，目标 ID 二选一且 FK/CHECK 合法；上下文决定权限，不能只看 SharedSpace 成员身份。
- `UploadSession`: 绑定 `target`, idempotencyKey, 预留字节、上传到期与状态；断网重试不能重复扣配额；书册进入 LOCKED 后不能将未完成会话结果插回旧册。
- `MediaQuota`: `(spaceId,uploadYear)` 唯一，`usedBytes/reservedBytes/limitBytes` 用整数/BigInt；年以**实际上传成功发生时**的书房时区为准，不按日记事件日期或书册年份。**1 GiB 是暂定默认非最终批准**。

### `SealConfirmation / SealManifest`

- `SealManifest`: 书册 ID、所有已入册引用/顺序、相关 Entry 版本、章节/封面/题词/书名的**完整确定性哈希或版本**；秘密只包含安全版本/引用元数据，不能把秘密 payload 暴露到合册页面。
- `SealConfirmation`: `(volumeId,userId)` 唯一，`manifestHash/contentRevision`, `confirmedAtUtc`, `state:ACTIVE|REVOKED|STALE`；必须是两个不同的正式成员同意**同一版本**。
- OPEN/GRACE 发生合法内容/装帧/珍藏变更使旧确认失效；LOCKED 后不允许正常变更。撤回作为安全可见性变化，不能使已封存内容重新暴露。
- 最后确认与书房 ENDED/内容变更竞争须在同一事务隔离下确定先后；不能 END 后自动完成确认。
- 任何作者未发布私人草稿，不得作为 B 可以看见的封存阻断项。

### `AuditEvent`（建议）

仅保存 actor / space / subject ID、动作、时间、request ID，不保留标题/正文/秘密 payload/音频文件名或长期有效播放票据。

## 3. 状态机

```mermaid
stateDiagram-v2
    [*] --> PENDING_PARTNER
    PENDING_PARTNER --> ACTIVE: 第二名成员明确接受
    ACTIVE --> PAUSED: 单方暂停
    PAUSED --> ACTIVE: 授权条件满足时恢复
    ACTIVE --> ENDED: 任一成员结束
    PAUSED --> ENDED: 任一成员结束
```

```mermaid
stateDiagram-v2
    [*] --> OPEN
    OPEN --> GRACE: 次年1月1日
    GRACE --> LOCKED: 次年1月31日 00:00
    OPEN --> SEALED: 合法双方同版确认
    GRACE --> SEALED: 合法双方同版确认
    LOCKED --> SEALED: 合法双方同版确认
```

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PUBLISHED: publish + placedAt
    PUBLISHED --> PUBLISHED: 仅OPEN/GRACE合法修订
    PUBLISHED --> WITHDRAWN: 作者撤回
```

`ENDED + 非 SEALED` 为**永久未合册历史只读**（内容状态不变，仅写入权限被终止）；`SEAL_PENDING` 在确认表中表达，不作为必须线性流转的年度阶段。

## 4. DB 级安全与迁移约束

1. 成员席位上限 2、SpaceMembership 唯一、年册唯一、Placement 引用二选一、书册单封原信、Revision 唯一必须用数据库约束/事务而不只靠 DTO。
2. `postcardId` 引用原邮局对象，不能 copy `Postcard.body` 进新的共享条目表；动态源授权不可缓存为永久准入。
3. `placedAt/orderKey` 必须由服务器写入，且不得由客户端修改；发布事务须为入册排序唯一权威。
4. 任何普通写接口需在 DB 提交时再次验证年册在时区截止内、书房 ACTIVE、Volume 非 SEALED、当前作者权限；避免请求开始时合法但截止后写入。
5. 个人草稿、秘密 payload、媒体 storageKey 分开表/DTO，不得被通用 include 或缓存泄漏。
6. 优先增量 migration，不重构现有 `diary_pages/personal_memories/postcards`；历史 schema 迁移/回填需可回滚和测试。
7. 所有开关先以真实代码现状为准；季度成册与开放问题不可偷偷通过 Schema 新能力被默认启用。

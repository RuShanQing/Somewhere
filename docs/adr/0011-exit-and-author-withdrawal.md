# ADR 0011 · 结束书房、作者撤回与历史只读

- 状态：已采纳（2026-11-16）
- 关联：`specs/20-memories-2.md`（MEM2-AC-13）、`specs/11-memories.md` MEMORY-05、票据 `tasks/memories-2/10-exit-and-withdrawal.md`、ADR 0004 / 0005 / 0010

## 1. 背景

MEM2-02 起书房有 `PENDING_PARTNER / ACTIVE / PAUSED / ENDED` 四个状态，但 `PAUSED` 与 `ENDED` 从来没有写入点：`ended_at` 列存在、没有服务端能写。MEM2-09 让 `LOCKED` / `SEALED` 关闭了内容写入，写关闸只判「年册阶段 + 合册记录」，不看书房关系。

票据 10 要求：任一方结束书房后双方仍能读到仍获授权的历史，但不再产生新内容或新合册确认；未合册如实显示「未合册 · 历史只读」；作者能撤回自己已发布的原创内容，撤回后正文、修订与媒体立即对对方受限；封锁与安全处置始终优先。

## 2. 决策

### 2.1 `ENDED` 是书房关系状态，不是年册时间阶段（D1=A）

- `ANNUAL_VOLUME_STAGES` 仍是 `OPEN / GRACE / LOCKED`；`SEALED` 仍是独立双确认记录；`ENDED` 只出现在 `shared_spaces.state`。
- 任一方成员即可结束，不需要另一方批准；`spaceEndable` 只允许 `ACTIVE / PAUSED`，待邀请态由「撤回邀请」处理。
- 幂等：已 `ENDED` 的重复请求返回 200，保留第一次写入的 `ended_at`，不改成员行。
- **不引入成员级「历史成员」状态**：双方在 `ENDED` 后都被视为历史成员，读取权由 `state` 推导。`shared_space_memberships` 不加列，避免在 4 个 ACL 消费点（`SharedSpaceAccess`、`NotebookVolumeAccess` 的 counterpart、`SharedSpaceReader`、`memberCount`）各写一遍过滤。
- 年册归属不变：`annual_volumes.space_id` 仍属书房，结束不迁移、不复制、不删除、不改 `sealed_at`。
- 结束时间与合册时间取自同一注入时钟（`NOTEBOOK_CLOCK`），否则两个时间戳无法排序比较。

### 2.2 写关闸：关系优先于阶段，合册与撤回是仅有的两个例外

`NotebookVolumeAccess.requireWritable` 的顺序固定为：

1. 对象级 ACL（书房存在、成员、未封锁）→ 失败统一 404；
2. `spaceWriteClosed(state)`（`ENDED`）→ 409 `SHARED_SPACE_ENDED`；
3. `volumeWriteClosed({ stage, sealedAt })` → 409 `ANNUAL_VOLUME_LOCKED` / `ANNUAL_VOLUME_SEALED`。

覆盖的写面：创建草稿、普通编辑、发布、珍藏、开启新年度书册（`requireSpaceWritable`）。仅有两个例外，且都显式实现：

- **合册确认**在 `LOCKED` 下允许（MEM2-09 已定），`ENDED` 下拒绝；
- **作者撤回**不受 `LOCKED` / `SEALED` / `ENDED` 限制（见 2.4）。

### 2.3 统一事务锁序与锁内复查（修复 MEM2-09 的 TOCTOU）

锁序固定为 **`shared_spaces` → `annual_volumes`**：

- `VolumeSealRepository.withSpaceLock` 先 `SELECT ... FROM shared_spaces ... FOR UPDATE`；
- `withVolumeLock` 在同一事务里再锁年册行，回调拿到锁内重新读取的 `volume` 与 `space`；
- 结束书房、建册、草稿 / 编辑 / 发布 / 珍藏、合册确认全部走这条路径；结束只锁书房行。

锁内复查（不得把事务外快照当最终判断）：

| 写面 | 锁内复查 |
|---|---|
| 草稿 / 编辑 / 发布 / 珍藏 | 空间状态 + 年册阶段 + `sealedAt` |
| 建册 | 空间状态 |
| 合册确认 | 空间状态、成员资格、封锁、`sealedAt`、阶段、manifest 哈希 |
| 作者撤回 | 成员资格 + 作者身份 + 行状态 |

MEM2-09 的 `confirm` 曾在锁内复用事务外的 `ctx.space.state`；本票改为锁内重读，并补了「屏障」竞态用例（测试自己持锁、真实请求排队、提交后再断言）。

### 2.4 撤回是访问覆盖层（D2=A、D4=A、D5=A）

- 新增可空 `notebook_entries.withdrawn_at`；**不新增状态枚举**，行保持 `state = PUBLISHED`，`revision` 递增。
- 不删除行、不留物理副本、不清 `sealed_at`、不改 `sealed_manifest_hash`。
- 可见性单点 `entryViewerState`：

| 行状态 | 作者 | 另一位成员 |
|---|---|---|
| `DRAFT` | `FULL` | `HIDDEN` |
| `PUBLISHED`，未撤回 | `FULL` | `FULL` |
| `PUBLISHED`，已撤回 | `WITHDRAWN_SELF`（可读原文） | `WITHDRAWN_OTHER`（安全占位） |
| 已撤回后再编辑 / 发布 | 409 `NOTEBOOK_ENTRY_WITHDRAWN` | 404 |

- 撤回后不能重新发布、不能普通编辑；重复撤回幂等并保留第一次的 `withdrawn_at`。
- 只有「作者本人 + 已发布」可以撤回：他人作品与不存在的 ID 一律 404，自己的草稿 409（不泄露他人存在性）。

### 2.5 撤回的授权不依赖封锁（专项设计）

普通读取遵守「封锁优先」，但撤回是作者对自己作品的隐私处置：如果对方封锁就能冻结作者的撤回权，等于让第三人决定作者能否收回自己的文字。

因此 `withdraw` **不使用** `require` / `requireWritable`，只要求：

1. 书房存在，且年册确实属于该书房（锁内校验）；
2. 读者仍是该书房成员；
3. `author_id === 读者`，行是 `PUBLISHED`。

这比普通读取**更窄**（不返回任何内容，只写撤回时间并撤销媒体上下文），不新增端点，也不扩大任何读取面。

### 2.6 媒体与正文同事务收窄

`media_contexts` 的撤销必须与 `withdrawn_at` 在同一个事务里提交：撤回事务内调用 `MediaReaderService.revokeEntryContexts(entryId, ownerId, tx)` 删除该书页的全部上下文。提交后：

- 对方按 `entryId` 读取字节 / 缩略图 / 票据一律 404（`DENIED_CONTEXT_MISMATCH`）；
- 作者本人的私有媒体仍可读（走所有者分支）；
- 不存在「正文已撤回、媒体仍开放」的中间状态。

### 2.7 manifest 与合册历史

- `manifestFacts` 只取 `state = PUBLISHED AND withdrawn_at IS NULL`：合册前撤回会改变 `manifestHash`，旧确认自动失效（`SEAL_VERSION_CHANGED`），与 MEM2-09 的版本语义一致。
- 合册后的撤回不回写 `sealed_manifest_hash`：历史合册事实（当时由哪些页组成）与当前可见内容分开表达。
- 已合册的书房被结束：`sealed_at` 保留，只能翻阅；未合册的书房被结束：不补造合册时间、不生成确认票。

### 2.8 占位契约不弱化既有必填字段

`NotebookEntryDto` 的 `title` / `content` / `body` **仍是必填**。对方看到撤回页时返回空串与空文档（`schemaVersion = 1` 的最小 doc），并用 `withdrawn: true` / `withdrawnAt` 区分「撤回」与「确实很短的正文」。这样不把原本必填的字段改成 nullable，也不需要旧客户端改解析。

占位隐藏：标题、正文、富文本节点、媒体标识（随 content 一起清空）、`eventDate`。保留：`id / spaceId / volumeId / chapterId / kind / state / revision / isMine / placedAt / placementKey / createdAt / updatedAt / publishedAt`——这些是这本书的共享结构，`pageOrder` 本来就暴露顺序。

### 2.9 结束后允许再次建立新书房（D7=A）

`findOpenPair` 只拦 `PENDING_PARTNER / ACTIVE / PAUSED`，所以同一对用户可以在一间书房 `ENDED` 后再建一间新书房。旧书房不被替换、不被删除：`GET /spaces` 同时返回 `ENDED` 与 `ACTIVE`，前端必须同时给出「历史书房」入口与当前书房入口。

## 3. 被否掉的选项

| 选项 | 为什么不用 |
|---|---|
| 把 `ENDED` 加进年册阶段枚举 | 关系状态与时间阶段语义不同；会破坏 `stage` 契约与前端判断 |
| 为「历史成员」新增成员状态列 | 需要在 4 处 ACL 消费点各写一遍过滤，任一处漏改就是越权；本票只需要「双方只读」 |
| 结束书房时删除成员行 | 会让双方立刻失去历史读取权，违反票据「仍能读到仍获授权的历史」 |
| 撤回时删除行或清空正文 | 违反「撤回不等于物理删除」，也丢失作者自己的记录 |
| 撤回时新增 `WITHDRAWN` 状态 | 改动 `NotebookEntryState` / `EntryListState` 契约与所有查询；覆盖层已足够 |
| 撤回继续走 `require`（受封锁影响） | 让对方的封锁决定作者能否收回自己的文字 |
| 把占位字段改成 `null` | 弱化既有必填契约，所有消费者都要改；用空串 + `withdrawn` 更安全 |
| 撤回与媒体撤销分两个事务 | 中间窗口会出现「正文已撤回、媒体仍可读」 |
| 结束与合册各自锁不同的行 | 反向取锁会死锁；必须统一 `shared_spaces → annual_volumes` |
| 结束自动合册 | 伪造双方确认，MEM2-09 已禁止 |

## 4. 受影响范围

- 数据：第 39 条业务迁移 `20261116140000_add_notebook_entry_withdrawn_at`，只加一个可空列，不改写旧行。
- 后端：`domain/shared-space.ts`（`spaceWriteClosed` / `spaceEndable`）、`domain/entry-visibility.ts`、`shared-space.repository.ts`（`endSpace`）、`shared-space.service.ts`（`end` + `endedAt`）、`notebook-volume-access.service.ts`（空间状态 + `requireSpaceWritable`）、`volume-seal.repository.ts`（锁序 + 成员读取 + manifest 过滤）、`volume-seal.service.ts`（锁内复查）、`notebook-entry.repository.ts`（撤回、搜索排除、统计排除）、`notebook-entry.service.ts`（撤回 + 占位）、`annual-volume.service.ts`（建册锁）、`media-reader.{service,repository}.ts`（事务内撤销上下文）、DTO 与错误码。
- 当时契约：87 → 89 条路径（当前 91 条；`POST .../spaces/{id}/end`、`POST .../entries/{entryId}/withdraw`）；`SharedSpaceDto.endedAt`；`NotebookEntryDto.withdrawn / withdrawnAt`；条目状态枚举不变。
- 前端：纪念册首页的历史书房入口、书房页结束入口与状态文案、阅读器撤回占位与作者撤回按钮。

## 5. 迁移与回滚

迁移只加 `notebook_entries.withdrawn_at`，无回填。回滚：

1. 删除两个端点与前端入口（结束 / 撤回按钮、历史书房列表）；
2. 撤回 `requireWritable` 中的空间状态判断与 `withVolumeLock` 的书房行锁；
3. `ALTER TABLE "notebook_entries" DROP COLUMN "withdrawn_at"`；
4. 书页、珍藏、媒体与邮局数据不受影响；`sealed_at` 不会被回滚触碰。

## 6. 验证

- 单元：`spaceWriteClosed` / `spaceEndable`、`entryViewerState` / `canWithdrawEntry`、manifest 排除撤回页后哈希变化。
- 集成（真实 PG / HTTP，21 条）：`ENDED` 后 5 条写面 409 且读取保留；`ENDED + 未合册` 无确认票；`ENDED + SEALED` 印章保留；撤回占位 / 作者原文 / 目录结构 / 搜索不泄漏；媒体字节、缩略图、票据同事务 404；撤回幂等与越权 404；合册前撤回使旧票失效；合册后撤回不改写 `sealed_manifest_hash`；**可控事务屏障**验证「结束先提交 → 待处理确认 409」与「合册先完成 → 结束保留 SEALED」；发布 / 编辑 / 珍藏与合册并发的封存后不变量；封锁 / 解除封锁 / 撤回 / 合册叠加不复活正文；旧 `ENDED` 与新 `ACTIVE` 并存；历史只读下草稿仍私有；结束幂等与待邀请态 409。
- Web 组件：撤回占位与作者提示、两步确认撤回、`ENDED` 文案与写入口消失、`ENDED + SEALED` 印章保留、历史书房入口。
- E2E：真实两人撤回 → 对方占位 → 结束书房 → 双方历史只读 + API 409 + 1440 / 390 截图。

## 7. 已知限制

- O-10（30 天整理期精确窗口与 IANA 时区）仍 OPEN；本票不改 UTC + 可配置宽限期的临时约定。
- 没有条目修订历史表，因此「历史修订立即受限」只能覆盖当前行与媒体上下文；不宣称可回溯每次修订。
- 不做「撤回后恢复 / 反撤回」，也不做「结束后重新开启同一间书房」。
- 结束与撤回都不发送通知（保持慢社交低压力，通知偏好仍待批准）。
- 撤回占位保留 `placedAt` 等结构时间戳：这些是书册共享结构，`pageOrder` 已暴露顺序；如需更严格隐藏，需另立规格。

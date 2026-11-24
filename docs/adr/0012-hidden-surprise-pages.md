# ADR 0012 · 隐藏附页：服务端时间锁与独立载荷

- 状态：已采纳并实施（2026-11-16，MEM2-11）
- 关联：`tasks/memories-2/11-hidden-surprise-pages.md`、`specs/20-memories-2.md`（MEM2-AC-14）、`specs/11-memories.md` MEMORY-05、ADR 0004 / 0005 / 0008 / 0010 / 0011

## 1. 背景

票据 10 已实现 `ENDED` 历史只读与作者撤回，但书册中还没有「未来才拆封的附页」。`media_contexts` 从票据 07 起预留了 `surprise_id / unlock_at / recipient_id`，`decideMediaAccess` 也已有时间锁分支，但**没有任何 HTTP 写入方**，且该分支只校验接收人与时间，不校验书房成员、父条目状态或引用是否仍在（DISCOVER 报告 S-1 / S-2）。

用户 2026-11-16 以 `P1=A … P16=A` 批准正式领取 MEM2-11，并把 S-1 / S-2 作为新增写入能力的 P0 安全前置条件。年度冻结的 O-10 时区协议继续 OPEN，本票不得复用或修改。

## 2. 决策

### 2.1 受控 `surpriseRef` 与独立载荷

- 普通 `notebook_entries.content_json` 只新增一个白名单节点 `surpriseRef`，属性仅 `surpriseId / style / genericLabel / showUnlockDate`；`payload`、`mediaId`、URL、解锁时间、接收人、子树一律 422。
- 秘密载荷单独落 `notebook_surprises.payload_json`；同一书页最多一个 active 附页，由手写 partial unique index `notebook_surprises_one_active_per_entry` 保证（Prisma schema 不表达 partial index，迁移需人工核对）。
- 一张书页最多一个引用，载荷内禁止再出现 `surpriseRef`；不新增 `NotebookEntryKind`，不产生独立页或新 `pageOrder` 节点。
- 私人手记共用同一内容协议，但服务端明确拒绝 `surpriseRef`；隐藏附页只属于共同手帐。

### 2.2 时区快照与到期判定

- 客户端提交本地日期时间 + IANA 时区；服务端在 `domain/surprise-time.ts` 唯一一次换算成 UTC，保存 `unlock_at` 与创建时 `timezone` 快照。
- 用 `Intl.DateTimeFormat.formatToParts` 求偏移并验证候选：非法时区、DST 不存在时间、无法消歧的重复时间、过去时间全部 422，不静默猜测。
- 到期判定只有 `unlockAt <= serverNow`（含等号），且只认注入的 `NOTEBOOK_CLOCK`；媒体读取也复用同一注入时钟。
- 创建后用户设备时区变化不影响已落库的 UTC 事实；**不复用、不修改 O-10 的年度阶段规则**。

### 2.3 接收人与动态授权

- `recipient_id` 只能由服务端在卷级事务内从书房成员推导；客户端不能提交 `recipientId / unlockAt / payload / mediaContext` 等授权事实。
- 作者随时按本人权限预览（父条目撤回后仍可）；普通书房封锁仍优先于预览，不能借预览绕过封锁。
- 指定接收人只在「仍是成员 + 未封锁 + 父条目已发布且未撤回 + 引用仍存在 + 未撤销 + 已到期」时可读。
- `ENDED` 是历史只读：到期解锁属于读取，仍按原计划发生；写入一律 409 `SHARED_SPACE_ENDED`。`PENDING_PARTNER` 在对象级 ACL 处 404。

### 2.4 到期冻结、撤销与撤回

- `unlockAt <= now` 后，载荷、秘密媒体、接收人、解锁计划一律冻结（409 `NOTEBOOK_SURPRISE_FROZEN`），即使年册仍在 `OPEN / GRACE`；父条目作者撤回权保留。
- 移除 `surpriseRef` 时，在**同一受保护事务**内把附页行 `revoked_at` 置位（逻辑撤销，不物理删除）、递增版本、撤销秘密媒体上下文；旧 `surpriseId` 之后任何直接接口都 404。`LOCKED / SEALED / ENDED` 下移除同样被写关闸拒绝。
- 父条目撤回保留附页行供作者预览，但事务内撤销秘密媒体上下文；接收人的附页详情、字节、缩略图与票据全部 404。
- 媒体源失权时，文字载荷按其独立权限仍可读，媒体显示安全占位，不继续使用旧票据授予新访问。

### 2.5 秘密版本与合册 manifest

- `notebook_surprises.payload_version` 是参与 manifest 的**不透明版本事实**。载荷、解锁计划、媒体绑定或移除引用都会在同一卷级事务内递增它。
- `manifestFacts` 只把 `{ id, version }` 附在仍被引用且未撤销的书页上；**载荷正文、秘密媒体、动态读取结果绝不进入 manifest**，也不放可离线猜测的裸正文摘要。
- 因此：载荷修改 → `manifestHash` 真实变化 → 旧确认票 409 `SEAL_VERSION_CHANGED`；`SEALED` 后任何载荷编辑 409；到期纯读取不改 `sealed_manifest_hash`、不改父条目 `revision`、不写 `sealed_at`。
- 无附页的年册 manifest 事实与票据 10 完全一致，历史确认哈希不受迁移影响。

### 2.6 媒体双上下文隔离（S-1 / S-2）

- `media_contexts` 的附页上下文只由服务端书页流程写入，`entry_id` 必须为 null，并与 `surprise_id / unlock_at / recipient_id` 同时存在；客户端没有任何登记 / 改写入口。
- 写入侧：同一 `mediaId` 不得同时建立普通条目上下文与秘密上下文；两个方向都在事务内 `assertNotEntryMedia / assertNotSurpriseMedia` 拒绝，不默默破坏既有正常书页。
- 读取侧：附页媒体每次重新核对 `NotebookSurpriseReader` 的成员资格、父条目撤回、引用是否仍在、附页是否撤销、时间边界与媒体 `READY / CLEAN`；普通 `entryId` 入口若发现秘密上下文直接 404。
- `MediaService` 复用 `SharedSpaceReader` 与 `BlockPolicy`，`decideMediaAccess` 的附页分支新增 `surpriseActive / parentPublished / parentWithdrawn / refPresent` 动态检查，不再只凭 `recipientId + unlockAt` 放行。

### 2.7 事务与并发

- 创建、编辑、调整解锁计划、绑定 / 撤销秘密媒体、移除引用都属于内容写入，统一复用 `shared_spaces → annual_volumes` 锁序（`withVolumeLock`），锁内复查空间状态、成员、封锁、父条目作者、年册阶段、`sealedAt` 与 `payloadVersion`。
- 解锁是纯读取：不取锁、不回写、不触发通知。
- 与 `ENDED` / 合册确认并发时，只有两种可解释的先后：先结束则附页编辑 409；先编辑则合册确认读到新版本哈希。

### 2.8 前端与低压力提示

- 阅读器用 `NotebookEntryDto.surprise: { id, unlocked, unlockAt? }` 摘要决定是否可拆封；未授权时 `unlockAt` 恒为 null。
- 到期前只显示通用封印卡片；作者可预览、接收人到期后可键盘拆封，尊重 `prefers-reduced-motion`。
- 载荷文字通过独立 `GET` 下发；媒体在文字视图里只贡献安全占位，不提前暴露私有媒体。
- **不实现定时通知 / 推送 / 后台催促**；用户主动打开书册时才看到中性「有一页附页已可拆封」提示，不含正文、封面或数量，不产生已读回执。
- 零新增 npm 依赖；浏览器自动检测默认 IANA 时区并允许手动更正，不引入完整时区列表。

## 3. 被否掉的选项

| 选项 | 为什么不用 |
|---|---|
| 把载荷塞进条目 JSON | 普通读接口、搜索、目录、manifest 都会泄漏秘密 |
| 新增独立书页 kind / `pageOrder` 节点 | 破坏稳定阅读顺序与合册事实，且需要新契约枚举 |
| 客户端提交 UTC 解锁时间 | 无法保存创建时时区快照，DST 与设备时区变化不可解释 |
| 时间到达时写回条目解锁 | 会改 manifest / `sealedManifestHash`，且把读取变成写 |
| 把秘密正文摘要放进 manifest | 可离线猜测，违反「载荷不入 manifest」 |
| 只校验 `recipientId + unlockAt` 的媒体分支 | 撤销、撤回、封锁、引用移除后可提前读取秘密媒体 |
| 移除引用时物理删除载荷行 | 丢失作者预览与审计事实；逻辑撤销已足够 |
| 用独立定时通知实现「到期提醒」 | 原始 AC-5 按 P11 解释为书内中性提示；不做定时服务，不虚报 |

## 4. 数据、契约与回滚

- 第 40 条业务迁移 `20261116160000_add_notebook_surprises`：只建表与索引，不改写旧行。
- 契约 89 → 91 条路径：`POST .../entries/{entryId}/surprises`、`GET|PATCH .../surprises/{surpriseId}`；`NotebookEntryDto` 新增可选 `surprise` 摘要；`NotebookSurpriseDto` 只向作者 / 已解锁接收人返回载荷。
- 生成链路：DTO → `pnpm openapi:export` → `pnpm api-client:generate` → `tests/contract/check-contract.ts` → Web；未手写 `generated.ts`。
- 回滚：删除 3 条端点与前端入口、`DROP TABLE notebook_surprises`、还原 `content` 白名单与 manifest 事实；`sealed_at` 与既有书页数据不受影响。

## 5. 验证

- 单元：时区（非法 / DST gap / 重复 / 跨年 / 设备时区变化）、访问矩阵、到期冻结、内容协议、manifest 版本、媒体动态授权。
- 集成（14 条 HTTP 黑盒）：泄漏扫描、时间边界、ID 移植、合册版本、`SEALED` / `ENDED` / 撤回 / 封锁、媒体全通道、双上下文、移除引用、并发屏障。
- E2E：真实两个浏览器上下文 + 1440 / 390 截图 + 键盘拆封 + reduced-motion；时间推进只经隔离测试库脚本。
- `pnpm verify` 11/11 PASS，体积 entry / JS / CSS 在 160 / 720 / 80 KB 预算内，未放宽阈值。

## 6. 已知边界

- 不新增修订历史表：MEM2-10 AC-3 的完整验收继续记 **PARTIAL**，附页载荷也不宣称可回溯每次修订（P15）。
- 书册内容仍无人工审核 / 举报通道（ADR 0005）；`O-10` 仍 OPEN。
- 附页媒体在 Web 文字视图里只显示安全占位；完整媒体渲染与编辑 UI 不属于本票范围，但 API 与票据 / 字节授权已按同一动态规则验证。
- 引用尚未绑定就被弃用的附页行不可读、无副作用，由后续孤儿扫描覆盖；本票不做物理清理。

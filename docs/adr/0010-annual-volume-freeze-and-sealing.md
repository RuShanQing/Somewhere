# ADR 0010 · 年度冻结与双人同版本合册

- 状态：已采纳（2026-11-16）
- 关联：`specs/20-memories-2.md`（MEM2-AC-10）、`specs/11-memories.md`、票据 `tasks/memories-2/09-freeze-and-sealing.md`、ADR 0004

## 1. 背景

MEM2-03 已让 `OPEN / GRACE / LOCKED` 由注入时钟派生，但阶段只影响响应字段与前端文案：`LOCKED` 年册仍可创建 / 编辑 / 发布书页，也可继续珍藏明信片。`SEALED` 在代码、表与端点中都不存在，只有设计文本。

票据 09 要求：旧年册在服务端时间边界后全面冻结；冻结不自动合册；只有两位成员对同一版本分别确认才盖「已合册」；单票不能封存；并发不伪造双确认；作者未发布草稿不泄露、也不阻断合册。

## 2. 决策

### 2.1 写关闭是年册级单一守卫

新增 `volumeWriteClosed({ stage, sealedAt })` 纯策略：`SEALED` 优先于 `LOCKED`，两者都返回关闭原因，`OPEN / GRACE` 未合册时可写。

唯一写入口是 `NotebookVolumeAccess.requireWritable`：

- 先做与读取相同的对象级 ACL（书房存在、成员、未封锁、年册属于书房），失败统一 404；
- 再按阶段 / 合册记录返回 409 `ANNUAL_VOLUME_LOCKED` / `ANNUAL_VOLUME_SEALED`；
- 条目创建 / 编辑 / 发布与珍藏写入共用它，**不在 controller 或各 service 里复制判断**；
- 读取（书架、详情、章节、条目、珍藏、媒体票据 / 字节）继续走 `require`，不因冻结而关闭；
- 合册确认是 `LOCKED` 下唯一允许的书册写动作，不被写守卫误杀。

会改变 manifest 的写（发布、已发布条目编辑、珍藏）与合册确认都先锁同一条 `annual_volumes` 行（`SELECT ... FOR UPDATE`），再复查写关闭。草稿创建 / 编辑不改变 manifest，但也走同一把锁，避免在合册提交后写入新草稿。

### 2.2 SEALED 是独立记录，不是第四种阶段

- `ANNUAL_VOLUME_STAGES` 仍为 `OPEN / GRACE / LOCKED`，不改契约枚举；
- `annual_volumes` 增加可空 `sealed_at` 与 `sealed_manifest_hash`，两列必须同时为空或同时非空；
- 新增 `volume_seal_confirmations`：每位成员一张票，`UNIQUE(volume_id, user_id)`；票绑定 `manifest_hash`；
- 详情返回独立的 `seal` 对象，`stage` 仍由时间派生。`GRACE` 中合册成功后 `stage` 仍是 `GRACE`，但写关闭。

`LOCKED` 不写 `sealed_at`，也不会自动合册。

### 2.3 manifest 只由服务端事实生成

`manifestHash = sha256(canonicalJson(facts))`，facts 包含：

- 年册：`id / spaceId / year / coverPreset / coverTitle / coverEpigraph`（O-06 起纳入解析后的书名与题词）；
- 章节：`id / quarter / title`（解析后的自定义章名或季度默认标题）；
- **已发布**原创书页：`id / authorId / kind / chapterId / title / content / eventDate / revision / placedAt / placementKey`；
- 珍藏引用：`id / postcardId / chapterId / placedAt / placementKey`。

明确排除：

- 未发布草稿（另一方看不到，也不阻断合册）；
- 邮局正文与当前可读性（源信可能在合册后受限 / 被清理）；
- 封锁状态、媒体当前可用性、读者身份；
- 客户端提交的任何 manifest 内容、成员 ID 或时间。

数组按季度 / `(placedAt, placementKey, id)` 排序，对象键递归排序；同一组事实无论查询顺序如何都得到同一哈希。`revision` 参与哈希，编辑后即使正文相同也会被视为新版本。

### 2.4 双人同版本确认

- 允许确认的阶段：`GRACE` 与 `LOCKED`（D2=B）；`OPEN` 拒绝，避免活跃年份被提前冻结；
- 书房状态必须 `ACTIVE`，且两位成员都已存在；
- 客户端只提交服务端下发的 `manifestHash`；服务端在卷行锁内重新计算，不匹配返回 409 `SEAL_VERSION_CHANGED`；
- 只统计与当前哈希一致的两张票才写 `sealed_at`；单票永远不封存；
- 旧哈希的票保留在表中但不计票，因此 manifest 变化会让原确认自动失效，不需要额外撤销流程；
- 重复确认是幂等 upsert；已合册后重复确认直接返回当前状态；
- 没有反合册 / 取消合册路径。

### 2.5 合册不替代动态安全检查

`SEALED` 只是「这本书当时由哪些页组成」的历史记录：

- 每次读取仍走 `SharedSpaceAccess`（封锁优先，非成员 / 封锁统一 404）；
- 珍藏引用仍走 `PostcardReader.resolveTreasured`，源信 `RESTRICTED` / 物理清理时只显示安全占位；
- 媒体票据 / 字节仍按发布状态、上下文与封锁动态判定；
- 未来的作者撤回（票据 10）是访问覆盖层，不清空 `sealed_at`，也不能借已合册绕过撤回。

## 3. 被否掉的选项

| 选项 | 为什么不用 |
|---|---|
| 把 `SEALED` 加进阶段枚举 | 会破坏既有 `stage` 契约与旧客户端；合册是双人记录，不是时间阶段 |
| 用 `contentRevision` 计数器做版本 | 每次写都要维护计数器，漏一处就产生假版本；manifest 哈希本身就能当版本 |
| 客户端提交 `sealed` / 确认时间 / 成员 ID | 等于让客户端写入授权事实，违反 ADR 0004 |
| `LOCKED` 时自动 `SEALED` | 伪造双方确认；票据明确禁止 |
| 合册时保存完整内容快照 | 票据不要求；会把私人正文复制出第二份存储，扩大泄露面 |
| `LOCKED` 只在前端隐藏按钮 | 后端仍可写；必须服务端拒绝 |
| 在 09 里新增装帧写接口（封面 / 书名 / 题词 / 章名） | D3=A：这些字段当前没有写入口，本票只冻结现有写面；新增会扩大契约与 UI |
| 合册后允许取消 / 解除 | 会制造「已合册」事实漂移；票据未要求，且与历史记录语义冲突 |
| 在 09 内修 `resolveTreasured` 的配对防御 | 与票据 09 验收无关；作为独立加固项记录 |

## 4. 受影响范围

- 数据：第 38 条业务迁移 `20261116130000_add_volume_seal_confirmations`，只加可空列 + 一张表 + 约束，不改写旧行。
- 后端：`domain/annual-volume.ts` 写关闭 / 合册资格；`domain/volume-seal.ts` canonical manifest / 哈希 / 确认视图；`volume-seal.repository.ts` 卷行锁、manifest 事实、确认票、合册；`volume-seal.service.ts` 只读状态与确认事务；`notebook-volume-access.service.ts` 写守卫；条目 / 珍藏服务接入；`annual-volume.service.ts` 详情带 `seal`；`notebook-volumes.controller.ts` 新增确认端点；错误码 `ANNUAL_VOLUME_LOCKED` / `ANNUAL_VOLUME_SEALED` / `SEAL_VERSION_CHANGED`。
- 当时契约：86 → 87 条路径（当前 91 条）；`AnnualVolumeDetailDto.seal`；`ConfirmVolumeSealDto`；生成客户端同步。
- 前端：年度书册列表 +「开启今年」；冻结 / 合册时隐藏写入口；合册状态、确认按钮与服务端时间印章；旧的「不宣称冻结」断言按新行为更新。
- 测试：`annual-volume` / `volume-seal` 单元，`notebook-volume-freeze` 集成 7 条，Web 6 条，E2E 1 条；受影响旧回归全部重跑。

## 5. 迁移与回滚

迁移只加 `sealed_at` / `sealed_manifest_hash` 与 `volume_seal_confirmations`，无数据回填。回滚：

1. 删除确认端点与前端入口；
2. `DROP TABLE volume_seal_confirmations`；
3. 删除两列与 CHECK。

书页、珍藏、媒体与邮局数据不受影响。

## 6. 验证

- 单元：写关闭组合、合册资格、manifest 顺序无关 / 内容敏感 / 草稿排除、确认视图只计当前哈希。
- 集成：`LOCKED` 下 4 条写路径 409 且读取保留；单票不封存；GRACE 双人同版封存且 `stage` 不变；manifest 变化使旧票失效；两位成员并发确认只有一个 `sealed_at`；同一成员并发只留一张票；草稿不泄露 / 不阻断；合册后封锁 404、源信受限安全占位。
- Web：冻结隐藏写入口；单方确认等待、无印章；合册印章只来自服务端时间；确认只提交 `manifestHash`；旧版本错误可重读。
- E2E：真实两人、真实书页、测试库退年份 → 冻结 → API 写 409 → 先一方确认无印章 → 另一方确认后印章出现 → 合册后写 409；1440 / 390 截图。
- RED 证据：临时移除珍藏写守卫 → 珍藏返回 201（expected 409）；把双确认阈值改为 1 → 单票即封存；移除哈希比较 → 旧票仍可封存；还原后 7/7 通过。

## 7. 已知限制

- O-10 精确时区与截止日仍 OPEN；本票按 UTC 日历边界 + `NOTEBOOK_VOLUME_GRACE_DAYS`（默认 30）执行，并标注为临时规则（D1=A）。
- 封面 / 书名 / 题词 / 章名写接口已于 2026-11-30（O-06：`PATCH .../volumes/:volumeId/binding`）补充落地，严格复用 `requireWritable` 与 `withVolumeLock`，并将解析后的 `coverTitle` / `coverEpigraph` / `chapters[].title` 纳入 `manifestHash`；`LOCKED` / `SEALED` / `ENDED` 一律 409 拒绝。
- 没有「撤回本人待确认票」端点；确认后若内容不变但改变主意，只能等对方确认或保持未合册。票据未要求，留待票据 10。
- 合册后作者草稿仍私有但不能再发布；没有「草稿移出」或「草稿补录」。
- 只保存 `sealed_manifest_hash`，不保存内容快照；审计只能确认版本标识，不能从哈希反推正文。
- `PostcardReader.resolveTreasured` 仍未重复校验书房配对（当前不可利用）；建议在票据 10 前单独加固。

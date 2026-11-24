# ADR 0009 · 邮局明信片单方珍藏：引用表与动态授权

- 状态：已采纳（2026-11-16）
- 关联：`specs/20-memories-2.md`（MEM2-AC-09）、`specs/11-memories.md` MEMORY-05、`specs/05-postcards-delivery.md`、票据 `tasks/memories-2/08-postcard-treasuring.md`

## 1. 背景

书册需要「把双方已送达的邮局明信片收进这本书」：单方动作、不需要对方确认、只保存引用，并且源信权限变化时不得继续暴露正文。既有实现里书页（`notebook_entries`）与明信片（`postcards`）是两个模块的边界：书页正文是作者原创内容，明信片正文受投递时间、`RESTRICTED` 与收发双方身份约束。

## 2. 决策

1. **新表 `postcard_references`**：`space_id` / `volume_id` / `chapter_id` / `postcard_id` / `created_by_id` / `placed_at` / `placement_key`。
   - `UNIQUE (volume_id, postcard_id)`：同册同信只有一个有效引用；重复与并发珍藏靠它收敛（先写后读，不做先查后写）。
   - `UNIQUE (volume_id, placement_key)` + `(placed_at, placement_key)` 索引：与书页共享同一套稳定序键，阅读顺序只需一次合并。
2. **`postcard_id` 不建外键**：邮局是另一个模块的边界。加外键会让邮局的存档 / 清理动作被书册束缚，且「源信不可用」本来就是产品需要的状态（安全占位），不是数据损坏。这与 `media_contexts.entry_id` 的取舍一致。
3. **授权只问邮局**：写入前 `PostcardReader.readTreasurable(viewer, counterpart, postcardId, now)`；读取时 `resolveTreasured(viewer, ids, now)` 逐条重算。判定条件：这两人之间、`DELIVERED`、`deliverAt <= now`、且 `canReadPostcardBody` 为真。任一不成立 → 404（不区分不存在与无权），读取侧 → `available=false`。
4. **顺序由服务端给**：`GET .../entries` 额外返回 `postcardReferences` 与 `pageOrder`（已发布条目 + 引用的 ID 序列，按 `(placedAt, placementKey)` 升序）。前端只按这个序列渲染，不做二次排序。草稿与全文搜索只作用于条目，不进入阅读流。
5. **候选端点**：`GET .../postcard-candidates` 只列「两人之间已送达、当前可读、本册还没珍藏」的信，返回 `postcardId` / 时间 / `fromMe` / 40 字摘录。摘录在读取时生成，不落库、不参与搜索。
6. **不做**：独立「撤销共同展示许可」双人流程、黑名单、把珍藏移出书册（设计稿仍列为待定）、把引用做成富文本内容节点。

## 3. 被否掉的选项

| 选项 | 为什么不用 |
|---|---|
| 把引用存成 `notebook_entries` 的一条（`kind=...`）或 `content` 里的 `postcardRef` 节点 | 会把「引用」和「作者原创正文」混在一个状态机里：草稿 / 发布 / revision / 乐观锁都会套在引用上，而引用没有草稿、也不该被编辑；`ALLOWED_NODE_TYPES` 是硬闸门，加节点等于让编辑器能伪造引用 |
| 拆出通用 `book_placements` 表（把条目的 `placedAt/placementKey` 也搬过去） | 会重写票据 04 已发布的数据模型与全部排序用例，收益只是「更贴近旧设计稿」；本票只需要新增一种页，不需要重排已有页 |
| 给 `postcard_id` 加外键 | 跨模块耦合 + 与「安全占位」语义冲突（源信被清理时引用应当保留成占位，而不是级联删除或阻塞删除） |
| 客户端传 `placedAt` / `placementKey` | 与 MEM2-04 一致：入册时间与稳定序只能由服务端决定 |

## 4. 受影响范围

- 新增：`postcard_references` 表与迁移 `20261116120000_add_postcard_references`；`PostcardReader.readTreasurable / listTreasurableBetween / resolveTreasured`；`NotebookVolumeAccess`（条目与引用共用的年册守卫）；`NotebookPostcardReferenceService`；两个端点。
- 修改：`GET .../entries` 响应新增 `postcardReferences` / `pageOrder`（向后兼容的增量字段）；`NotebookEntryService.list` 组装阅读顺序；`NotebookModule` 引入 `PostcardModule`。
- 当时契约：84 → 86 条路径（当前 91 条）。

## 5. 迁移与回滚

迁移只新增一张表与索引、校验，不改写既有行。回滚：删除两个端点与前端入口，`DROP TABLE postcard_references`（书页与邮局数据不受影响）；`GET .../entries` 里多出的两个字段对旧客户端无副作用。

## 6. 验证

集成 7 条（单方珍藏、404 分支、受限占位、重复/并发幂等、不改邮局状态、候选、阅读顺序合并）、单元 3 条（珍藏资格纯函数）+ 3 条（阅读器与珍藏面板）、E2E 1 条（真实两人 + 真实送达 + 单方珍藏）。证据见 `tasks/archive/MEM2-08.md`。

## 7. 已知限制

- ~~`LOCKED` 年册仍可写~~（ADR 0009 当时的限制；票据 09 已实现 `LOCKED` / `SEALED` 写关闭，见 `docs/adr/0010`）。
- 候选上限 50 条、条目列表仍全量返回（与票据 05 的既有限制一致）。
- 引用一旦写入没有删除入口；「移出书册」需产品决策后再加。
- 2026-11-16（`MEM2-08-PATCH`）：读取侧已补二次校验。`resolveTreasured` 现在同时要求 `isPostcardBetween(viewerId, counterpartId, postcard)` 与 `canReadPostcardBody`，`counterpartId` 只由服务端 `NotebookVolumeAccess` 提供并沿调用链透传；写入侧规则未变。该加固是数据库完整性防御（公开 API 无法产生非配对引用），不改变任何 DTO 或契约。


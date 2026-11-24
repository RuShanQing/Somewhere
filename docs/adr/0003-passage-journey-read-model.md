# 共途旅程：只读聚合层现算，不落表、不写事件

共途 2.0 需要在一屏里同时回答「双方邮戳到哪了」「这一程发生过什么」「它接在哪一段之后」「能不能看一眼票根」。这四件事分别属于 Passage（状态与续程）、Postcard（投递事实）与 Memory（双城日记）三个模块，没有哪个模块单独拥有全部答案。决定：新增只读的 `journey` 模块，只依赖各领域已导出的 Reader / Service，对外提供 `/passages/:id/journey`、`/timeline`、`/lineage` 与列表批量摘要 `/journeys?passageIds=` 四个读端点；不新增数据表、不复制正文、不缓存、不写任何状态。

## Considered Options

- **在 PassageModule 内直接注入 PostcardReader**：拒绝。`PostcardModule` 为了发送许可已经依赖 `PassageModule`（`findSendContext`），反向注入会形成模块级循环依赖，只能靠 `forwardRef` 掩盖，而架构检查的跨模块白名单并不校验 DI 图，问题会藏在运行期。
- **把投递事实写入 `passage_events`，让事件表成为唯一来源**：拒绝。要在寄出事务与 Worker 那条 `UPDATE ... FOR UPDATE SKIP LOCKED` 的裸 SQL 上各加一次写入，还要为历史数据回填并给事件表补唯一约束；收益只是省掉一次读取侧合并，风险却落在已经压测过的投递链路上。
- **前端组合既有 `GET /postcards/archive`**：拒绝。档案只含 `DELIVERED`，拿不到「正在邮路上」，邮戳会退化成一枚二值开关，而这恰恰是本次改版最想表达的状态。
- **把三个端点拆进各自模块**：拒绝。旅程是一个整体叙事，拆开后前端要为一屏发三次请求、做三次错误处理，且三处会各自实现一遍权限过滤。

## Consequences

- `journey` 是只读模块，没有任何写方法；它不拥有数据，因此也不承担任何状态迁移责任。邮戳组件不得修改 Passage 状态。
- 明信片的「寄出」与「送达」不写事件表，而是从 `postcards.sent_at / delivered_at` 派生。这两列本身就是带主键与毫秒时间戳的稳定事实，天然幂等、可覆盖历史，不需要回填。
- `passage_events` 继续只记录共途自身的状态变更，语义保持为「改变了共途的操作」，不扩张成传输日志。
- 时间轴因此必须合并两个来源，游标需同时编码发生时间、来源与记录 ID，否则同一毫秒内的事件会在翻页时重复或漏掉。
- 新增模块必须登记进 `tests/architecture/check-boundaries.mjs` 的跨模块白名单，且只允许依赖白名单内的 `*.service`；不得直接访问他人 Repository 或 Prisma。
- 读取端不缓存。若将来引入缓存，必须支持撤回与安全处置的即时失效，否则「已送达」会比事实多活一段时间。
- 现实约束：`GET /passages` 目前不分页且一次返回全部共途。旅程首页与续程序列都建立在这一点上；一旦列表改为分页，`lineage` 必须承担完整的树形查询。

# 邮局通信档案 · 评估（PO-UX-11）

> **状态同步（2026-11-11）**：`PO-ARCH-01` 的 API / 索引与 `PO-ARCH-02` 的 `/post-office/archive` 页面均已实现并纳入回归门禁；本文保留当时的评估与变更方案记录，不再代表当前未完成项。实测见 `docs/testing.md` §37、§38。
> 日期：2026-11-09。相关产品稿：`specs/16-post-office-archive.md`。

## 0. 结论摘要

1. **现有 API 不足以支撑档案**：`/inbox` 只有已送达来信、`/transit` 只有在途寄件；没有任何「已寄出的历史」列表，也没有月份/方向参数。
2. **分页只有 offset**（`limit`/`offset`，最大 50），首页够用；档案是追加型列表，建议用现有 admin 列表的 keyset 游标模式。
3. **不需要新表、不需要新字段**；需要两条复合索引（收到按 `delivered_at`、寄出按 `sent_at`）。
4. **建议新增一个只读接口** `GET /api/v1/postcards/archive`，而不是改 `/inbox` 的语义。
5. **建议 v1 不收受限信件、不做「全部」混合方向**；受限仍可通过通知/直接链接进入详情，正文照旧为空。
6. 属于 **P2**，先批准 API + 索引，再写页面。见 §9 的变更方案。

## 1. 现状核查

### 1.1 接口与 DTO

| 接口 | 查询 | 返回 | 说明 |
|---|---|---|---|
| `GET /postcards/inbox` | `limit` 1–50（默认 20）、`offset` | `id`、`senderNickname`、`deliveredAt` | 仅 `status=DELIVERED` 且 `deliverAt <= now`；按 `deliveredAt desc` |
| `GET /postcards/transit` | 同上 | `id`、`deliverAt`、`stage: TRAVELING` | 仅 `status=IN_TRANSIT`；按 `deliverAt asc`；无正文 |
| `GET /postcards/summary` | — | incoming / inTransit / drafts 各最多 5 条 | 首页专用 |
| `GET /postcards/drafts` | 同上 | 草稿摘要 | 草稿只属于本人 |
| `GET /postcards/:id` | — | 详情（含 `body`、城市、参与者、`canReply`、`passageId`） | 权限见 §1.3 |
| `GET /postcards/recipients` | `passageId?` | 收件人 | 白名单 ∪ 信友；不开放搜索 |

- 列表 DTO 都不含正文、城市、对方 ID、状态，只够首页摘要；档案行需要这些字段。
- 详情 DTO 虽全，但用它逐条补数据会产生 N+1，不能作为列表方案。
- 现有列表的分页 DTO：`apps/api/src/modules/postcard/dto/list-query.dto.ts`（`limit`/`offset`，`@Max(50)`）。

### 1.2 分页与游标

- 邮局列表：offset 分页，`take: limit, skip: offset`（`postcard.repository.ts` 的 `listIncoming` / `listTransit`）。
- 已有游标范式：`apps/api/src/modules/auth/domain/role-change.ts` 的 `encodeAdminCursor` / `decodeAdminCursor`，base64url `at|id`，`limit + 1` 判断 `nextCursor`，非法游标返回 422。
- 邮局没有复用这套游标；管理端也没有把它抽到 common。

**判断**：档案需要 `(时间, id)` 的稳定游标；直接复用同一编码格式即可，不必引入新依赖。

### 1.3 访问边界（现状）

`apps/api/src/modules/postcard/domain/visibility.ts`：

- `OTHER` → 统一 404（`resourceNotAccessible`）。
- 收件人 + `IN_TRANSIT` → 详情 404（不是只把正文置空）。
- 收件人 + `DELIVERED` 但 `deliverAt > now` → 404。
- `RESTRICTED` → 双方可打开详情，但 `body` 返回 `null`。
- 寄件人始终可读自己写下的正文（在途也可读）。
- `canReply` 只对收件人、已送达、共途、双方允许且无封锁时为 true。

`getPostcard` 的 404 与 `body=null` 是两层边界：**在途收件人拿不到任何入口，受限双方拿得到入口但拿不到正文**。

### 1.4 受限信件与列表

- `/inbox` 只查 `status=DELIVERED`，所以被处置为 `RESTRICTED` 的信会从首页来信列表消失。
- 送达通知和直接链接仍能打开详情；正文为空。
- 现有 E2E（`postcard-reports.spec.ts`）就依赖这个行为。

### 1.5 现有索引

`apps/api/prisma/schema.prisma` 的 `Postcard`：

```prisma
@@index([receiverId, status, deliverAt])
@@index([status, deliverAt])
@@index([senderId, status])
@@index([passageId])
```

- 收到：`receiverId + status` 可用，但按 `deliveredAt` 排序没有覆盖。
- 寄出历史：`senderId + status` 可用，但没有 `sentAt` 排序/范围索引。
- 现有 `/inbox` 的 `ORDER BY delivered_at DESC` 同样没有覆盖索引；新增收到档案索引会顺带改善首页。

## 2. API 差距表

| 能力 | 现有 | 差距 | 建议 |
|---|---|---|---|
| 收到档案（按月） | `/inbox`：已送达、offset、仅 3 个字段 | 无月份、无游标、缺城市/对方 ID/状态 | 新档案接口，不改 `/inbox` |
| 寄出档案（已送达） | 无；`/transit` 只有在途 | 完全没有「已寄出的历史」查询 | 新档案接口的 `direction=sent` |
| 方向筛选 | 两个端点，方向由端点决定 | 无法在同一个列表切换/组合 | `direction=received\|sent` 参数 |
| 月份筛选 | 无 | 无日期范围参数 | `from`/`to` ISO，服务端校验 ≤32 天 |
| 分页 | offset（`limit`/`offset`） | 新信插入会造成重复/漏读 | `(occurredAt,id)` 游标 + `nextCursor` |
| 列表字段 | 无城市、无对方 ID、无状态 | 档案行无法渲染 | 新 DTO，一次查询带关系 |
| 正文 | 列表都不返回 | 无 | 新 DTO 也不返回，契约测试锁定 |
| 受限 | `/inbox` 自动排除；详情 `body=null` | 档案语义未定义 | v1 排除；详情规则不变 |
| 权限 | 详情按角色判定；列表按本人 | 无 | 新接口只接受会话用户，绝不接受 `userId` |
| 共途标记 | 详情有 `passageId` | 列表无 | 新 DTO 带 `passageId`（不带主题） |
| 汇总 | `/summary` 各 5 条 | 与档案无关 | 不改 |

## 3. 产品 Spec 与信息架构

完整产品稿见 `specs/16-post-office-archive.md`。核心：

- 路由 `/post-office/archive`，查询参数 `?direction=received|sent&month=YYYY-MM`；不新增主导航。
- 页头 + 方向单选 + 月份选择 + 档案行列表 + 「加载更多」。
- 行只显示日期、对方昵称、城市路径、已抵达状态与「打开」；没有正文摘要。
- 空态、错误 + 重试、加载更多失败就地重试、到底提示。
- 440/768/390 单列，≥1024 可放宽到 720px 阅读列；与现有 `.page` 风格一致。

## 4. 数据库影响分析

### 4.1 结论

**不需要新表、不需要新列、不需要回填。** 只需要两条索引：

```prisma
@@index([receiverId, status, deliveredAt(sort: Desc), id(sort: Desc)])
@@index([senderId, status, sentAt(sort: Desc), id(sort: Desc)])
```

### 4.2 为什么

- 收到档案：`WHERE receiver_id = ? AND status = 'DELIVERED' AND delivered_at >= ? AND delivered_at < ? ORDER BY delivered_at DESC, id DESC`。
- 寄出档案：`WHERE sender_id = ? AND status = 'DELIVERED' AND sent_at >= ? AND sent_at < ? ORDER BY sent_at DESC, id DESC`。
- 两者都需要「过滤 + 排序 + 游标」一条索引走完；现有索引在排序列上缺列。
- `status` 只取一个值，仍放进索引前缀，便于与现有查询模式一致。

### 4.3 迁移与部署

- 迁移命名建议：`20261109xxxxxx_add_postcard_archive_indexes`。
- Prisma 默认在事务里 `CREATE INDEX`，会短暂锁写。当前表量级可以直接跑；若线上已大，需要 `CREATE INDEX CONCURRENTLY`（不能放在事务里），应单独写 raw SQL 迁移或运维脚本。
- `CONCURRENTLY` 失败会留下 invalid index，需要 `DROP INDEX` 后重试；回滚只需删除索引，不影响数据。
- 写入成本：每封信新增一次索引维护；当前每日发送有上限，影响可忽略。

### 4.4 验证

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sender_id, delivered_at
FROM postcards
WHERE receiver_id = $1 AND status = 'DELIVERED'
  AND delivered_at >= $2 AND delivered_at < $3
ORDER BY delivered_at DESC, id DESC
LIMIT 21;
```

期望走 `postcards_receiver_archive_idx`，不出现 Seq Scan / Sort。

## 5. 月份与方向筛选的可行性

| 问题 | 结论 |
|---|---|
| 能否按月份筛选？ | 能。收到按 `deliveredAt`、寄出按 `sentAt`；用半开区间 `[from, to)` |
| 能否按收信/寄信筛选？ | 能。`direction=received/sent`；两者是不同关系列，分别查询，不做 UNION |
| 时区怎么算？ | 建议客户端按本地时区算出 `from`/`to` 的 ISO 时间，服务端只校验范围。若用 `month=YYYY-MM`，必须固定一个时区（如 Asia/Shanghai），否则跨时区用户会看到错月 |
| 为什么不做「全部」？ | 收到按送达时间、寄出按寄出时间，混合排序需要额外定义 `occurredAt` 与 UNION 游标；v1 不做，避免半成品时间线 |
| 在途/草稿？ | 不进档案；在途留在首页，草稿留在「继续写信」 |

## 6. 权限与隐私风险

| 风险 | 说明 | 处理 |
|---|---|---|
| 越权读取他人档案 | 新接口若接受 `userId` 会放大枚举面 | 只从会话取用户，DTO 不接收用户参数 |
| 正文泄漏 | 列表最容易顺手带 `body` | 新 DTO 不含正文；契约测试断言响应无 `body`/`email`/坐标 |
| 在途收件人 | 档案若包含在途信会绕过 404 边界 | 只查 `DELIVERED`；收件人还要求 `deliverAt <= now` |
| 受限信件 | 在档案里聚合会重新暴露处置对象 | v1 排除；详情/通知入口保持现状 |
| 封锁 | 封锁后历史信件是否消失？ | 保持现状：已送达信件保留；档案不过滤封锁 |
| 月份推断 | 月份筛选只返回本人信件，不构成他人行为泄露 | 无需额外限制 |
| 游标伪造 | base64 可被改写 | 游标只编码时间+ID，服务端仍以会话用户过滤；非法格式 422；不产生跨用户读取 |
| 城市隐私 | 城市是城市级公开信息 | 只返回 `id/name/countryCode`；不返回坐标、住址 |

## 7. 现有业务是否需要改动

- **投递算法**：不改。档案只读 `status/timestamps`。
- **详情权限**：不改。档案行进入现有详情。
- **首页**：不改；只在首页加入口链接。
- **通知**：不改。
- **受限处置**：不改；只是档案 v1 不列出。
- **全站导航**：不改。

## 8. 开发优先级

| 阶段 | 内容 | 优先级 | 依赖 |
|---|---|---|---|
| 0 | 批准本评估的产品口径（时区、受限、方向）与索引迁移 | P2 | 用户 |
| 1 | API + 索引 + 契约/集成测试 | P2 | 阶段 0 |
| 2 | 档案页 + 入口 + E2E/无障碍 | P2 | 阶段 1 |
| 3 | 「全部」混合方向、按人筛选、导出 | P3 | 阶段 2 之后另行评估 |

不进入 P0/P1：档案是回看能力，不解决当前寄信/收信主路径；先保证 API 与索引方案获批，避免先做 UI 再补数据层。

## 9. 变更方案（已由 PO-ARCH-01 实施）

### 9.1 新接口

```http
GET /api/v1/postcards/archive
  ?direction=received|sent
  &from=2026-11-01T00:00:00.000Z
  &to=2026-12-01T00:00:00.000Z
  &limit=20
  &cursor=<opaque>
```

响应：

```json
{
  "items": [
    {
      "id": "uuid",
      "direction": "received",
      "status": "DELIVERED",
      "counterpart": { "id": "uuid", "nickname": "远方的人" },
      "originCity": { "id": "uuid", "name": "里斯本", "countryCode": "PT" },
      "destinationCity": { "id": "uuid", "name": "上海", "countryCode": "CN" },
      "passageId": null,
      "sentAt": "2026-11-01T...",
      "deliverAt": "2026-11-04T...",
      "deliveredAt": "2026-11-04T..."
    }
  ],
  "nextCursor": null
}
```

- 排序：`received` → `deliveredAt desc, id desc`；`sent` → `sentAt desc, id desc`。
- 游标 payload：`direction|at|id`，base64url；方向不匹配直接 422。
- 参数校验：`from < to`、跨度 ≤32 天、`limit` 1–50；`direction` 枚举。
- 权限：会话用户；`received` 过滤 `receiverId`，`sent` 过滤 `senderId`；不接受 `userId`。
- 只查 `status=DELIVERED`；`received` 再加 `deliverAt <= now`。
- 一次 Prisma 查询带 `sender/receiver`（只选 id/nickname）与两个 city（id/name/countryCode），无 N+1。

### 9.2 数据库

- 两条索引（见 §4.1），无表结构变更。
- 迁移需批准；大表用 `CONCURRENTLY`。
- 回滚：删除索引即可；接口下线和索引删除互不依赖。

### 9.3 前端

- 新增路由 `/post-office/archive` 与页面；首页加入口；不改主导航。
- 复用 `PageHeader`、`EmptyState`、`SectionCard` 或纸面 ledger 行；不引入新依赖。
- 游标只保存在页面状态，不写入 URL（`direction`/`month` 写 URL）。

### 9.4 工时与风险

- 规模：API 中、页面中、测试中；主要风险是索引迁移与月份时区口径，不是 UI。
- 若索引暂不批：可用现有索引 + 内存排序做原型，但**不能上线**（长历史会退化为全表排序）。

## 10. 测试与验收方案

### 10.1 单元

- 游标 encode/decode：空、非法 base64、非法日期、非 UUID、方向不匹配。
- 日期范围：`from >= to`、跨度 >32 天、非法 ISO。
- `limit` 边界 1/50/51。

### 10.2 集成（真实 PostgreSQL）

1. 收到：跨两个月的 3 封信，按月份筛选只返回对应月份，顺序 `deliveredAt desc`。
2. 寄出：2 封已送达 + 1 封在途；只返回已送达，`sentAt` 排序正确。
3. 翻页：25 条、`limit=10`，翻 3 页无重复；两页之间插入一封新送达信，游标页不重复/不跳过。
4. 受限：处置后不出现在档案；原收件人/寄件人仍可打开详情且 `body=null`。
5. 越权：第三人调用档案只得到自己的空列表；直接访问他人详情仍 404。
6. 契约：响应无 `body`/`email`/坐标；401；非法游标 422。
7. 封锁：封锁双方的历史信件仍在档案中，详情仍可读（与现状一致）。
8. 索引：`EXPLAIN` 命中新索引；迁移 dry-run 通过。

### 10.3 E2E

- 收到/寄出切换、月份切换、加载更多、空态、错误 + 重试；
- 390 无横向滚动；键盘完成筛选与翻页；屏幕阅读器可读列表与「已加载 N 封」；
- 既有邮局 E2E 不回归。

### 10.4 验收标准

- 无正文/隐私字段进入列表响应；
- 在途、受限、第三人三条边界不回退；
- 游标翻页稳定；
- 索引生效，10k 行合成数据下查询 <200ms（本地基线）；
- `pnpm verify` 通过。

## 11. PO-ARCH-01 采用的口径

1. **月份时区**：客户端本地月 → `from/to` ISO；服务端只校验范围。
2. **受限信件**：v1 排除。
3. **方向**：只做「收到 / 寄出」，不做「全部」。
4. **寄出排序**：按 `sentAt`。
5. **索引**：两条索引已批准并写入迁移；普通 `CREATE INDEX`，大表再评估 `CONCURRENTLY`。
6. **入口位置**：留给页面任务决定，不新增主导航。

页面实现前仍需确认入口与视觉；API 口径以 `specs/16-post-office-archive.md` §16.0 为准。

## 12. PO-ARCH-01 实现记录

| 项 | 结果 |
|---|---|
| 接口 | `GET /api/v1/postcards/archive`（只读、会话保护） |
| DTO | `ArchiveQueryDto`、`ArchiveItemDto`、`ArchivePageDto` |
| 查询 | `PostcardRepository.listArchivePage`，keyset + 关系一次取回 |
| 游标 | `domain/archive.ts`，base64url `direction\|at\|id`，非法/跨方向 422 |
| 索引迁移 | `20261109130000_add_postcard_archive_indexes` |
| OpenAPI / Client | 已重新生成 `packages/api-client/src/generated.ts`；新增 `postcardArchive` |
| 测试 | API 单测 203、集成 236、契约 PASS；性能用例含索引存在与 EXPLAIN 命中 |

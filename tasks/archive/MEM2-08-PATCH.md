# MEM2-08-PATCH · 珍藏读取的书房配对二次校验

状态：**DONE**（2026-11-16）。`VERIFY_TASK=MEM2-08-PATCH E2E_TASK=MEM2-08-PATCH pnpm verify` **11/11 PASS、每步 exit 0**（`artifacts/verification/MEM2-08-PATCH/verify/2026-11-16T10-54-10-309Z/`）。

来源：`tasks/memories-2/patch-01-treasured-pairing.md`。需求事实源：`specs/20-memories-2.md`（MEM2-AC-09）、`specs/11-memories.md` MEMORY-05、`docs/adr/0009-postcard-reference.md`。用户 2026-11-16 以 `D9=A`（先独立加固再推进 MEM2-10）与 `D10=B`（不批准基线 commit）批准。

本票只加固 MEM2-08 的**读取侧**；MEM2-08 与 MEM2-09 原归档保持 DONE，未重写任何历史测试证据。

## 1. 加固内容

`PostcardReader.resolveTreasured(viewerId, counterpartId, postcardIds, now)` 现在同时要求两个条件，缺一即安全占位：

1. `isPostcardBetween(postcard, viewerId, counterpartId)` —— 这封信确实发生在此刻这间书房的两位成员之间；
2. `canReadPostcardBody(viewerId, postcard, now)` —— 当前读者此刻仍能读正文（送达、到点、非 `RESTRICTED`、是收发者）。

`counterpartId` 只能来自服务端已通过的书房 ACL，沿 `NotebookEntryService.list → NotebookPostcardReferenceService.listResolved → toDtoList → resolveTreasured` 透传；客户端没有任何字段可以提交或影响它。没有新增第二套配对规则：读取侧复用写入侧同一个 `isPostcardBetween` 纯函数。

**这不是新增授权模型**：写入侧 `canTreasurePostcard` 保持不变，读取侧只是不再把「写入时校验过」当作永久事实。

## 2. 验收与证据

| AC | 要求 | 证据 |
|---|---|---|
| 1 | 非本册双方的引用行读取只返回安全占位；引用行不被删除 | 集成 `PATCH-08`：数据库夹具写入「A 与第三人 C」的引用后，A（该信寄件人，邮局侧确实可读）`GET .../entries` 返回 `available=false`，`postcardId / body / sentAt / deliveredAt` 全 `null`，`pageOrder` 仍保留该引用 ID，响应体不含夹具正文，`postcard_references` 计数仍为 1 |
| 2 | 正常双方明信片仍可读；`RESTRICTED` 仍占位；去重、顺序、候选不变 | 同文件 7 条既有用例全绿（AC-1 单方珍藏、AC-2 404 分支、AC-3 受限占位、AC-4 重复与并发、AC-5 不改邮局状态、AC-3 候选、AC-1 阅读顺序） |
| 3 | 客户端无法提交 `counterpartId` | 无 DTO / 端点 / 契约变更；`counterpartId` 只来自 `NotebookVolumeAccess.require` 的返回值 |
| 4 | RED 先失败、后通过，失败记录保留，注明是数据库完整性防御 | 见 §3；RED 断言失败为 `expected { available: false … } to match object`，实际收到正文与 ID，属目标行为缺失，非语法 / 导入错误 |
| 5 | 单元 + 集成 + 旧回归 + `pnpm verify` 全绿，证据独立归档 | 见 §4 |

## 3. RED 记录（先失败）

`artifacts/verification/MEM2-08-PATCH/red/01-pairing-red.log`

```text
FAIL  notebook-postcard-treasuring.spec.ts > PATCH-08 非本册双方的引用行只返回安全占位（数据库完整性防御）
AssertionError: expected { …(11) } to match object { available: false, …(4) }
+   "available": true,
+   "body": "这封信只发生在我和第三人之间。",
+   "deliveredAt": "2026-11-16T10:51:44.125Z",
+   "postcardId": "0d2b1b71-…",
+   "sentAt": "2026-11-15T10:51:44.125Z",
Tests  1 failed | 7 passed (8)
```

**场景性质**：该引用行由数据库夹具写入，公开 API 无法产生（写入侧 `canTreasurePostcard` 会拒绝第三人配对）。本用例是**数据库完整性防御**，不宣称存在可由用户直接利用的越权路径；它证明读取侧不依赖写入侧的唯一一道校验。

## 4. 实际命令与结果

```text
node scripts/prepare-test-db.mjs && vitest run … notebook-postcard-treasuring.spec.ts   RED   1 failed | 7 passed
vitest run … notebook-postcard-treasuring.spec.ts                                     GREEN 8 passed
vitest run … notebook-entries / -spaces / -volumes / -volume-freeze / -postcard-treasuring / postcards
                                                                                      6 文件 / 45 用例 PASS
VERIFY_TASK=MEM2-08-PATCH E2E_TASK=MEM2-08-PATCH pnpm verify
  lint / typecheck / build / check:web-bundle / check:web-css   PASS
  test:unit        API 64 文件 / 433 用例、Web 37 / 241          PASS
  test:integration 53 文件 / 427 用例（+1 本票）                 PASS
  test:contract    87 条路径                                     PASS
  test:architecture                                              PASS
  test:e2e         76 passed                                     PASS
  test:smoke       32 项                                         PASS
  → 11/11 PASS，exit 0
  体积：entry 129.9/160 KB、JS 708.6/720 KB、CSS 78.6/80 KB（后端改动，体积未变，预算未放宽）
  证据：artifacts/verification/MEM2-08-PATCH/verify/2026-11-16T10-54-10-309Z/
```

## 5. 变更文件

**新增**

- `tasks/memories-2/patch-01-treasured-pairing.md`
- `tasks/archive/MEM2-08-PATCH.md`

**修改**

- `apps/api/src/modules/postcard/postcard-reader.service.ts`：`resolveTreasured` 增加 `counterpartId` 参数并组合 `isPostcardBetween`；新增 `isPostcardBetween` 导入与注释。
- `apps/api/src/modules/notebook/notebook-postcard-reference.service.ts`：`listResolved` / `toDtoList` 透传 `counterpartId`。
- `apps/api/src/modules/notebook/notebook-entry.service.ts`：`list` 从 `NotebookVolumeAccess.require` 取得 `counterpartId` 并传入。
- `apps/api/test/integration/notebook-postcard-treasuring.spec.ts`：新增 1 条数据库完整性用例（+56 行）。
- `docs/adr/0009-postcard-reference.md`：§7 补充读取侧现已二次校验配对。
- `docs/architecture.md`：`notebook` 模块职责补一句「读取侧复查本册双方」。
- `specs/20-memories-2.md`、`specs/11-memories.md`、`specs/00-index.md`：同步一句范围说明。
- `docs/agents/issue-tracker.md`、`tasks/current.md`：任务状态同步。

**未改**：数据库 schema / 迁移、`openapi.json`、`generated.ts`、任何 DTO、任何前端文件、任何依赖；未新增端点、未改投递与媒体授权。

## 6. 未做 / 范围边界

- 不做 MEM2-10（退出 / 作者撤回 / 历史只读）；不新增 `ENDED` 写入点。
- 不改 `NotebookEntryDto` / `pageOrder` 契约，不把必填字段改为可空。
- 不改写入侧 `canTreasurePostcard`，不新增客户端可提交的授权事实。
- 未新增修订历史、未改 `SEALED` / `LOCKED` 语义、未触碰 O-10。

## 7. 风险与遗留

1. 读取侧收窄只对「同册引用」生效；若未来出现「换人 / 重新配对」写面，仍必须复用同一 `isPostcardBetween` 判定。
2. 该加固不覆盖其他潜在的单层校验（如日记配对另有 `isPair`），属独立评审范围。
3. 组织性风险：工作区仍有大量未提交改动（用户 D10=B 明确不批准基线 commit），本票证据依靠独立证据目录与本次文件清单追溯。

## 8. 回滚计划

还原三处读取侧改动（`resolveTreasured` 去掉 `counterpartId` 与 `isPostcardBetween`，两个调用方还原签名），删除新增用例；无数据迁移、无契约变更、无需回滚数据库。

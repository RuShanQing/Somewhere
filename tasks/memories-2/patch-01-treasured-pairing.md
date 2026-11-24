# PATCH-01: 珍藏读取的书房配对二次校验（MEM2-08 加固）

**What to build:** 读取已珍藏引用时，除了「当前读者能否读这封信的正文」，还必须要求这封信确实发生在此刻这间书房的两位成员之间；不满足时与源信失权表现完全一致——只返回安全占位。写入侧规则不变。

**Blocked by:** None (can start immediately)；MEM2-08 已 DONE，本票只加固其读取侧，不改归档历史证据。

**Status:** done

- [x] `PostcardReader.resolveTreasured` 接受 `counterpartId`，并同时要求 `isPostcardBetween(viewerId, counterpartId, postcard)` 与 `canReadPostcardBody(viewerId, postcard, now)` 成立
- [x] `counterpartId` 只能来自服务端已通过的 `NotebookVolumeAccess` 结果，沿 `NotebookEntryService.list → NotebookPostcardReferenceService.listResolved` 透传；客户端不能提交
- [x] 新增 RED：用数据库夹具构造「书房成员 A 与第三人 C 之间」的引用行，加固前 A 能读到正文，加固后 `available=false` 且 `postcardId / body / sentAt / deliveredAt` 全为 `null`，引用行不被删除
- [x] 保留既有回归：正常双方明信片仍可读、源信 `RESTRICTED` 仍是安全占位、同册同信去重、阅读顺序合并、候选列表不变
- [x] 测试注释明确：该 RED 是数据库完整性防御，公开 API 无法直接产生这类引用行
- [x] 零迁移、零新增 API 路径、零新增客户端授权事实、零新增 npm 依赖
- [x] `pnpm verify` 11/11 通过，RED / GREEN 与最终证据独立归档于 `artifacts/verification/MEM2-08-PATCH/`

完成记录：`tasks/archive/MEM2-08-PATCH.md`（2026-11-16，11/11 PASS、exit 0）。

**范围边界**：不实现 MEM2-10（退出 / 撤回 / 历史只读），不改 `NotebookEntryDto` / `pageOrder` 契约，不改邮寄投递与媒体授权规则。

# 06: 邮局写寄抗探测、在途封锁抑止与档案受限占位

**What to build:** 按 `U-04`、`U-05`、`U-06` 与 `U-14` 完成邮局写寄与投递隐私防探测闭环：① 将 `PostcardService` 写寄校验中暴露单向封锁与对方不接信的差异化报错统一收敛为中性不可达错误码，并在收件人列表中对封锁对象做等价过滤；② 新增 `PostcardStatus.DELIVERED_SUPPRESSED` 抑止完结态，投递 Worker 在锁内复检双向封锁，命中封锁的到期信件静默转为 `DELIVERED_SUPPRESSED`（不通知、不入 `DiaryPage`、不推进一次性共途完成、解除封锁不补发，寄件人呈现中性已寄出完结态）；③ 按月通信档案纳入原已送达但后续被 `RESTRICTED` 的记录（严格排除 `IN_TRANSIT` 与 `DELIVERED_SUPPRESSED`），于档案卡片与详情页统一渲染合规占位提示。

**Blocked by:** 03: 前台用户脱敏治理与能力限制单管控

**Status:** done（2026-12-24 经 `GOV-P2-01` 复验 `postcard-anti-probing-suppression.spec.ts` 与全量 `pnpm verify` 闭环）

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-04`、`U-05`、`U-06`、`U-14`）
- [x] 数据模型与迁移：为 `PostcardStatus` 枚举新增 `DELIVERED_SUPPRESSED`；确认游标索引兼容；`pnpm verify:migrations` 重放通过
- [x] 写寄抗探测收敛（`U-04`）：合并 `PostcardService`（原第 211 / 270 / 359 / 378 / 410 行）的 `contactBlocked` 与 `recipient:notReceiving` 为完全一致的 HTTP 状态码、中性错误码（`RECIPIENT_UNAVAILABLE`）与提示文案，`getRecipients` 对已封锁对象等价过滤；保持 `Idempotency-Key` 并发唯一性与 `DRAFT_ESCROWED` 409 锁定
- [x] 在途到期封锁抑止（`U-05`、`U-14`）：改造 `PostcardRepository.deliverDue` 与 `PostcardDeliveryService` 在行锁内复检 `user_blocks`，命中封锁的到期信件写为 `DELIVERED_SUPPRESSED`（不生成 `POSTCARD_DELIVERED` 通知、`findBilateralDeliveredPassages` 排除，解封不补发）；同步更新 `apps/api/src/modules/memory/domain/diary.ts` `DiaryPostcardStatus` 排除 `DELIVERED_SUPPRESSED` 参与日记配对；验证寄件人视角（`listArchive` / 共途详情）呈中性完结态不泄露抑止原因
- [x] 按月档案受限占位（`U-06`）：改造 `PostcardRepository.listArchivePage` 纳入 `status IN ('DELIVERED', 'RESTRICTED')` 且 `deliveredAt !== null`（严格排除 `DELIVERED_SUPPRESSED`、`IN_TRANSIT` 与草稿），在 `ArchiveItemDto` 与 `getPostcard` 对 `RESTRICTED` 返回合规受限占位标记/响应；更新 `ArchiveCard.vue`、`ArchiveView.vue` 与 `PostcardDetailView.vue` 统一展示「该记录因安全规范限制不可查看」占位，维持游标方向绑定校验（错传方向 422）
- [x] OpenAPI 与客户端类型同步；`GOV-P2-01` 复验集成测试与 17 步 `pnpm verify` 全部 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内

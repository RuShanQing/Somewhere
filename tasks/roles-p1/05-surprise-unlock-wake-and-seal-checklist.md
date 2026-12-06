# 05: 隐藏附页到期中性唤醒与合册确认核对清单

**What to build:** 按 `U-17` 补齐共同手帐「到期附页唤醒」与「合册核对清单」体验：① Worker 定期扫描已到达 `unlockAt`、未撤销且所在书房未结束/未封锁、原书页已发布未撤回的隐藏附页，向接收成员发送不含秘密载荷或文件名的中性唤醒通知（若此时书册已有单方合册确认，同步失效该旧单方确认并向双方发送 `VOLUME_SEAL_INVALIDATED`）；② 年度书册详情 `seal` 扩展 `manifestSummary`，仅统计已发布书页、有效非受限珍藏引用及**已到期可封存附页**数量与季度分布，绝不计入或提前泄露未发布草稿与未到期隐藏附页。

**Blocked by:** `tasks/roles-p0/09-shared-space-candidates-sealing-and-closure.md`；`tasks/passages-3/04a-async-notifications-and-delayed-restriction.md`

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`U-17`、`U-19`、`U-16`）
- [ ] 数据模型与迁移：按需为 `NotificationKind` 追加 `NOTEBOOK_SURPRISE_UNLOCKED`、为 `NotificationTargetType` 追加 `NOTEBOOK_ENTRY`（`VOLUME_SEAL_INVALIDATED` 与 `ANNUAL_VOLUME` 复用 `PASS3-04A`），并在 `NotebookSurprise` 新增可空防重标记 `notified_at TIMESTAMPTZ(3)`；`pnpm verify:migrations` 重放通过
- [ ] Worker 到期唤醒与确认失效联动：在 `apps/api/src/worker/main.ts` 增加 `syncUnlockedSurprises`（调用 `NotebookSurpriseReader` 检查 `unlockAt <= now`、`revokedAt IS NULL`、对应书页 `PUBLISHED` 且未撤回、书房未结束且无封锁），仅向接收方写不含 `payloadJson` 正文/附件名/暗示文字的中性通知；若书册存在未决单方合册确认，同步清除该确认并触发双方 `VOLUME_SEAL_INVALIDATED` 提醒
- [ ] 合册确认核对清单：`AnnualVolumeDetailDto.seal` 新增只读 `manifestSummary`（仅计入已发布书页数、非 `RESTRICTED` 珍藏引用数与已到期附页数及季度分布，严禁计入/泄露对方 `DRAFT` 或未到期附页存在性）；更新 `NotebookBindingDeck.vue` 渲染清单与提示、更新 `NotificationsView.vue` 支持跳转 `/memories/notebooks/:spaceId?entry=:entryId`；`VERIFY_TASK=ROLES-P1-05 E2E_TASK=ROLES-P1-05 pnpm verify` 11/11 PASS 且构建体积在预算内

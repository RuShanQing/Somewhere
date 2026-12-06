# 06: 私人手记与年度书册脱敏静态归档导出

**What to build:** 按 `U-18` 提供纪念册数据的受控静态导出能力：用户本人可导出个人私人手记归档（`GET /api/v1/memories/personal/export`）；双人书房成员可对已达合法只读/封存终态的年度书册（`SEALED`、`FROZEN_UNSEALED` 或包括单向封锁在内的 `CLOSED_UNSEALED`）发起脱敏静态归档导出（`GET /api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/export`）。每次导出均实时回表复检 `Postcard.status` 与撤回/附页状态（严禁导出缓存），彻底剥离对方未发布草稿、已撤回原文、未到期/已撤销附页载荷、`RESTRICTED` 珍藏明信片正文及私有媒体路径。

**Blocked by:** `tasks/roles-p0/09-shared-space-candidates-sealing-and-closure.md`

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`U-18`、`U-15`、`U-16`、`A-03`）
- [ ] 私人手记与书册终态导出：`MemoriesController`（`UserAuthGuard`，仅限 `ownerId === user.id`）新增 `GET /api/v1/memories/personal/export`；`NotebookVolumesController`（`UserAuthGuard` + `SharedSpaceAccess`，非成员与管理员统一 `404`）新增 `GET /api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/export`，仅允许 `SEALED`、`FROZEN_UNSEALED` 与 `CLOSED_UNSEALED`（含因单向封锁降级）终态导出（`OPEN`/`GRACE` 未终态拒绝）
- [ ] 强制实时回表复检与脱敏（无导出缓存）：导出构造器每次实时回表复检所有珍藏明信片最新 `Postcard.status`，彻底剥离对方 `DRAFT`、对方已撤回书页原文（输出统一占位文本）、未到 `unlockAt` 或已撤销 `NotebookSurprise` 载荷、已被置为 `RESTRICTED` 的珍藏正文（输出合规占位提示）及媒体私密二进制路径
- [ ] 前端导出入口：在 `PersonalNotesView.vue` 与 `NotebookPrintSheet.vue` 新增「导出脱敏归档」按钮；验证封锁降级只读书册、`RESTRICTED` 珍藏与未到期附页脱敏导出行为及 `404` 越权阻断；`VERIFY_TASK=ROLES-P1-06 E2E_TASK=ROLES-P1-06 pnpm verify` 11/11 PASS 且构建体积在预算内

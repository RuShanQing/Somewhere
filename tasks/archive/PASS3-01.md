# PASS3-01 · 共途类型（ONE_OFF / ONGOING）、手动完成、提前结束与个人收纳

- 状态：**DONE**（2026-12-01）
- 规范依据：`specs/09-shared-passage.md`（PASSAGE-14.1 / 14.2）、`specs/19-passages-2.md`（PASSAGE2-15）、`docs/adr/0013-passage-escrow-and-lifecycle-split.md`
- 票据来源：`tasks/passages-3/01-types-completion-and-archive-split.md`
- 验收证据目录：
  - `artifacts/verification/PASS3-01/verify/2026-12-01T08-08-48-202Z`
  - `artifacts/verification/MEM2-12/migration/2026-12-01T08-08-10-857Z`

## 1. 范围与主要变更

- **数据库与迁移（`apps/api/prisma/schema.prisma`、`apps/api/prisma/migrations/20261201010000_pass3_01_types_completion_archive/migration.sql`）**：
  - `PassageKind` 收敛为 `ONE_OFF | ONGOING`（移除 `SEASONAL`，历史行无损映射为 `ONGOING`）。
  - `PassageProgressStatus` 演进为 `ACTIVE | COMPLETED | ENDED`（历史 `ARCHIVED + completed_at IS NOT NULL` 还原为 `COMPLETED` 并为双方写入 `passage_participants.archived_at`；历史 `ARCHIVED + completed_at IS NULL` 迁移为 `ENDED` 且写入 `ended_at`）。
  - `passages` 新增 `bilateral_delivered_at`（历史 `completed_at` 回填）与 `ended_at`、移除旧 `archived_at` 列并重建 `passages_completed_at_check` 与 `passages_ended_at_check`；`passage_participants` 新增可空 `archived_at`；`passage_invitations` 新增 `kind`（默认 `ONE_OFF`）；`PassageEventType` 追加 `ENDED`（保留历史 `ARCHIVED`）；未触碰两条手写 partial unique index。
- **后端领域、接口与对账（`apps/api/src/**`、`packages/api-client/src/**`、`apps/api/openapi.json`）**：
  - `PostcardRepository.deliverDue()` 返回新送达涉及的 `passageIds`，`findBilateralDeliveredPassages()` 无上限并入本批新送达 `passageIds` 防止大量既有 `ONGOING` 造成 `LIMIT 50` 饥饿；`PassageCompletionService` 对 `ONE_OFF` 与 `ONGOING` 均幂等写入 `bilateral_delivered_at`，仅 `ONE_OFF` 自动完成，`ONGOING` 保持 `ACTIVE`。
  - 新增 `POST /api/v1/passages/:id/complete`（仅 `ONGOING + ACTIVE + bilateral_delivered_at IS NOT NULL`，否则 409 `PASSAGE_NOT_COMPLETABLE` / `PASSAGE_STATE_CONFLICT`）、`POST /api/v1/passages/:id/end`（仅 `ACTIVE`，置 `ENDED` + `ended_at`，不写 `completed_at`、不生成票根、不解锁信友、不取消已在途明信片、写双方可见 `ENDED` 时间轴事件）。
  - `POST /api/v1/passages/:id/archive` 与 `DELETE /api/v1/passages/:id/archive` 改为参与者级个人收纳，仅更新本人 `passage_participants.archived_at`（`me.archivedAt`），不改 `progressStatus` / `updatedAt` / `passage_events` 或对方视图。
  - 全部邀请入口（故事 / 相遇 / 续程 / 信友续程）支持可选 `kind`（默认 `ONE_OFF`，拒绝 `SEASONAL`），`InvitationDto` 暴露 `kind`，接受事务按 `invitation.kind` 创建共途；同步更新 OpenAPI（94 条路径）、`@somewhere/api-client`、契约与冒烟测试。
- **前端与 E2E（`apps/web/src/**`、`apps/web/tests/**`、`tests/e2e/**`）**：
  - 新增共享 `PassageKindField.vue`，接入故事 / 相遇 / 续程 / 信友邀请页并在 `InvitationDrawer` 展示类型。
  - `PassageDetailView` 仅在 `ONGOING + ACTIVE + bilateralDeliveredAt != null` 时展示「完成这一程」、保留「停泊 / 恢复」、新增带二次确认的「提前结束这段共途」、展示 `ENDED` 徽标与时间轴事件、支持个人「收纳 / 取消收纳」。
  - `PassagesView` 与 `passage-groups.ts` 将本人已收纳（`me.archivedAt !== null`）分离为可展开「已收纳」区，列表筛选更新为 `ALL | ACTIVE | COMPLETED | ENDED`；新增 `tests/e2e/pass3-01-lifecycle.spec.ts` 覆盖 1440px / 390px 与键盘可达。

## 2. 逐项验收证据

- **AC-01（无损迁移）PASS**：`pnpm verify:migrations` exit 0（42/42 迁移在隔离 scratch 库全量重放、0 schema diff、两条手写 partial unique index 谓词完好、pg_dump/pg_restore 0 差异）；存量 `SEASONAL` / `ARCHIVED + completed_at` / `ARCHIVED + null` 数据映射另在隔离 scratch 库验证通过。
- **AC-02（投递对账防饥饿）PASS**：`apps/api/test/integration/passages.spec.ts` 验证 55 条既有 `ONGOING` 双向送达占位记录存在时，新送达 `ONE_OFF` 与 `ONGOING` 仍立即对账并幂等写入 `bilateral_delivered_at`。
- **AC-03（手动完成与提前结束）PASS**：单测 `passage-state.spec.ts` / `passage-completion.spec.ts` / `journey-timeline.spec.ts` 与集成 `passages.spec.ts` / `journey.spec.ts` / `penpals.spec.ts` 及 E2E `pass3-01-lifecycle.spec.ts` 覆盖 409 拒绝分支、手动完成生成票根、提前结束不写 `completed_at` / 不发票根 / 不解锁信友 / 保留在途信 / 双方时间轴可见 `ENDED`。
- **AC-04（个人收纳隔离）PASS**：`passages.spec.ts` 与 `pass3-01-lifecycle.spec.ts` 验证 A 收纳/取消收纳仅影响本人 `me.archivedAt` 与首页「已收纳」区，B 视图及经历进度零变化。
- **AC-05（前端交互与响应式）PASS**：Web 单测 `passage-kind-field.spec.ts` / `passage-components.spec.ts` 等 44 文件 323 用例与 E2E `pass3-01-lifecycle.spec.ts` 覆盖全邀请入口类型选择、二次确认弹窗、键盘触发与 1440px / 390px 零横向溢出。
- **AC-06（契约与全量门禁）PASS**：
  - `pnpm check:test-focus` → PASS（exit 0；229 测试文件，0 禁用标记）
  - `VERIFY_TASK=PASS3-01 E2E_TASK=PASS3-01 pnpm verify` → **11/11 PASS（exit 0）**：lint 0 warnings、typecheck、build、check:web-bundle、check:web-css、unit（API 69/471、Web 44/323）、integration（57/476）、contract（94 路径）、architecture（6/6）、E2E（81/81）、smoke（32/32）
  - `pnpm report:web-bundle` → PASS：entry **134.2 / 160 KB**、JS **818.3 / 820 KB**（余 1.7 KB）、CSS **116.5 / 120 KB**（余 3.5 KB），未调整预算。

## 3. 遗留与风险提示

- Web JS 体积余量仅剩 `1.7 KB`（CSS 余量 `3.5 KB`），后续 PASS3-02～04 前端改动需先实测并视情况做分片瘦身或申请预算调整。
- 未执行项：`pnpm test:visual` 未运行（视觉基线不进 `pnpm verify`）。

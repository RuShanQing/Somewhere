# PASS3-02 · 可选首封明信片托管与双城日记配对闭环

- 状态：**DONE**（2026-12-01）
- 规范依据：`specs/09-shared-passage.md`（PASSAGE-14.3）、`specs/05-postcards-delivery.md`（POSTCARD-10）、`specs/11-memories.md`（MEMORY-02）、`docs/adr/0013-passage-escrow-and-lifecycle-split.md`
- 票据来源：`tasks/passages-3/02-escrow-first-letter-and-diary-pairing.md`
- 验收证据目录：
  - `artifacts/verification/PASS3-02/verify/2026-12-01T13-42-39-262Z`
  - `artifacts/verification/MEM2-12/migration/2026-12-01T13-39-09-943Z`

## 1. 范围与主要变更

- **数据库与迁移（`apps/api/prisma/schema.prisma`、`apps/api/prisma/migrations/20261201030000_pass3_02_escrow_and_diary_pairing/migration.sql`）**：
  - `postcard_drafts` 新增可空唯一外键 `escrowed_invitation_id`（`ON DELETE SET NULL` 引用 `passage_invitations(id)`），将托管首信草稿与 `PENDING` 共途邀请一对一绑定。
  - `diary_pages` 增补单列唯一约束 `UNIQUE(postcard_left_id)` 与 `UNIQUE(postcard_right_id)`，同时保留既有 `UNIQUE(postcard_left_id, postcard_right_id)`（回合链 `P1←P2` 与 `P2←P3` 仍可共享 `P2` 分别充当右页与左页）；完整保留两条手写 partial unique index。
- **无环叶子模块 `PostcardEscrowModule`（`apps/api/src/modules/postcard/escrow/`、`tests/architecture/check-boundaries.mjs`）**：
  - `PostcardEscrowRepository` 独占 `PrismaService`，`PostcardEscrowService` 仅依赖 `PostcardEscrowRepository`、`DeliveryPolicy` 与 `ProfileReader`（不反向导入 `PassageModule` / `PostcardModule` / `PenpalModule`），并将 `/\/postcard-escrow\.service$/` 登记进架构白名单。
  - 故事（`POST /invitations`）、相遇（`POST /encounters/invitations`）与续程（`POST /passages/:id/continue`）支持可选 `firstLetterBody`（1–2000 Unicode 码点、仅空白返回 422 `VALIDATION_ERROR`），在创建邀请同一事务内落库锁定草稿。
  - `PostcardDraftResponseDto` 与 `DraftSummaryDto` 暴露 `isEscrowed: boolean`；`InvitationDto` 仅暴露 `hasEscrowedLetter: boolean`，任何邀请读写接口均不向接收方或发起方回传托管正文或草稿 ID。
  - 托管期间 `PATCH / DELETE / POST .../send` 返回 `409 DRAFT_ESCROWED`；撤回、拒绝或过期（含 Worker 定期扫描与读写前懒释放）时释放 `escrowed_invitation_id` 与 `recipient_id`（`EXPIRED` 同步清空 `pending_pair_key`），退回可编辑草稿箱；接受瞬间于同事务读取双方最新城市通过 `DeliveryPolicy` 从接受时刻起算送达时间并写入 `IN_TRANSIT`（豁免发起人 24h 寄信配额），若任一方缺少城市则平滑降级解绑并保留 `passageId` 与 `recipientId` 归还草稿箱。
- **双城日记错身配对与默认回信（`apps/api/src/modules/memory/`、`apps/api/src/modules/postcard/`、`apps/web/src/features/post-office/views/ComposeView.vue`）**：
  - `MemoryService.generateDueDiaries()` 保留显式 `reply_to_postcard_id` 优先配对，随后通过 `pairCrossingPostcards` 对同共途其余 `DELIVERED` 且 `reply_to_postcard_id IS NULL`（尚未占用 `diary_pages` 左右列）的双向信件按 `(sent_at ASC, id ASC)` 配对 `(A->B, B->A)`（单方连寄多封不自配对）。
  - `PostcardReader.isPair`（`isValidDiaryPostcardPair`）与 `MemoryService.isReadablePair`（`diaryPairBlockReason`）对称放通合法错身页并拦截 `IN_TRANSIT` / `RESTRICTED`。
  - 同步导出 `apps/api/openapi.json`（94 条路径）、生成 `packages/api-client/src/generated.ts`，并在 `tests/contract/check-contract.ts` 增加契约与隐私断言。
- **前端托管表单、锁定草稿与 E2E（`apps/web/src/**`、`apps/web/tests/**`、`tests/e2e/pass3-02-escrow.spec.ts`）**：
  - 新增共享 `FirstLetterEscrowField.vue` 接入故事、续程、相遇三个邀请表单；`InvitationDrawer.vue` 仅显示中性提示「对方已附首封明信片，接受后寄出」/「已附托管首封信」。
  - `PostOfficeView.vue`、`EnvelopeCard.vue` 与 `ComposeView.vue` 清晰标识并只读锁定 `isEscrowed` 草稿，映射 `DRAFT_ESCROWED` 中文提示；`ComposeView.vue` 携带 `passageId` 进入时自动绑定对方最新待回复已送达来信（`ONGOING` 可切换「另起一封新信」/「改回回复」）。

## 2. 逐项验收证据

- **AC-01（`PostcardEscrowModule` 无环叶子结构）PASS**：`tests/architecture/check-boundaries.mjs` 检查 140 个 Web 文件、327 个 API 文件、18 个共享 UI 文件与 2 个 `api-client` 文件，6/6 规则 PASS（`PrismaService` 仅出现于 `*.repository.ts`）。
- **AC-02（无损迁移与索引保留）PASS**：`pnpm verify:migrations` exit 0（44/44 迁移在隔离 scratch 库全量重放，0 schema diff，两条手写 partial unique index 完整保留，pg_dump/pg_restore 0 差异）；`memories-diaries.spec.ts` 验证 `UNIQUE(postcard_left_id)` / `UNIQUE(postcard_right_id)` 防重且保留 `P1←P2` 与 `P2←P3` 回合链。
- **AC-03（托管首信全生命周期与隐私隔离）PASS**：单测 `postcard-escrow.spec.ts`（4）、集成 `escrow-invitations.spec.ts`（6，含 Worker `WORKER_RUN_ONCE=1` 过期释放）、`invitations.spec.ts`（16）、`passage-continuations.spec.ts`（10）、`encounters.spec.ts`、`postcards.spec.ts`（10）及 E2E `pass3-02-escrow.spec.ts` 覆盖创建、409 `DRAFT_ESCROWED`、零正文泄露、撤回/拒绝/过期退回、接受按新城市/新时刻投递、24h 配额豁免与缺城市降级。
- **AC-04（默认回信绑定与双城日记错身配对）PASS**：单测 `diary-pair.spec.ts`（12）与 `postcard-diary-pair.spec.ts`（2）、Web 单测 `compose-view.spec.ts`、集成 `memories-diaries.spec.ts`（8）与 E2E `pass3-02-escrow.spec.ts` 覆盖显式优先、错身 `(sent_at ASC, id ASC)` 成页、单边多封不自配、回合链保留及 `RESTRICTED` 对称拒绝读取。
- **AC-05（契约、构建预算与全量门禁）PASS**：
  - `pnpm check:test-focus` → PASS（exit 0；237 测试文件，0 禁用标记）
  - `VERIFY_TASK=PASS3-02 E2E_TASK=PASS3-02 pnpm verify` → **11/11 PASS（exit 0）**：lint（3.3s，0 warnings）、typecheck（3.2s）、build（7.4s）、check:web-bundle（0.1s）、check:web-css（0.1s）、test:unit（6.6s；API 72 文件 / 496 用例、Web 46 文件 / 343 用例）、test:integration（81.5s；58 文件 / 488 用例）、test:contract（0.7s；94 条路径）、test:architecture（0.1s；6/6 规则）、test:e2e（151.4s；84/84 通过）、test:smoke（3.7s；32/32 通过）
  - `pnpm report:web-bundle` → PASS：entry **134.8 / 160 KB**（余 `25.2 KB`）、JS **830 / 830 KB**（余 `0 KB`，69 chunks）、CSS **116.7 / 120 KB**（余 `3.3 KB`，37 chunks）。

## 3. 遗留与风险提示

- Web 总 JS 体积当前精确贴线 **830 / 830 KB**（余量 `0 KB`，CSS 余量 `3.3 KB`）；后续 `PASS3-03` / `PASS3-04` / `OL-02` 前端改动前需先实测并做代码拆分或重新评估预算。
- 未执行项：`pnpm test:visual` 未运行（视觉基线不进 `pnpm verify`）。

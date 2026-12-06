# ADR 0013 · 共途 3.0：首信托管叶子模块、双向送达投影与生命周期拆分

- 状态：已批准待实施（2026-11-30，`tasks/passages-3/` PASS3-01～04）
- 关联：`specs/09-shared-passage.md`（PASSAGE-14）、`specs/10-penpals.md`（PENPAL-08）、`specs/05-postcards-delivery.md`（POSTCARD-10）、`specs/11-memories.md`（MEMORY-02）、`specs/13-notifications.md`（第 10 节）、`specs/19-passages-2.md`（PASSAGE2-15）、ADR 0003 / 0004

## 1. 背景

共途 1.0/2.0 已落地基础邀请、状态机与只读旅程视图，但全链路核对暴露出五处流程与结构摩擦：

1. 陌生人邀请仅带主题、不带首信，接受后常停在空白冷启动；
2. 数据模型含 `ONE_OFF / ONGOING / SEASONAL`，但接受事务固定写 `ONE_OFF`，多轮持续共途无法创建，且 `ONGOING` 缺乏手动完成闭环；
3. `ONE_OFF` 自动完成只看「双方各自至少 1 封 `DELIVERED`」，而双城日记硬要求 `reply_to_postcard_id`，导致错身互寄的已完成共途日记永久停留 `PENDING`；
4. 单方经历级不可逆归档同时承担了「提前终止未完成共途」与「整理本人列表」，A 整理已完成列表会改动 B 的状态；
5. `ACTIVE` 信友发起新共途仍需二次邀请、被未归档 `COMPLETED` 共途误拦，且城市故事/续程拒绝无冷却期。

这些改动涉及 `PassageModule`、`PostcardModule`、`PenpalModule`、`MemoryModule`、`JourneyModule` 与 `NotificationModule` 协作，必须在保持既有无环依赖边界（`tests/architecture/check-boundaries.mjs`）的前提下落地。

## 2. 决策

### 2.1 新增独立叶子模块 `PostcardEscrowModule`（打破 `Passage ⇄ Postcard` 环）

- `PostcardModule` 已经依赖 `PassageModule`（`PassageReader`、`PassageCompletionService`），因此 `PassageModule` 与 `PenpalModule` 不能反向导入 `PostcardModule`。
- 沿用仓库既有的 `NotificationWriterModule` 与 `MediaReaderModule` 模式，在 `apps/api/src/modules/postcard/escrow/` 下建立纯叶子模块 `PostcardEscrowModule`，只依赖 `PrismaService`、`DeliveryPolicy` 与 `ProfileReader`，不依赖 `PassageModule` 或 `PostcardModule`；落地时将 `/\/postcard-escrow\.service$/` 登记进 `tests/architecture/check-boundaries.mjs` 的 `PUBLIC_MODULE_API`。
- 托管草稿复用 `postcard_drafts`，新增可空唯一列 `escrowed_invitation_id`（外键 `passage_invitations(id) ON DELETE SET NULL`）：
  - 托管期间 `PostcardService` 拒绝修改、删除或手动发送（409 `DRAFT_ESCROWED`）；
  - 撤回 / 拒绝 / 过期（含 Worker 扫描释放）清空外键使草稿自动退回发起人草稿箱；
  - 接受邀请或有效信友直开建程时，以**接受 / 建程时刻 `now`** 计算城市距离 ETA 立即写入 `IN_TRANSIT` 明信片并绑定 `sent_postcard_id`（接受由接收方触发，豁免发起人当日寄信额度，避免泄露活跃度或导致接收方莫名 429；若任一方临时缺失城市则降级解锁并绑定新 `passageId` 退回草稿箱）。

### 2.2 `passages.bilateral_delivered_at` 投影列（支撑 `ONGOING` 完成与信友门槛）

- `ONGOING` 手动完成（`POST /api/v1/passages/:id/complete`）与升级后的信友申请门槛（「曾有 `COMPLETED` 共途，或在任一 `ONGOING` 中已双向送达」）都需要知道某段共途是否已发生双向送达。
- 若由 `PassageModule` 反向查询 `PostcardReader` 会直接引入模块循环依赖。决定在 `passages` 新增可空 `bilateral_delivered_at TIMESTAMPTZ(3)`：
  - `PostcardDeliveryService.deliverDue()` 投递后本就调用 `PassageCompletionService.completeIfEligible()`；将本次新送达记录涉及的 `passageId` 并入对账集合防止大量 `ONGOING` 造成 `LIMIT 50` 饥饿；
  - `PassageCompletionService` 对 `ONE_OFF` 与 `ONGOING` 均幂等写入 `bilateral_delivered_at`（`ONE_OFF` 同时置为 `COMPLETED`，`ONGOING` 保持 `ACTIVE`）；
  - `PassageService.complete()` 与 `PassageReader.hasPenpalEligibilityWith()` 在 `PassageModule` 内单表判定，零跨模块反向依赖。

### 2.3 提前结束（`ENDED`）与参与者级个人收纳分离

- 进度枚举 `PassageProgressStatus` 演进为 `ACTIVE | COMPLETED | ENDED`（新增 `passages.ended_at` 与 `PassageEventType.ENDED`）；`PassageKind` 收敛为 `ONE_OFF | ONGOING`（历史 `SEASONAL` 行迁移为 `ONGOING`）。
- 经历级提前结束迁移至 `POST /api/v1/passages/:id/end`（仅 `ACTIVE` 可触发，前端二次确认，不写 `completed_at`、不发票根、不解锁信友、不取消在途信）。
- 个人收纳下沉至 `passage_participants.archived_at`（`POST / DELETE /api/v1/passages/:id/archive`，可逆），仅影响本人列表视图，绝不改动对方状态。
- 历史数据无损映射：
  - 原 `progress_status = 'ARCHIVED' AND completed_at IS NOT NULL` → 还原为 `COMPLETED`，并为双方参与者写入 `passage_participants.archived_at = passages.archived_at`；
  - 原 `progress_status = 'ARCHIVED' AND completed_at IS NULL` → 迁移为 `ENDED` 且 `ended_at = archived_at`。

### 2.4 有效信友免邀请直开、并发上限与 30 天冷却

- `PenpalModule` 已经单向依赖 `PassageModule`，新增 `POST /api/v1/penpals/:counterpartId/passages` 并移除旧的 `POST /api/v1/penpals/:counterpartId/passage-invitations`。
- `PassageModule` 导出窄创建方法接收 `maxActivePassages` 参数，不反向依赖 `PenpalModule`：非信友邀请路径仅计 `ACTIVE` 上限 **1**；有效信友直开路径上限 **3**；`COMPLETED`（未收纳）与 `ENDED` 不再阻断新共途。
- 全邀请来源（故事 / 相遇 / 续程）在 `PassageInvitationRepository` 统一补齐 30 天定向拒绝冷却（同发起人 → 同接收者存在 30 天内 `DECLINED` 返回 403 `INVITATION_COOLDOWN`）；每日相遇维持单次拒绝长期排除。
- 有效信友卡片与已完成共途页仅提供指向 `/memories` 的轻量跳转链接，不改变书房独立邀请授权（ADR 0004）。

### 2.5 双城日记错身配对与回合链保留

- `MemoryService.generateDueDiaries()` 保持显式 `reply_to_postcard_id` 优先配对；对同程内尚未进入 `diary_pages` 且 `reply_to_postcard_id IS NULL` 的双向 `DELIVERED` 明信片，按 `(sent_at ASC, id ASC)` 兜底配对。
- `diary_pages` 增补 `UNIQUE(postcard_left_id)` 与 `UNIQUE(postcard_right_id)`：既保证并发扫描下同一封信不重复充当多个左页或右页，又保留既有回合链相邻页共享能力（`P1←P2` 与 `P2←P3` 中 `P2` 分别作右页与左页）。`PostcardReader.isPair` 与 `MemoryService.isReadablePair` 同步对齐读取校验。

### 2.6 正向中性通知与 `JourneyExchanges` 保密边界

- 复用叶子模块 `NotificationWriterModule`，仅追加 4 类正向事件枚举（`PASSAGE_INVITATION_RECEIVED`、`PASSAGE_STARTED`、`PASSAGE_COMPLETED`、`PENPAL_REQUEST_RECEIVED`）及目标类型（`INVITATION`、`PASSAGE`、`PENPAL`），严禁为拒绝 / 停泊 / 提前结束 / 撤销发通知。
- `JourneyModule` 在单段详情 `GET /api/v1/passages/:id/journey` 返回只读 `exchanges` 清单与 `ONGOING` 已抵达数，查询 SQL 不选 `body` 列；收件人查看在途信件时强制 `canOpen = false` 且 `postcardId = null`。

## 3. 被否掉的选项

| 选项 | 为什么不用 |
|---|---|
| `PassageModule` 直接导入 `PostcardModule` | 与现有 `PostcardModule → PassageModule` 形成模块级循环依赖，违背 ADR 0003 |
| 用 `forwardRef` 掩盖双向注入 | 破坏模块单向边界，且增加事务与测试夹具复杂度 |
| 在共途详情页内嵌展示明信片正文 | 打破 `JourneyModule` 不接触正文的安全边界，扩大隐私泄漏面 |
| 保留 `POST /passages/:id/archive` 经历级语义不拆分 | 「整理已完成列表」与「单方终止未完成经历」语义混杂，A 整理列表仍会改动 B 的状态 |
| 在 `diary_pages` 禁止任何信件出现于两行 | 会破坏 `ONGOING` 既有的回合链多页结构（`P1←P2`、`P2←P3`） |
| 接受托管首信时按发起人当日寄信额度阻塞接收方 | 接收方无法预知发起人当日发送量，会造成不可解释的 429 并侧漏发起人活跃度 |

## 4. 数据、契约与回滚

- 分 4 票按顺序落地显式 SQL 迁移，无破坏性删数据；每票迁移均经 `pnpm verify:migrations` 在隔离 scratch 库全量重放验证。
- OpenAPI 与 `packages/api-client/src/generated.ts` 按每票 DTO 变更同步导出生成并通过 `pnpm test:contract`。
- 回滚策略：每票垂直切片独立提交（人工确认后）；数据库迁移均为加列、加索引或无损枚举/数据映射，回滚前备份即可恢复。

## 5. 已知边界

- 不展开共途邀请专项压力矩阵，按常规单元 / 集成 / 契约 / 架构 / E2E 闭环验证。
- 前端体积预算当前为 `160 / 820 / 120 KB`（实测 `133.9 / 811.0 / 116.4 KB`），不预先放宽，按每票实测汇报。
- 共途举报、公开旅程与图片票根导出继续保持非目标。

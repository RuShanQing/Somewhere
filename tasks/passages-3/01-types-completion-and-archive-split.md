# 01: 共途类型（ONE_OFF / ONGOING）、手动完成、提前结束与个人收纳

**What to build:** 发起共途邀请（来自城市故事、相遇/主动探索或续程）时可以选择「一次交换（默认）」或「持续共途」，邀请抽屉清楚展示类型，接受后按所选类型建立共途且不再出现无实际机制的「季节性分享」。持续共途不会在首次双向送达后自动锁死发信，但双方各自至少送达一封明信片后，任一方都可以手动「完成这一程」获得完成票根；进行中的共途仍保留单方可逆「停泊 / 恢复」，若要彻底终止未完成经历，则通过带二次确认的「提前结束这段共途」进入不可逆历史态（不发票根、不取消已在途信件）。列表「收纳 / 取消收纳」改为仅作用于本人视图，A 收纳整理自己的列表不会改变 B 的共途状态。

**Blocked by:** None (can start immediately)

**Status:** done

- [x] 规范依据：`specs/09-shared-passage.md`（PASSAGE-14.1 / 14.2）、`specs/19-passages-2.md`（PASSAGE2-15）、`docs/adr/0013-passage-escrow-and-lifecycle-split.md`
- [x] 数据库迁移无损落地：`PassageKind` 清理 `SEASONAL`（存量行映射为 `ONGOING`）；`PassageProgressStatus` 演进为 `ACTIVE | COMPLETED | ENDED`（历史 `ARCHIVED + completed_at IS NOT NULL` 还原为 `COMPLETED` 并为双方写 `passage_participants.archived_at`，历史 `ARCHIVED + completed_at IS NULL` 映射为 `ENDED` 且写 `ended_at`）；`passages` 新增 `bilateral_delivered_at`（存量 `completed_at` 回填）与 `ended_at`；`passage_participants` 新增可空 `archived_at`；`passage_invitations` 新增 `kind`（默认 `ONE_OFF`）；`pnpm verify:migrations` 隔离库重放通过
- [x] 投递对账：`PostcardDeliveryService.deliverDue()` 将本批新送达涉及的 `passageId` 并入对账防饥饿；`ONE_OFF` 与 `ONGOING` 双向送达均幂等写 `bilateral_delivered_at`，仅 `ONE_OFF` 自动完成，`ONGOING` 保持 `ACTIVE`
- [x] 手动完成与提前结束：`POST /api/v1/passages/:id/complete` 仅允许 `ONGOING + ACTIVE + bilateral_delivered_at IS NOT NULL` 触发（`ONE_OFF` 或未双向送达返回 409）；`POST /api/v1/passages/:id/end` 仅允许 `ACTIVE` 触发，置 `ENDED` 且不写 `completed_at`、不生成完成票根、不取消已在途明信片；时间轴展示 `ENDED` 事件
- [x] 个人收纳隔离：`POST /api/v1/passages/:id/archive` 与 `DELETE /api/v1/passages/:id/archive` 仅改写本人 `passage_participants.archived_at`，不影响对方视图与经历进度，首页「已收纳」区可展开还原
- [x] 前端交互与响应式：邀请表单（故事 / 相遇 / 续程）支持选 `ONE_OFF / ONGOING`、详情页对满足条件的 `ONGOING` 显示「完成这一程」、「提前结束」带明确二次确认、1440px 与 390px 键盘可达且无横向溢出
- [x] OpenAPI 与 `packages/api-client/src/generated.ts` 同步更新并通过 `pnpm test:contract`；`VERIFY_TASK=PASS3-01 E2E_TASK=PASS3-01 pnpm verify` 11/11 PASS 且构建体积保持在既有预算内（若触及上限先停下汇报实测数据并请示）

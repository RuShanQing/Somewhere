# 04b: 共途在途绝对隔离、时间轴/邮戳修复与封锁/源故事降级

**What to build:** 按 `U-12` 与 `U-05` 读侧约束彻底封堵共途详情、时间轴与双邮戳上的在途泄密，并落地只读「本程往来」与封锁/失效降级：修复 `timeline.ts` 与 `delivery-progress.ts` 中对方未送达信件（`IN_TRANSIT`）仍生成 `SENT` 时间轴事件与 `IN_TRANSIT` 邮戳状态的问题，并同步排除 `DELIVERED_SUPPRESSED` 抑止态信件；在 `GET /api/v1/passages/:id/journey` 新增只读「本程往来」清单（收件人视角整条隐匿对方在途与抑止信件，不返回暴露寄信存在的占位行）及 `ONGOING` 客观抵达数；补齐单向封锁对被封锁方伪装为「对方已停泊（`PAUSED`）」以及来源故事下架/撤回后共途解耦继续且统一降级提示「原来源故事已不可访问」。

**Blocked by:** 03b: 共途邀请三类异步边界收口（封锁、限制单、源故事失效）

**Status:** done（2026-12-05 全量 pnpm verify 11/11 PASS；未单独跑手动视觉截图基线 `pnpm test:visual`）

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-12`、`U-05`）、`specs/19-passages-2.md`（PASSAGE2-15）
- [x] 在途与抑止绝对隔离：修复 `apps/api/src/modules/journey/domain/timeline.ts` 与 `apps/api/src/modules/journey/domain/delivery-progress.ts`，当 `senderId !== viewerId && status === 'IN_TRANSIT'` 或信件处于 `DELIVERED_SUPPRESSED` 时跳过生成 `SENT` 时间轴节点且双邮戳返回 `NONE`；单测与集成测试验证收件人刷新共途详情/时间轴/邮戳无法获知对方已寄未送达（含托管首信）或被抑止信件（`DELIVERED_SUPPRESSED` 枚举入库前以领域单测覆盖）
- [x] 只读「本程往来」与客观计数：`PostcardReader.listPassageExchanges()` SQL 不选 `body` 列；`GET /api/v1/passages/:id/journey` 返回 `exchanges` 清单与 `deliveryProgress.selfDeliveredCount / counterpartDeliveredCount`（列表批量 `/journeys` 不返回 `exchanges` 防 N+1）；`exchanges` 对收件人**整条过滤**对方 `IN_TRANSIT` 与 `DELIVERED_SUPPRESSED` 记录（不输出 `postcardId = null` 占位行），仅展示已送达/受限及己方寄出记录
- [x] 单向封锁伪装与来源解耦：`PassageService` 在对方单向封锁本方时将 `ACTIVE` 共途的发信资格与对方状态对外伪装为 `PAUSED`（「对方已停泊」），写信拦截提示与对方主动停泊一致；来源故事撤回/下架/关闭邀请后，既有共途通信与完成流程不受影响，摘要返回 `sourceStoryAvailable: false` 并在详情统一显示「原来源故事已不可访问」
- [ ] 前端页面与视觉复核：`JourneyExchanges.vue` 已挂入 `PassageDetailView.vue`、`JourneyStamps.vue` 为 `ONGOING` 展示双方客观已抵达数、停泊伪装与来源降级展示已落地（组件单测通过）；`1440×900` 与 `390×844` 响应式、键盘可达与截图核对待后续浏览器复核
- [x] OpenAPI 与客户端类型已同步、契约校验通过；`VERIFY_TASK=PASS3-04B E2E_TASK=PASS3-04B E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS、`pnpm check:test-focus` 通过（243 文件）且实测构建体积在预算内（entry 136.7 / JS 856.9 / CSS 118.8 KB，预算 160 / 860 / 120 未放宽）；证据：`artifacts/verification/PASS3-04B/verify/2026-12-05T05-10-31-374Z/summary.json`

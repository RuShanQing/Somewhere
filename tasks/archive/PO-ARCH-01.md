
状态：**DONE · PASS**（等待用户确认）

任务名称：**升级在途明信片详情体验**

任务类型：P1 页面增强

变更授权：用户 2026-11-09 指定；PO-UX-06 归档到 `tasks/archive/PO-UX-06.md`。

## 1. 目标

在 PO-UX-06 的阅读页上补齐「在途视角」：双方可见信息不同、时间真实、城市只到城市级、邮路不造假。

## 2. 交付

| 类型 | 文件 | 说明 |
|---|---|---|
| 修改 | `features/post-office/views/PostcardDetailView.vue` | 角色标签、寄件人在途说明、正文可见性提示、城市隐私说明 |
| 新增 | `tests/e2e/postcard-transit.spec.ts` | 双方权限、时间、邮路与隐私的端到端用例 |
| 同步 | `docs/design-post-office.md`（§12.4 在途视角）、`docs/testing.md`（§33）、`specs/04-post-office.md` | 文档同步 |

未改：API/DTO、数据库、投递算法、路由、写信页、全站导航。

## 3. 关键实现

| 要求 | 实现 |
|---|---|
| 复用详情 API | 仍只用 `api.postcardDetail(id)`；无新增请求 |
| 真实时间 | 寄出 `sentAt`、预计 `deliverAt`、抵达 `deliveredAt`，全部服务端字段 |
| 城市隐私 | 只显示城市名，并固定说明「只显示城市级信息，不含住址与实时位置」 |
| 使用 DeliveryRoute | 阅读页继续用 `DeliveryRoute`（full、`showStatus=false`） |
| 区分双方 | 角色标签「你寄出的信 / 寄给你的信」；寄件人在途说明与正文可见性提示 |
| 在途收件人 | 详情接口 404；页面只有统一防枚举文案，无正文入口 |
| 不造假物流 | 线路仅 2 个节点；无百分比、天数、中转站、运输事件 |
| 返回共途 | `passageId` 存在时显示「返回共途」 |
| 服务端状态 | 状态胶囊、邮戳、抵达时间只读 `status` / `deliveredAt` |

## 4. 验收与证据

| 验收项 | 证据 | 结果 |
|---|---|---|
| 双方权限 | 新 E2E：寄件人可读自己的在途正文；收件人 404 且 `.letter-body` 为 0；送达后收件人可读 | PASS |
| 时间展示 | E2E 断言「寄出」「预计抵达」「抵达」；页面直接绑定服务端 ISO | PASS |
| 无虚假物流 | `.route-node` 恰好 2 个；页面无「中转 / 分拣 / %」文本 | PASS |
| 不影响投递 | 无后端改动；`test:integration` 229/229、`test:e2e` 全量通过 | PASS |
| Playwright | `postcard-transit.spec.ts` 1/1；全量 E2E 通过 | PASS |
| 全量门禁 | `pnpm verify` **11/11 PASS** | PASS |

## 5. 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web typecheck` / `pnpm lint` | PASS |
| `pnpm --filter @somewhere/web test:unit` | PASS：19 文件 / 135 用例 |
| `npx playwright test ... postcard-transit.spec.ts` | PASS |
| `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T09-18-50-892Z` |

截图：`artifacts/verification/TASK-000/e2e/transit-detail-1440.png`、`transit-detail-390.png`（reduced-motion 最终态，无溢出）。

## 6. 风险与遗留

1. 第一次 verify 的集成「通知标记已处理」用例偶发 404，单独重跑与二次 verify 均通过，判断为既有偶发问题。
2. 在途时间只展示服务端值，不做「还剩 N 天」倒计时（有意为之）。
3. `PostcardSurface.vue` / `RouteTrack.vue` 仍无引用，等待归档决定。

## 7. 下一步

等待确认。确认后再执行下一个任务。

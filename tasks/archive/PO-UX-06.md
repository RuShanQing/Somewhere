# 当前开发任务 · PO-UX-06

状态：**DONE · PASS**（等待用户确认）

任务名称：**升级 /postcards/:id 阅读页**

任务类型：P0 页面重构

变更授权：用户 2026-11-09 指定；PO-UX-04 归档到 `tasks/archive/PO-UX-04.md`，PO-UX-05 记录在 `tasks/archive/PO-UX-05.md`。

## 1. 目标

把普通详情页升级成「信纸 + 邮戳 + 轻量拆信」的阅读空间，同时保持权限边界：

```text
页头 → 状态/路线 → DeliveryRoute → 暖白信纸（邮票 + 邮戳 + 正文）
     → 时间 → 回信 / 返回共途 / 返回邮局 → 安全区
```

## 2. 交付

| 类型 | 文件 | 说明 |
|---|---|---|
| 修改 | `features/post-office/views/PostcardDetailView.vue` | 信纸阅读空间、拆信动画、邮戳/邮票、返回共途 |
| 修改 | `shared/ui/DeliveryRoute.vue` | 新增 `showStatus`，避免与状态胶囊重复 |
| 修改 | `tests/delivery-route.spec.ts` | 覆盖 `showStatus=false` |
| 同步 | `docs/design-post-office.md`（§12.3 / §12.4）、`docs/testing.md`（§31 / §32）、`specs/04-post-office.md` | 文档同步 |

未改：API/DTO、数据库、投递算法、路由、写信页、全站导航。

## 3. 权限与动画边界

| 约束 | 实现 |
|---|---|
| 只渲染服务端正文 | `readableBody`：`body` 是字符串且状态不是 `RESTRICTED` |
| 在途不取正文 | 收件人拿到的 `body` 为 `null`，不额外请求、不缓存、不「先隐藏再揭露」 |
| 受限不展示正文 | 二次防守 + 统一受限说明；邮票与邮戳都不出现 |
| 回信权限 | 只有 `canReply === true` 才渲染回信按钮 |
| 返回共途 | `passageId` 存在时提供入口 |
| 动画 | 420ms、透明度 0.55→1、上浮 6px；正文始终在 DOM；reduced-motion 关闭 |
| 状态不靠时钟 | 去掉旧的 `Date.now()` 进度，改用状态驱动的 `DeliveryRoute` |

## 4. 验收与证据

| 验收项 | 证据 | 结果 |
|---|---|---|
| 送达权限 | `postcards.spec`：送达后 `.letter-body` 有正文、状态「已抵达」 | PASS |
| 在途正文保护 | `postcards.spec`：收件人在途 `.letter-body` count 0；寄件人可读自己的在途正文 | PASS |
| 受限 | `postcard-reports.spec`：受限后 `.letter-body` count 0、状态胶囊「暂时受限」、统一说明可见 | PASS |
| 回信权限 | `reply.spec`：不可回信时按钮 count 0，可回信时点击进入写信页 | PASS |
| 键盘与读屏 | 原生链接与 `details`；邮戳/邮票/线路装饰 `aria-hidden`；无手写键盘陷阱 | PASS（结构审查 + E2E 点击） |
| 动画不影响阅读 | 正文立即在 DOM；420ms 仅透明度/位移；reduced-motion 截图正常 | PASS |
| 视觉 | 1440/390 在途与已送达截图；无溢出、无裁切 | PASS |
| 全量门禁 | `pnpm verify` **11/11 PASS** | PASS |

## 5. 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：19 文件 / 135 用例 |
| `pnpm --filter @somewhere/web typecheck` / `pnpm lint` | PASS |
| `pnpm check:web-css` | PASS |
| `pnpm check:web-bundle` | PASS：CSS 40.9 / 48 KB |
| `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T09-08-47-939Z` |
| 临时 E2E 截图（1440/390） | `po-detail-transit-*`、`po-detail-delivered-*`；受限截图沿用 `postcard-restricted.png` |

## 6. 风险与遗留

1. `PostcardSurface.vue` 与 `RouteTrack.vue` 已无引用，暂留仓库，等待归档决定。
2. 动画没有逐帧自动断言，只验证了 reduced-motion 最终态。
3. 受限态未补 1440/390 专项截图。
4. 邮局首页与详情页仍未纳入视觉基线。

## 7. 下一步

等待确认。确认后再执行下一个任务。

# 当前开发任务 · PO-UX-03

状态：**DONE · PASS**（等待用户确认后进入 PO-UX-04）

任务名称：**DeliveryRoute 邮路旅程组件**

任务类型：P1 前端组件

变更授权：用户 2026-11-09 指定；PO-UX-02 已归档到 `tasks/archive/PO-UX-02.md`。

## 1. 目标

用一个组件表达「从哪来、到哪去、寄出/预计/抵达」，只做组件，不接页面：

```text
起点城市 · 寄出时间            目的城市 · 预计/抵达时间
○ ─ ─ ─ ─ ─ 🚶 ─ ─ ─ ─ ─ ─ ─ ─ ○
正在路上
```

## 2. 交付

| 类型 | 文件 | 说明 |
|---|---|---|
| 新增 | `apps/web/src/shared/ui/DeliveryRoute.vue` | 两端城市、寄出/预计/抵达、两节点线路、送信人；`size: compact \| full` |
| 修改 | `apps/web/src/shared/ui/letter-types.ts` | 新增 `DeliveryStatus = Exclude<LetterStatus, 'DRAFT'>` |
| 修改 | `apps/web/src/shared/format/postcard.ts` | 新增 `formatRouteTime`（11.09 20:00）与 `formatRouteDateTime`（2026.11.09 20:00） |
| 新增 | `apps/web/tests/delivery-route.spec.ts` | 9 个组件用例 |
| 修改 | `apps/web/tests/postcard-format.spec.ts` | 2 个时间格式化用例 |

未改：路由、页面、API/DTO、数据库、投递算法、权限、全局样式、`RouteTrack.vue`（旧组件保留）。

## 3. 关键决策

| 决策 | 理由 |
|---|---|
| 状态只读 `status` | `deliverAt` 已过也不自动变成「已抵达」，不被前端时钟改写 |
| 送信人固定 50%，无内联位置 | 位置只表达「在途」，不按 `sentAt`/`deliverAt` 算百分比 |
| 线路只有起点与终点 | 不画中转站、分拣与真实轨迹，无虚假物流 |
| 城市 `null` → 「未公开的城市」 | 不猜测、不回退真实城市 |
| 已送达优先 `deliveredAt`，否则 `deliverAt` | 实际送达时间优先于预计 |
| 收 `size` 而不是两套组件 | 紧凑卡片与完整详情共用结构与状态规则 |
| 不接收正文 / `canRead` / `canReply` | 组件不推断正文可读权限 |

## 4. 验收与证据

| 验收项 | 证据 | 结果 |
|---|---|---|
| 时间字段正确 | 用例断言寄出、预计、实际抵达；已送达优先 `deliveredAt` | PASS |
| 状态不因前端时钟改变 | 假时钟设为 2031 年、`deliverAt` 为 2026 年，仍为 `IN_TRANSIT` / 「正在路上」 | PASS |
| 无虚假物流数据 | 线路只有 2 个节点；无中转站、分拣、百分比 | PASS |
| 移动端布局正常 | 390px 预览 `scrollWidth === clientWidth`（390 = 390）；时间不再撑宽 | PASS |
| 单元测试通过 | `pnpm --filter @somewhere/web test:unit`：18 文件 / **122 用例**（新增 11） | PASS |
| 脚底压线 | 实测送信人 75% 处 199px 与线路中心 199px 重合；截图确认 | PASS |
| CSS 护栏 | `pnpm check:web-css` 三条 PASS | PASS |

## 5. 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS（18 文件 / 122 用例） |
| `pnpm --filter @somewhere/web typecheck` | PASS |
| `pnpm lint` | PASS |
| `pnpm test:architecture` | PASS（共享 UI 12 个文件） |
| `pnpm check:web-css` | PASS |
| `pnpm --filter @somewhere/web build` | PASS |
| `pnpm check:web-bundle` | PASS：entry 122.8/160、JS 284.6/400、CSS 29.8/30 KB |

视觉检查：临时预览页覆盖完整尺寸的在途/已送达/受限、紧凑尺寸在途与未公开城市，1440 与 390 各一张；无横向溢出、无裁切，送信人脚底与虚线重合。预览文件跑完即删。

未运行：`pnpm verify`、`test:e2e`、`test:visual` —— 组件仍未接入页面，没有可断言的入口。

## 6. 风险与遗留

1. 组件未接入页面；`PostcardDetailView` 仍用旧的 `RouteTrack`，两套邮路并存，迁移放到拆信页任务。
2. 紧凑尺寸的线路高度 38px，接入列表后需要确认与 `EnvelopeCard` 的间距节奏。
3. CSS 预算仍为 29.8 / 30 KB；接入页面后组件会真正进包。
4. 超长城市名只有 `ellipsis` 兜底，未用真实边界数据验证。

## 7. 下一步

等待确认。确认后执行 PO-UX-04（不在本轮范围）。

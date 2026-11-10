# 当前开发任务 · PO-UX-12

状态：**DONE · PASS**（2026-11-09）

任务名称：**邮局改造最终质量验收**

任务类型：P0 验收

变更授权：用户 2026-11-09 指定；PO-UX-01～PO-UX-10 已完成，PO-UX-11 评估已归档；本轮只做验收，不新增业务功能。

## 1. 目标

核对 PO-UX-01～PO-UX-10 的交付，并从外部观察系统，验证邮局改造没有破坏既有业务不变量。

## 2. 必须执行

| 命令 | 结果 |
|---|---|
| `pnpm verify` | 11/11 PASS，exit 0 |
| 邮局相关 Vitest | API 定向 5 文件 / 27 用例；Web 定向 9 文件 / 89 用例 |
| 邮局相关 Playwright | 定向 22/22；全量 44/44 |
| `pnpm check:web-bundle` | PASS：entry 123.5/160、JS 305.1/400、CSS 46.5/48 KB |
| `pnpm check:web-css` | PASS：3 条护栏 |

## 3. 重点验收项

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 新来信正常显示 | PASS | `postcards.spec`；`post-office-acceptance.spec` |
| 2 | 在途信件不泄露正文 | PASS | `postcards.spec`（收件人 404、`.letter-body` 为 0）；`postcard-transit.spec` |
| 3 | 草稿正确显示和恢复 | PASS | `postcards.spec` 保存→刷新；`compose-autosave.spec` |
| 4 | 自动保存不会覆盖新内容 | PASS | `compose-autosave.spec`「旧请求不会覆盖新正文」 |
| 5 | 回信权限正确 | PASS | 集成 `postcard-replies.spec` 9 条；E2E `reply.spec` |
| 6 | 共途通信权限正确 | PASS | 集成 `passages.spec` / `passage-postcards.spec`；E2E `passages` / `safety` / `penpals` |
| 7 | 封锁和受限状态正确 | PASS | E2E `safety.spec`、`postcard-reports.spec` |
| 8 | 正式发送具备幂等性 | PASS | 集成重复发送 / 同幂等键只一封；`compose-view.spec` 连续确认只发送一次 |
| 9 | Worker 投递后状态正确 | PASS | 集成「Worker 只投递一次」；E2E 推进到期 + 二次扫描不增加来信 |
| 10 | 通知未读数正确 | PASS | 集成 / E2E `notifications.spec`；收件人详情红点「1」 |
| 11 | 1440 / 1024 / 390 布局正常 | PASS | `post-office-acceptance.spec` + 10 张截图 |
| 12 | reduced-motion 和键盘操作正常 | PASS | 正常动画存在、reduced 后为 `none`；焦点环 `solid 2px`；Tab + Enter 导航 |

## 4. 约束

- 未删除既有测试、未放宽权限断言、未使用模拟生产数据；
- 测试失败先定位根因，未以 `skip` / `only` / 改快照掩盖；
- 截图只来自隔离测试库中的虚构账号与内容。

## 5. 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/api test:unit` | PASS：32 文件 / 203 用例 |
| `pnpm --filter @somewhere/web test:unit` | PASS：23 文件 / 159 用例 |
| `pnpm test:integration` | PASS：24 文件 / 236 用例 |
| `pnpm test:contract` | PASS：56 条路径，客户端生成一致 |
| `pnpm test:architecture` | PASS |
| `pnpm test:e2e` | PASS：44 用例（新增 1） |
| `pnpm test:smoke` | PASS：32 项 |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **11/11 PASS**，exit 0 |

证据目录：`artifacts/verification/TASK-000/verify/2026-11-09T12-17-15-523Z`；截图 `artifacts/verification/TASK-000/e2e/accept-*.png`。

## 6. 新增与同步

- 新增 `tests/e2e/post-office-acceptance.spec.ts`：断点、键盘、reduced-motion 与送达后阅读的长期回归；
- `docs/testing.md` 新增 §39，记录验收映射与实测；
- 未改业务代码、API、DTO、数据库、权限与投递规则。

## 7. 风险与遗留

1. CSS 预算 46.5 / 48 KB，余量约 1.5 KB；继续加邮局样式前需先删等价值。
2. 视觉基线仍只有 discover / map / login / not-found；邮局页面靠 E2E 截图人工核对。
3. `PostcardSurface.vue`、`RouteTrack.vue` 已无引用，等待归档决定。
4. `shots/`、`violet_mini_run/` 为工作区遗留未跟踪目录（非本轮产生），提交前需确认是否保留。
5. 视口切换后 `vw` 自定义属性需下一帧才落定；验收用例已等待两帧，不是产品缺陷。

## 8. 后续变更：抵达动画（2026-11-09，DONE）

- 用户要求：信到达时，邮路终点由圆点改为 `violet_front_happy` 正面开心动画。
- 实现：`DeliveryRoute.vue` 在 `DELIVERED` 渲染 `.route-arrival`，使用 8 帧精灵图；在途 / 受限仍为原圆点；轨道保持 `aria-hidden`。
- 资源：`apps/web/src/assets/violet_front_happy_delivery_spritesheet_864x156.png`。
- 单元：`tests/delivery-route.spec.ts` 12/12（新增 2）。
- E2E：受影响 7/7；全量默认 44/44；验收用例新增正常 / reduced-motion 双侧断言与 1440 截图。
- 门禁：lint / typecheck PASS；bundle entry 123.5/160、JS 305.3/400、CSS 47.1/48；CSS 护栏 3 条 PASS。
- 证据：`artifacts/verification/TASK-000/e2e/accept-delivered-1440.png`、`accept-delivered-390.png`。
- 说明：开发服务器占用 4301/5273，E2E 用临时配置跑在 4302/5274；临时配置已删除，默认行为未改。
- 风险：CSS 余量约 0.9 KB；198 KB PNG 可后续转 WebP 减重。

## 9. 后续变更：送信人位置按百分比（2026-11-10，DONE）

- 用户要求：`docs/design-post-office.md` §12.1 邮路规则第 3 条改为「送信人位置按照百分比」。
- 实现：`DeliveryRoute.vue` 用 `(now - sentAt) / (deliverAt - sentAt)` 计算 `left`，夹在 0–98%，页面每 60 秒更新；时间缺失/非法回退 50%；超过预计时间仍在途时停在 98%，状态仍由服务端 `status` 决定。
- 边界：百分比只作装饰，不改变状态、时间、正文可读性与回信权限，不输出百分比文字。
- 测试：`delivery-route.spec.ts` 15/15（新增 4 组断言，替换原「固定 50%」旧规则用例）；Web 全量 164/164；受影响 E2E 6/6；全量默认 E2E 44/44。
- 门禁：lint / typecheck PASS；bundle entry 123.5/160、JS 305.7/400、CSS 47.1/48；CSS 护栏 3 条 PASS。
- 文档同步：`docs/design-post-office.md` §12.1、`specs/04-post-office.md`、`docs/testing.md` §41。
- 说明：dev server 占用 4301/5273，E2E 使用 4302/5274 临时配置，已删除；`pnpm verify` 未重跑。

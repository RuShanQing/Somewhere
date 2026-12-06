# UI-TW-03 · 邮局首页迁移与状态签原语化

## 0. 本次任务：UI-TW-03 邮局首页迁移 + 状态签原语化 + 视觉升级（DONE）

- 授权范围：用户「按照你的建议继续」+「不要和旧规格一致，升级效果」。本批：邮局首页 PostOfficeView 控件与布局迁移（含误删布局修复）、`.status-pill` 全部 5 个使用点迁到 Badge pill（保留类钩子供 E2E）、删除全局 status.css；原语升级：Button hover 抬起 / quiet 洗底、Badge 语义淡底签、邮局计数芯片 / 在途切换芯片 / 邮路纸板微圆角 / 封面按钮 hover 奶油色。升级守纸面语言（无阴影 / 渐变 / 玻璃拟态）。
- 验收条件：
  - AC-01：新增 `tests/post-office-pill.spec.ts`（RED→GREEN）；受影响 E2E（邮局 / 通知 / 后台 / 故事 / 设置 / 信友）回归不破。
  - AC-02：`check:web-css` / `check:web-bundle` 通过，预算不放宽。
  - AC-03：邮局首页真实截图核对升级效果（1440 / 390），布局无回归。
  - AC-04：`VERIFY_TASK=UI-TW-03 E2E_TASK=UI-TW-03 pnpm verify` 11/11 PASS；视觉基线复跑确认无跨页回归。
- 实测记录：
  - AC-01 PASS：`tests/post-office-pill.spec.ts` 3 用例 RED→GREEN；定向 17/17；受影响 E2E 8 个 spec 17/17；全量 Web 269/269、API 465/465、E2E 79/79。
  - AC-02 PASS：门禁通过，预算未放宽；实测 entry 133.7 / JS 760.2 / CSS 85.4 KB（status.css 删除后 CSS 分片 36 个）。
  - AC-03 PASS：`artifacts/verification/UI-TW-03/e2e/accept-home-{1440,390}.png` 等；升级效果到位：封面杏色按钮 hover 奶油、计数淡底芯片等宽数字、在途切换圆角芯片、邮路纸板微圆角；390px 单栏无溢出；过程中修复一次误删布局规则（hero-city 定位 / postal-desk 网格 / postal-title flex，改工具类表达）。
  - AC-04 PASS：`VERIFY_TASK=UI-TW-03 E2E_TASK=UI-TW-03 E2E_API_PORT=4319 E2E_WEB_PORT=5291 pnpm verify` → 11/11 PASS / exit 0；证据 `artifacts/verification/UI-TW-03/verify/`；视觉基线复跑 9/9，未改基线（无跨页回归）。
  - 契约保留：`.status-pill` 类钩子留在 5 个使用点（6 个 E2E spec 依赖）；Button 加 `data-slot="button"`，PageHeader 封面覆写改选 `[data-slot='button']` 并补 hover  parity。
- 未执行项：无必须门禁缺项。风险/遗留：JS 余量 19.8 KB、CSS 余量 2.6 KB；未迁移页面仍用全局 `.button`（旧按下下沉手感），与新原语手感并存至迁移完成；下一批建议共途首页或拆信/写信页。
- 下一步：等待新的任务指令。


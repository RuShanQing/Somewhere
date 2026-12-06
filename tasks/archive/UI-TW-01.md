# UI-TW-01 Tailwind v4 + shadcn-vue 渐进式迁移基础设施（DONE，2026-11-24）

- 授权范围（用户 2026-11-24 明确批准）：在 `apps/web` 搭建 Tailwind v4 + shadcn-vue + lucide-vue-next 基础设施；同步修订 `scripts/check-web-css.mjs` 门禁与 `docs/design.md`；迁移 `shared/ui` 通用基础组件（SectionCard / EmptyState / LetterStatusLabel）并新增 Button / Badge 原语；选信友页 PenpalsView 作代表性页面验证。保留现有设计 token 与邮局视觉风格；产品特色组件（PageHeader / EnvelopeCard / PostageStamp / PostalMark / UserAvatar / DeliveryRoute 等）不动。
- 技术决策：Tailwind 只引入 theme + utilities 层，不引入 preflight（`tokens.css` 已有全局 reset）；`@theme inline` 映射现有 token，不另立色板；`tailwind.css` 为独立入口由 `main.ts` 引入，门禁单独校验。元素 reset 移入 `@layer base`（层序 theme < base < utilities），工具类可覆盖 reset。
- AC-01 PASS：新增 `tests/ui-primitives.spec.ts` 12 用例（cn / Button / Badge / 迁移组件契约）；RED 先因模块缺失失败，GREEN 后定向 36/36（含 letter-components 17、penpals 7）；全量 Web 单元 264/264。
- AC-02 PASS：`pnpm check:web-css` 修订后通过（Tailwind 入口单独受控）；`docs/design.md` §1/§5/§8/§9/§11、`docs/testing.md`、`AGENTS.md` §2 同步。
- AC-03 PASS：信友页真实截图 `artifacts/verification/UI-TW-01/e2e/penpals-{incoming,empty}-{1280,390}.png` 与 `penpal-active.png`；靛底暖纸字 / quiet 描边 / 空态楷体与旧规格一致。过程中发现并修复两个真实回归：层外 reset 覆盖按钮字色（reset 入 `@layer base`）、`text-xs` 自带行高替换继承行高（补 `leading-[1.75]`）。
- AC-04 PASS：`VERIFY_TASK=UI-TW-01 E2E_TASK=UI-TW-01 E2E_API_PORT=4319 E2E_WEB_PORT=5291 pnpm verify` → 11/11 PASS / exit 0（本机开发进程占用默认端口，E2E 配置新增环境变量端口 override）；证据 `artifacts/verification/UI-TW-01/verify/2026-11-24T02-19-44-967Z/`。体积经用户 2026-11-24 按实测批准上调：JS 720→780、CSS 80→88，entry 160 不动；实测 entry 130.6 / JS 756.6 / CSS 85.2 KB。
- 视觉基线：`--update-snapshots=all` 刷新 6 张（discover 2 张为过期 2-tab 漂移；passages 4 张为基线生成时的顶线色 / 字体渲染漂移）。对照实验（`artifacts/verification/UI-TW-01/baseline-old/cascade-probe.mjs`）证明新旧 CSS 计算样式一致，漂移非本次迁移引入；刷新后基线复跑 9/9 PASS。
- 依赖：tailwindcss / @tailwindcss/vite 4.3、reka-ui 2.11、cva、clsx、tailwind-merge 3.7、@lucide/vue 1.77（lucide-vue-next 已废弃，官方指向 @lucide/vue）。
- 未执行项：无必须门禁缺项。风险/遗留：JS 余量 23.4 KB、CSS 余量 2.8 KB，后续迁移每批先实测；其余组件仍为 scoped 样式，迁移期间不得用工具类覆盖未迁移组件。
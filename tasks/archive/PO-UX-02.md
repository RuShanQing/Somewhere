# 当前开发任务 · PO-UX-02

状态：**DONE · PASS**（等待用户确认后进入 PO-UX-03）

任务名称：**邮局信封与邮票组件**

任务类型：P1 前端组件

变更授权：用户 2026-11-09 指定按 PO-UX-01 → 12 顺序执行；PO-UX-01 已归档到 `tasks/archive/PO-UX-01.md`。

## 1. 目标

建立邮局卡片组件层，只做组件与测试，不接页面：

```text
EnvelopeCard（信封卡片，原生链接）
├─ PostageStamp（齿孔邮票，三种静态主题）
├─ PostalMark（双环邮戳，真实送达日期）
├─ LetterStatusLabel（状态标签）
└─ LetterCardMeta（字段行）
```

## 2. 交付

| 类型 | 文件 | 说明 |
|---|---|---|
| 新增 | `apps/web/src/shared/ui/EnvelopeCard.vue` | 卡片根节点是 `RouterLink`；已送达 / 在途 / 草稿 / 受限四种形态 |
| 新增 | `apps/web/src/shared/ui/PostageStamp.vue` | 齿孔用 mask；`standard` / `airmail` / `night` 三种主题；默认装饰 |
| 新增 | `apps/web/src/shared/ui/PostalMark.vue` | 双环邮戳；无合法时间不盖章 |
| 新增 | `apps/web/src/shared/ui/LetterStatusLabel.vue` | 四种状态文案与形状区分 |
| 新增 | `apps/web/src/shared/ui/LetterCardMeta.vue` | `dl/dt/dd` 字段行 |
| 新增 | `apps/web/src/shared/ui/letter-types.ts` | `LetterStatus` / `StampVariant` / `LetterMetaItem` |
| 修改 | `apps/web/src/shared/format/postcard.ts` | 新增 `letterStatusLabel`（含 `DRAFT`）与 `formatPostmarkDate`；`postcardStatusLabel` 委托给它 |
| 新增 | `apps/web/tests/letter-components.spec.ts` | 16 个组件用例 |
| 修改 | `apps/web/tests/postcard-format.spec.ts` | 新增草稿文案与邮戳日期用例 |
| 修改 | `tests/architecture/check-boundaries.mjs` | 新增「共享 UI 不得请求 API」规则 |

未改：路由、页面、API/DTO、数据库、投递算法、权限、全局样式。

## 3. 关键决策

| 决策 | 理由 |
|---|---|
| 卡片根节点用 `RouterLink` | Tab / Enter / 修饰键都是浏览器原生行为，不手写 `role="button"` 与 keydown |
| 不提供 `body` prop | 正文从组件契约里就进不来；文本入口只有 `title` / `meta` / `note` |
| 草稿即使传入邮票与邮戳也不渲染 | 未寄出的信没有邮资与邮戳，视觉不能撒谎 |
| 邮戳无合法日期直接不渲染 | 不编造占位日期 |
| 状态不靠颜色区分 | 邮票、邮戳、虚线纸边、拦截章各自出现或消失 |
| 整块信封 `aria-hidden` | 装饰不进入无障碍树；链接名称由状态、标题、字段、动作组成 |

## 4. 验收与证据

| 验收项 | 证据 | 结果 |
|---|---|---|
| 三种状态正确呈现 | 用例覆盖 `DELIVERED` / `IN_TRANSIT` / `DRAFT`，并额外覆盖 `RESTRICTED`；装饰矩阵为邮票+邮戳 / 邮票 / 占位虚线 / 拦截章 | PASS |
| 组件可复用 | 同一 `EnvelopeCard` 在四种状态与两个目标路由上挂载；邮票三种主题 | PASS |
| 键盘可操作 | 根节点是 `<a>`，`tabIndex=0`、有 `href`；点击后路由变化 | PASS |
| 无障碍说明完整 | 信封装饰区 `aria-hidden`；名称来自可见文本；`PostalMark` 独立使用时 `role="img"` + 城市/日期；受限原因走 `note` | PASS |
| 组件测试通过 | `pnpm --filter @somewhere/web test:unit`：17 文件 / **111 用例**（新增 16） | PASS |
| CSS 护栏通过 | `pnpm check:web-css`：三条 PASS，exit 0 | PASS |

## 5. 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS（17 文件 / 111 用例） |
| `pnpm --filter @somewhere/web typecheck` | PASS |
| `pnpm lint` | PASS |
| `pnpm test:architecture` | PASS（新增「共享 UI 不直接请求 API（检查 11 个文件）」） |
| `pnpm check:web-css` | PASS |
| `pnpm --filter @somewhere/web build` | PASS |
| `pnpm check:web-bundle` | PASS：entry 122.8/160、JS 284.6/400、CSS 29.8/30 KB |

视觉检查：用临时预览页在 1440×900 与 390×844 截图，四种状态与三种邮票均可见，`scrollWidth === clientWidth`，无横向溢出、无裁切；文件在跑完后删除。

未运行：`pnpm verify`、`test:e2e`、`test:visual` —— 组件尚未接入任何页面，E2E 与视觉基线没有可断言的入口；全量 E2E 还需独占 4301/5273。

## 6. 风险与遗留

1. 组件未接入页面，属于「已实现未使用」；PO-UX-03 接入时必须挂 `data-surface="post-office"`。
2. CSS 预算仍是 29.8 / 30 KB；本轮组件被 tree-shake 未进构建，接入首页后会真正占体积，需要先删等价值。
3. 邮局仍无视觉基线，接入页面后应补 390/1440 两张。
4. `PostcardDetailView` 继续使用旧的 `PostcardSurface`，与新组件并存；迁移放到拆信页任务。

## 7. 下一步

等待确认。确认后执行 PO-UX-03（邮局首页，不在本轮范围）。

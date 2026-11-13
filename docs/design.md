# Somewhere · 视觉设计规范 v2 ·「速写」

> 文档状态：**已实施**（2026-11-09）。本文件取代 v1「纸与邮戳」方案。
> 仓库里的样式以 `apps/web/src/shared/styles/` 与各 SFC 的 `<style scoped>` 为准；本文只记录决定。

> **世界来信视觉实现补充（2026-11-11）**：文学首页、档案、阅读页与「远方的一扇窗」复用本文件 v2 色彩、字体、留白与焦点规范，不新增 UI 框架、webfont、图标库或作品专属假封面；页面样式均为 SFC `<style scoped>`，未新增全局样式分片。月历/窗口动画 220–240ms 并遵守全局 `prefers-reduced-motion`。CSS 总预算在 TASK-LIT-06 从 48 KB 调整为 64 KB，最终实测 62.8 KB。响应式与截图见 `docs/testing.md` §49、§50、§51 及 `artifacts/verification/TASK-LIT-08/e2e/`。

## 0. 定位与非目标

一句话：**正文是排好的字，纸边是随手写下和画下的注。**

界面像一页正在使用的稿纸：左侧留白放页边注，正文一行行排开，只用三支笔——靛蓝写字、赭石标数、朱红盖章。产品要回答的问题在每一屏都成立：谁、从哪里、走了多久。

非目标：不改业务语义、接口、DOM 契约、路由、权限与文案；不引入 UI 框架、webfont、图标库；不用盒子和阴影堆层次。

## 1. 色彩

| Token | 值 | 用途 | 对比度（纸底） |
|---|---|---|---|
| `--paper` | `#faf7f0` | 画布 | — |
| `--surface` | `#fffdf7` | 输入框、卡片面 | — |
| `--ink` | `#1e1d19` | 正文、标题 | 15.77 |
| `--ink-soft` | `#3f3d35` | 次级正文 | 10.17 |
| `--muted` | `#6b6759` | 说明、注 | 5.29 |
| `--line` | `rgba(30,29,25,.13)` | 1px 分隔 | 装饰 |
| `--line-strong` | `rgba(30,29,25,.3)` | 区块分界、输入描边 | 约 1.9（输入边界不足 3:1） |
| `--indigo` | `#3b4a68` | 在途、链接、主按钮、画面 | 8.30 |
| `--ochre` | `#b8823c` | 读数、面值、标题下的手画线 | 3.12（只作图形） |
| `--ochre-ink` | `#96682c` | 赭色文字（"还剩 N 天"） | 4.55 |
| `--red` | `#b2503a` | 抵达邮戳、拦截章、未读 | 4.79 |

规则：靛=在路上，赭=量，朱=已经发生的官方动作（盖章、拦截、未读）。同屏非文字强调最多一处。

## 2. 字体

```
--font-sans: PingFang SC …        正文、标题、按钮
--font-kai:  Kaiti SC …           页边注、地址、落款、空态标题
--font-mono: SF Mono …            日期、编号、计数、里程
```

| 角色 | 规格 |
|---|---|
| h1 | `clamp(26px,3vw,38px)` / 1.22 / `-0.01em`，标题下 96px 赭色手画线 |
| h2（区块） | 17px |
| 信件与故事正文 | 16.5px / 1.95 / 行长 ≤62ch |
| body | 15px / 1.75 |
| 注（页边、地址、落款） | 13–14px 楷体 |
| 数字 | 等宽 + `tabular-nums` |

## 3. 骨架

- 顶栏 60px：字标 + 四个主导航 + 右侧工具链接（通知／设置／退出／账号）。没有侧栏。
- 主体左边界 `--main-left: 300px`，内容列 ≤760px；窄屏收回 `--gutter`。
- 页边注（`PageHeader` 的 `meta`）在 ≥1100px 时绝对定位到标题左侧的留白里，右对齐、楷体、轻微旋转；窄屏排到标题上方。
- 区块不画盒子：一条 `--line-strong` 顶线 + 标题 + 右侧等宽计数。
- 空态不画盒子：楷体「—— 」开头的一句注。

## 4. 两个实物

### 4.1 明信片（`shared/ui/PostcardSurface.vue`，已于 PASS2-01 删除）

> 该组件长期无引用，2026-11-13 随 PASS2-01 删除；下列规格作为历史记录保留，当前明信片视觉由 `DeliveryRoute.vue` 与邮局详情页承担。

520×347（3:2），容器查询单位 `cqw` 等比缩放，390 宽下不变形。
正面：靛蓝雨夜窗（SVG 线稿）；背面：齿孔邮票、双环邮戳（`mix-blend-mode: multiply`）、两条地址线、收件人（**只到区/县**）、寄件人与里程。
状态：`transit` 无邮戳、`arrived` 盖邮戳、`restricted` 正面褪色只盖「暂停投递」。
可替换：`art`（画面）与 `stamp-art`（邮票面），不传时用内置线稿。

### 4.2 行程线与送信人（`shared/ui/RouteTrack.vue`，已于 PASS2-01 删除）

> 同上，无引用后删除；在途与抵达的视觉由 `DeliveryRoute.vue` 表达。

虚线 + 已走过的实线段 + 进度；当前位置是 `assets/violet_mini_run_spritesheet_864x156.png`（8 帧 × 108×156，100ms/帧），显示 38×55，脚底压在线上。
已抵达时不再显示送信人（`walking=false`）。

## 5. 控件

| 控件 | 规格 |
|---|---|
| 主按钮 | 靛底、纸字、高 36、圆角 2px、按下下沉 1px |
| 次按钮 | 透明底、`--line-strong` 描边，hover 转墨 |
| 输入 | 2px 圆角、`--line-strong` 描边、focus 转墨 |
| 台账行 | `.record-row`：邮局、通知、后台共用同一行高与下线 |
| 状态标签 | `.status-pill` 中性；在途/抵达靠 `DeliveryRoute` 与邮戳表达，不加彩色胶囊 |
| 链接 | 1px 下划线（40% 靛），hover 加深 |

## 6. 动效

送信人 8 帧循环、邮戳与路程推进（`--dur-3: 420ms`）、卡片落桌一次。`prefers-reduced-motion` 下全部静止（帧停在第一帧）。

## 7. 页面主角

| 页面 | 主角 |
|---|---|
| 邮局 | 三段台账；空态是一句楷体注 |
| 拆信 | 明信片实物 + 行程线（在途时送信人走在线上） |
| 写信 | 收件人与正文输入 |
| 发现 | 页签 + 册页式故事行 |
| 地图 | 城市索引行 |
| 共途 | 左刻线记录行；停泊与归档靠文字与形状区分 |
| 纪念册 | 记录行，正文 ≤62ch |
| 设置 / 通知 / 后台 | 同一套控件与台账行，不加动效 |

## 8. 禁用清单

渐变文字、玻璃拟态、彩色阴影、卡片套卡片、彩色底 + 彩色字、图标库、webfont、`#id` 选择器、`!important`（reduced-motion 除外）、用动效承担唯一状态。

位图只允许一处：送信人精灵图（它是内容，不是纹理）。

## 9. 与工程约束的接口

| 约束 | 位置 | 现状 |
|---|---|---|
| 入口只 `@import`，分片 ≤300 行 | `scripts/check-web-css.mjs` | 通过 |
| 单组件 class 不留全局层 | 同上 | 通过（`.empty-hint`、`.section-body`、`.passage-consent-badge` 已移回 SFC） |
| CSS 总量 ≤80KB | `scripts/check-web-bundle.mjs` | 67.6KB（PASS2-01 后；预算由 68KB 上调，见 §12） |
| 禁止 localStorage | `tests/architecture/check-boundaries.mjs` | 未变 |
| 视觉基线 8 张 | `tests/e2e/visual.spec.ts` | 本轮重建 |

## 10. 实施记录

- 全局层：`tokens.css`（重写，保留 `--paper/--line/--accent` 等别名）、`layout.css`、`components/{form,status,record}.css`、`features/{post-office,discover,story,passage,moderation,auth}.css`、`responsive.css`。
- 组件层：`App.vue`（顶栏骨架 + 认证页同一条左锚线）、`AppHeader.vue`（顶栏 + 工具链接 + `已登录` 状态）、`BrandMark.vue`、`PageHeader`（页边注 + 手画线 + `compact`）、`SectionCard`、`EmptyState`、`PassageCard`。
- 视图层：邮局、拆信（接入明信片与行程线）、发现（页签改页签式）、地图（城市索引）、共途（左刻线行）、通知/后台三页（台账行）、设置（单选改记录行）。
- 行为改动只有展示层：`PostcardDetailView` 新增 `transitProgress / transitDays / deliveredStamp / routeLabel / cardCaption` 计算；其余视图只换样式。
- 未改：接口、DTO、权限、路由、文案（除移除重复的示例说明外）。

## 11. 待确认

| 编号 | 决策 | 现状 |
|---|---|---|
| D-01 | 接受 8 张视觉基线重建 | 已重建，待确认 |
| D-02 | dark 主题 | 未做 |
| D-03 | CSS 预算余量不足 1KB | 已由 PO-UX-05 调整为 48KB 上限（实测 40.4KB）；30KB 旧值已退役 |

## 12. 邮局视觉层

邮局是第一个带独立配色的模块，规范见 [design-post-office.md](design-post-office.md)（PO-UX-01）：

- 四种主色里暖纸白、深蓝灰、暖陶土复用 `--paper`/`--surface`、`--indigo`、`--red`，只新增鼠尾草绿 `--sage` / `--sage-ink` / `--sage-soft`；
- 通过 `[data-surface='post-office']` 作用域把子树里的赭色记号（标题手画线、计数、链接下划线）换到鼠尾草绿；未挂载该属性的页面取值不变；
- §1 的对比度数值已按 WCAG 2.1 相对亮度公式对 `--paper` 复算修正；`--line-strong` 作输入描边约 1.9:1，低于 3:1，属既有差距，邮局侧改用 `--muted`。
- PO-UX-05 把邮局视觉层接进首页后，CSS 总量从 29.8KB 增到 40.4KB；`check:web-bundle` 的 CSS 预算同步由 30KB 调到 48KB（entry/JS 预算不变），这是体量决策，不是测试豁免。

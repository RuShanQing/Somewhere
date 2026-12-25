# Somewhere · 视觉设计规范

> 状态：**已实施**。本文只记录视觉决定；仓库样式以 `apps/web/src/shared/styles/` 与各 SFC `<style scoped>` 为准。邮局作用域内的差异见 [design-post-office.md](design-post-office.md)。自 `LANDING-P2-01` 起，全站 C 端匿名与登录态页面统一使用奶油羊皮纸画册外壳与浅色顶栏（管理台 `/admin/*` 维持独立隔离）。

## 核心业务页统一外壳与封面（LANDING-P2-01）

全站 C 端匿名（`/discover`、`/discover/literature`、`/discover/map` 等）与登录后四个主导航共享通透奶油羊皮纸浅色顶栏（古典深蓝墨字 + 1px 香槟金底线）、羊皮纸背景、自托管衬线章题（`--post-serif`）和古典深蓝首要入口；阅读页正文（明信片、世界来信、城市故事与双城日记）同步接入 `--post-serif`。

6 个核心页封面均以一期官网 Hero（`dir-01-belle-epoque.jpg` / `m1-hero.webp`）为星型参考重绘为同一种美好年代日光水彩与植物铜版媒介，左 55% 与上 45% 保留干净奶油白羊皮纸留白，彻底移除旧 `--veil` 深海蓝渐变遮罩，原地替换对应 `.webp` 文件：

| 首页 | 封面文件与场景意象 |
|---|---|
| 邮局 | `post-office/venezia.webp`：晨雾威尼斯石拱运河桥、火漆信封与紫罗兰，承载来信、在途邮路和草稿 |
| 发现 | `editorial/paris.webp`：柔焦巴黎雕花铁艺窗台与浅暖石墙街景，承载城市故事、世界来信、地图和相遇 |
| 共途 | `editorial/valley.webp`：浅金晨光山谷缓坡与蜿蜒远行小径，承载正在同行、历史旅程和信友 |
| 纪念册 | `editorial/books.webp`：复古亚麻布面精装书叠与压花书签，承载双城日记、私人手记和共同手帐 |
| 世界来信 | `editorial/literary-desk.webp`：古典书桌角隅、手账书页与蘸水笔，期刊和日期条装订在同一张纸面 |
| 世界记忆地图 | `editorial/rhine.webp`：薄雾莱茵河谷弯道与香槟金铜版经纬弧线，用城市索引卡片呈现列表 |

次级页面（通知、设置、头像）与认证页（`/auth/*` 双栏画册壳）共享同一组颜色与字体。发现的匿名视图与登录态一致展示画册封面。

私人手记从纪念册书封进入独立页。大幅纸面承载标题与正文。底部用图标排列小标题、附件、加粗、列表与更多格式，录音与保存靠右。每个图标带可读名称和桌面悬停说明。专注写作隐藏已保存列表并扩展纸面。

封面与章题由 `apps/web/src/shared/ui/PageHeader.vue` 管理，基础颜色来自 `apps/web/src/shared/styles/tokens.css`。邮局的拆信和 Violet 素材映射见 [邮局视觉规范](design-post-office.md)。

## 1. 定位与非目标

一句话：**正文是排好的字，纸边是随手写下和画下的注。**

界面像一页正在使用的稿纸：左侧留白放页边注，正文一行行排开，只用三支笔——靛蓝写字、赭石标数、朱红盖章。每一屏都要回答：谁、从哪里、走了多久。

非目标：不改业务语义、接口、DOM 契约、路由、权限与文案；不引入 webfont；不用盒子和阴影堆层次。UI-TW-01（用户 2026-11-24 批准）后允许 Tailwind v4 + shadcn-vue 原语与 @lucide/vue 图标，见 §11；自绘 SVG（邮票、邮戳、头像）仍是产品特色图形的事实源。

## 2. 色彩

| Token | 值 | 用途 | 对比度（纸底） |
|---|---|---|---|
| `--paper` | `#faf7f0` | 画布 | — |
| `--surface` | `#fffdf7` | 输入框、卡片面 | — |
| `--ink` | `#1e1d19` | 正文、标题 | 15.77 |
| `--ink-soft` | `#3f3d35` | 次级正文 | 10.17 |
| `--muted` | `#6b6759` | 说明、注 | 5.29 |
| `--line` | `rgba(30,29,25,.13)` | 1px 分隔 | 装饰 |
| `--line-strong` | `rgba(30,29,25,.3)` | 区块分界、输入描边 | 约 1.9（输入边界不足 3:1，邮局侧改用 `--muted`） |
| `--indigo` | `#3b4a68` | 在途、链接、主按钮、画面 | 8.30 |
| `--ochre` | `#b8823c` | 读数、面值、标题下的手画线 | 3.12（只作图形） |
| `--ochre-ink` | `#96682c` | 赭色文字 | 4.55 |
| `--red` | `#b2503a` | 抵达邮戳、拦截章、未读 | 4.79 |

规则：靛 = 在路上，赭 = 量，朱 = 已经发生的官方动作（盖章、拦截、未读）。同屏非文字强调最多一处。

## 3. 字体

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

## 4. 骨架

- 顶栏 60px：字标 + 四个主导航 + 右侧工具链接（通知 / 设置 / 退出 / 账号）。**没有侧栏**，移动端是两行顶栏。
- 登录后的四个首页与复古顶栏对齐，主要内容最大宽度 1280px。详情、编辑和设置保持阅读或表单所需的列宽。公共页面的桌面左边距延用 `--main-left`，窄屏使用 `--gutter`。
- 区块不画盒子：一条 `--line-strong` 顶线 + 标题 + 右侧等宽计数。空态也不画盒子：楷体「—— 」开头的一句注。

## 5. 控件

| 控件 | 规格 |
|---|---|
| 主按钮 | 靛底、纸字、高 36、圆角 2px；hover 抬起 1px（拿起纸片）、按下归位（UI-TW-03 升级，取代旧按下下沉）；新代码用 `shared/ui/button` 原语 |
| 次按钮 | 透明底、`--line-strong` 描边，hover 转墨 + 5% 墨色洗底；对应 Button 的 `quiet` 变体 |
| 输入 | 2px 圆角、`--line-strong` 描边，focus 转墨；聚焦环 2px `--indigo` |
| 台账行 | `.record-row`：邮局、通知、后台共用同一行高与下线 |
| 状态标签 | 中性签用 Badge `pill`（纸面洗底 + 浅描边）；审核等语义状态用 `pill-sage` / `pill-ochre` / `pill-red` 淡底签（UI-TW-03 升级）；在途 / 抵达仍靠 `DeliveryRoute` 与邮戳表达；信件状态用 `LetterStatusLabel`（状态色只落在文字与点上） |
| 链接 | 1px 下划线（40% 靛），hover 加深 |

## 6. 动效

送信人 8 帧循环、邮戳与路程推进（`--dur-3: 420ms`）、卡片落桌一次；抵达动画 8 帧 × 120ms。`prefers-reduced-motion` 下全部静止（帧停在第一帧），全局规则在 `shared/styles/responsive.css`。

## 7. 页面主角

| 页面 | 主角 |
|---|---|
| 邮局 | 来信、在途邮路、草稿及底部附属链接 |
| 拆信 | 信纸 + `DeliveryRoute` 邮路（在途时送信人走在线上） |
| 写信 | 收件人与正文输入，右侧明信片预览 |
| 发现 | 页签 + 册页式故事行 |
| 地图 | 城市索引行（不做地图渲染） |
| 共途 | 旅程首页与详情：双邮戳 / 时间轴 / 票根；停泊与归档靠文字与形状区分 |
| 纪念册 | 记录行与书架；正文 ≤62ch；书册阅读器按宽度双页 / 单页 |
| 设置 / 通知 / 后台 | 同一套控件与台账行，不加动效 |

## 8. 禁用清单

渐变文字、玻璃拟态、彩色阴影、卡片套卡片、彩色底 + 彩色字、`#id` 选择器、`!important`（reduced-motion 除外）、用动效承担唯一状态。图标只允许两处来源：产品自绘 SVG（邮票 / 邮戳 / 头像 / 编辑器工具 / 共同手帐书封线稿与快捷卡插画 / 官网植物前景装饰）与 @lucide/vue（通用界面图标，UI-TW-01 批准）；不引入第二套图标库。

局部视觉豁免（LANDING-P1-01，用户 2026-12-26 批准）：允许在 `apps/web/public/fonts/` 自托管零外链 CDN 的开源衬线字体分片（`Cormorant Garamond` 400/400i/600 与 `Noto Serif SC` 400/600 `unicode-range` 分片，通过 `index.html` 静态 `<link>` 独立加载，不进入 Vite `CSS 入口` 分片链），供 `--post-serif` 大标题、官网、世界来信与阅读页使用；允许官网落地页（`/`、`/welcome`）引入 5 张方向 01 美好年代日光水彩与植物铜版 WebP 底图（`apps/web/src/assets/landing/m1–m5.webp`），须在上方保留干净留白供端正 UI 卡片安放，不得使用深色渐变遮罩涂暗画面。

局部视觉豁免（NOTEBOOK-HOME-REDESIGN，用户 2026-11-29 批准）：共同手帐页（`/memories/notebooks/:id`）桌面列宽放宽至 `1200px` 居中，允许实体精装书封与纸面卡片使用柔和落桌投影、书脊柱面渐变高光与圆角（8–12px），配色严格限定在标准六色（深海蓝 / 羊皮纸 / 古典金 / 紫罗兰 / 鼠尾草绿 / 日光杏）及朱红火漆印章内，不得外溢为玻璃拟态或彩色发光。

位图只允许三处：送信人精灵图与抵达动画精灵图（均在 `apps/web/src/assets/`）、登录核心页馆藏/封面画作（`apps/web/src/assets/{editorial,post-office}/`）及官网画册风底图（`apps/web/src/assets/landing/`）。

## 9. 与工程约束的接口

| 约束 | 检查位置 | 现状 |
|---|---|---|
| 入口只 `@import`，分片 ≤300 行；Tailwind 入口由 main.ts 引入并单独受控 | `scripts/check-web-css.mjs` | 通过 |
| 单组件 class 不留全局层 | 同上 | 通过（allowlist 已归零） |
| entry ≤160 KB、JS ≤990 KB、CSS 入口 ≤36 KB、CSS 总量 ≤130 KB（单一来源：`scripts/check-web-bundle.mjs`） | `scripts/check-web-bundle.mjs` | 实测见 `tasks/current.md` |
| 禁止 `localStorage` / `sessionStorage` | `tests/architecture/check-boundaries.mjs` | 通过 |
| 视觉基线 | `tests/e2e/visual.spec.ts`、`passages-visual.spec.ts` | `pnpm test:visual` 9 个用例 / 12 张图，手动运行、不进 verify |

样式分层：`shared/styles/index.css` 是自有样式唯一入口，只允许 `@import`；分片为 `tokens.css`、`layout.css`、`components/`、`features/`、`responsive.css`；全局层只放被两个以上组件使用的选择器，单组件样式写进 SFC `<style scoped>` 或 Tailwind 工具类。`shared/styles/tailwind.css` 是 Tailwind 独立入口，由 `main.ts` 在 `index.css` 之前引入，不走分片链。

## 10. 邮局视觉层

邮局是第一个带独立配色的模块，完整规范见 [design-post-office.md](design-post-office.md)：

- 暖纸白、深蓝灰、暖陶土复用 `--paper` / `--surface`、`--indigo`、`--red`，只新增鼠尾草绿 `--sage` / `--sage-ink` / `--sage-soft`；
- `tokens.css` 保留了 `[data-surface='post-office']` 作用域钩子（把 `--ochre` / `--ochre-ink` 指向鼠尾草绿），但**当前没有视图挂载该属性**；邮局的绿色实际由 `PostageStamp`、`DeliveryRoute`、`LetterStatusLabel`、`ReceptionStatus`、`ComposeView` 的 scoped 样式直接引用 `--sage*` 系列 token。新增邮局样式沿用这一直接引用方式，不要再假设根节点属性已存在；
- §2 的对比度数值按 WCAG 2.1 相对亮度公式对 `--paper` 复算；`--line-strong` 作输入描边约 1.9:1 低于 3:1，属既有差距，邮局侧改用 `--muted`。

## 11. Tailwind / shadcn-vue 层（UI-TW-01，渐进迁移中）

用户 2026-11-24 批准引入 Tailwind v4 + shadcn-vue + @lucide/vue，替换自研基础控件与图标来源；邮局视觉风格不变。

- **token 桥接**：`shared/styles/tailwind.css` 用 `@theme inline` 把 `tokens.css` 的现有变量映射为工具类（`bg-indigo`、`text-muted`、`rounded-xs` 等），不另立色板；字体工具类为 `font-body` / `font-note` / `font-num` / `font-cover`。只引入 theme + utilities 两层，**不引入 preflight**（全局 reset 由 `tokens.css` 承担）。
- **层叠优先级**：既有全局样式与 `<style scoped>` 都在层外，优先级高于 utilities 层；迁移组件时必须移除对应 scoped 样式，工具类才生效。
- **原语**：`shared/ui/button`、`shared/ui/badge` 按 shadcn-vue new-york-v4 结构（cva 变体 + reka-ui Primitive + `cn()`）实现，取值对齐 §5 控件规格；`components.json` 记录别名与入口，`@` 指向 `src/`。
- **已迁移**：`SectionCard`、`EmptyState`、`LetterStatusLabel`（基于 Badge）、信友页 PenpalsView、通知页、设置页、邮局首页控件与布局、共同手帐首页与装帧区（`NotebookBindingDeck` / `NotebookChapterShelf` / `NotebookReader` / `NotebookSpaceView` / `MemoriesView` 书房与历史书房入口；共同手帐桌面列宽 1200px 居中，采用欧式复古与书信文学美学、标准六色 3D 实体书封与内联 SVG 线稿插画）、`.status-pill` 全部使用点（StoryCard / MyStoriesView / AdminUsersView / PostcardDetailView / NotificationsView，保留 `.status-pill` 类钩子供 E2E）；图标首例为信友页「发起新共途」的 Send（aria-hidden，不改变无障碍名称）。
- **升级方向（用户 2026-11-24 指示：不复刻旧规格，升级效果）**：Button hover 抬起 / quiet 洗底；Badge 语义淡底签；邮局计数等宽数字淡底芯片、在途切换圆角芯片带 hover、邮路纸板微圆角、封面主按钮 hover 转奶油色。升级仍守纸面语言：不用阴影 / 渐变 / 玻璃拟态，淡底一律取自现有 token 的 soft 系或 ≤10% 透明度。
- **未迁移（保持自研）**：PageHeader、EnvelopeCard、PostageStamp、PostalMark、UserAvatar、DeliveryRoute、LetterCardMeta、DiscoverNav 及其余页面；后续按任务分批迁移，新旧样式共存期间不得用工具类覆盖未迁移组件的 scoped 样式。
- **边界**：不引入第二套图标库 / webfont；新组件不得改变 DOM 契约与无障碍名称；体积预算见 §9。

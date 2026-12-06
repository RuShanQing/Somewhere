# Somewhere · 视觉设计规范

> 状态：**已实施**。本文只记录视觉决定；仓库样式以 `apps/web/src/shared/styles/` 与各 SFC `<style scoped>` 为准。邮局作用域内的差异见 [design-post-office.md](design-post-office.md)。登录后的核心页面按下文使用复古外壳，基础控件与公共页面沿用「速写」规范。

## 登录后的核心业务页

按用户确认的邮局方案，登录后的四个主导航共享深海蓝顶栏、羊皮纸背景、宋体章题和日光杏首要入口。首页用金框画作区分各栏，内部阅读、表单、档案与列表用紧凑章题和纸面控件。沿用现有的阅读、编辑与列表结构，保留文字状态、键盘焦点和减少动态效果设置。

| 首页 | 画作与主要内容 |
|---|---|
| 邮局 | 威尼斯运河，来信、在途邮路和草稿 |
| 发现 | 巴黎街景，城市故事、世界来信、地图和相遇 |
| 共途 | 山谷晨光，正在同行、历史旅程和信友 |
| 纪念册 | 旧书静物，双城日记、私人手记和共同手帐 |

次级页面随登录后的外壳使用同一组颜色和字体。通知、设置与头像属于这组页面。发现的匿名视图、登录注册与审核管理使用原有外壳。

私人手记从纪念册书封进入独立页。大幅纸面承载标题与正文。底部用图标排列小标题、附件、加粗、列表与更多格式，录音与保存靠右。每个图标带可读名称和桌面悬停说明。专注写作隐藏已保存列表并扩展纸面。

世界来信用书桌静物作页首，期刊和日期条装订在同一张纸面。世界记忆地图用河谷画作和城市索引卡片呈现列表。两幅画作均为美国国家美术馆公共领域馆藏。[书桌静物 My Gems](https://www.nga.gov/artworks/43680-my-gems) · [河谷画作 Oberwesel](https://www.nga.gov/artworks/139374-oberwesel)

封面与章题由 `apps/web/src/shared/ui/PageHeader.vue` 管理，基础颜色来自 `apps/web/src/shared/styles/tokens.css`。邮局的拆信和 Violet 素材映射见 [邮局视觉规范](design-post-office.md)。

新增画作为美国国家美术馆公共领域馆藏。[巴黎街景](https://www.nga.gov/artworks/178318-square-paris) · [山谷晨光](https://www.nga.gov/artworks/164804-dawn-valley) · [旧书静物](https://www.nga.gov/artworks/126162-take-your-choice)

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

渐变文字、玻璃拟态、彩色阴影、卡片套卡片、彩色底 + 彩色字、webfont、`#id` 选择器、`!important`（reduced-motion 除外）、用动效承担唯一状态。图标只允许两处来源：产品自绘 SVG（邮票 / 邮戳 / 头像 / 编辑器工具 / 共同手帐书封线稿与快捷卡插画）与 @lucide/vue（通用界面图标，UI-TW-01 批准）；不引入第二套图标库。

局部视觉豁免（NOTEBOOK-HOME-REDESIGN，用户 2026-11-29 批准）：共同手帐页（`/memories/notebooks/:id`）桌面列宽放宽至 `1200px` 居中，允许实体精装书封与纸面卡片使用柔和落桌投影、书脊柱面渐变高光与圆角（8–12px），配色严格限定在标准六色（深海蓝 / 羊皮纸 / 古典金 / 紫罗兰 / 鼠尾草绿 / 日光杏）及朱红火漆印章内，不得外溢为玻璃拟态或彩色发光。

位图只允许两处：送信人精灵图与抵达动画精灵图（它们是内容，不是纹理），均在 `apps/web/src/assets/`。

## 9. 与工程约束的接口

| 约束 | 检查位置 | 现状 |
|---|---|---|
| 入口只 `@import`，分片 ≤300 行；Tailwind 入口由 main.ts 引入并单独受控 | `scripts/check-web-css.mjs` | 通过 |
| 单组件 class 不留全局层 | 同上 | 通过（allowlist 已归零） |
| CSS 总量 ≤120 KB、JS ≤820 KB、entry ≤160 KB（UI-TW-01、NOTEBOOK-HOME-REDESIGN 与 NOTEBOOK-CRAFT-W1/W2 经用户按实测批准上调） | `scripts/check-web-bundle.mjs` | 实测见 `tasks/current.md` |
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

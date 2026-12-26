# Somewhere · 视觉设计规范

> 状态：**已实施（单一事实源）**。本文统一定义 Somewhere 的视觉系统、排版减法规则、动效边界与前后台视觉隔离；仓库样式以 `apps/web/src/shared/styles/` 与各 SFC `<style scoped>` 为准。邮局专有细节（信封、拆信、邮路、邮票/邮戳）见 [design-post-office.md](design-post-office.md)。

## 1. 定位与双体系边界

Somewhere 采用**视觉双体系**，与 `AGENTS.md` §3 #10 的前后台四重物理隔离保持一致：

1. **C 端画册风（方向 01 · 美好年代日光水彩与植物铜版）**：覆盖官网落地页（`/`、`/welcome`）、认证页（`/auth/*`）、匿名公开阅读页（`/discover`、`/discover/literature`、`/discover/map` 等）及登录后四个主导航与次级页（`forbidden` 除外）。以奶油羊皮纸画布、古典深蓝墨字、香槟金细线、灰紫罗兰、鼠尾草绿与自托管衬线字体呈现温润克制的书信文学质感。
2. **管理台工具风（`/admin/*`）**：保持清冷、克制、数据对齐的工具界面定位，使用 `:root` 基础纸墨与深蓝灰强调色，**不得混用 C 端画册封面、水彩插画或装饰性植物角饰**。

非目标：不改业务语义、接口、DOM 契约、路由、权限与防枚举文案；不引入外部字体 CDN；不引入重型图表库或第二套图标库。

## 2. 色彩

### 2.1 C 端画册主色板（`[data-theme='vintage']` / 官网 / 认证壳）

| Token | 值 | 用途 | 备注 |
|---|---|---|---|
| `--landing-parchment` | `#f7f1e3` | 全站画册画布、官网底色、浅色顶栏底 | 叠加轻微纸纹肌理 |
| `--surface`（vintage） | `#fcf8ef` | 试算卡、信纸、认证表单面 | 高亮度暖白 |
| `--post-navy` | `#192a39` | 主标题、正文强调、主按钮底、顶栏墨字 | 映射至 vintage `--ink` / `--indigo` |
| `--post-cream` | `#fff4df` | 深蓝主按钮文字 | 保证高对比可读 |
| `--post-gold` | `#b99a61` | 1px 细线框、顶栏底线、选中下划线、装饰线 | 图形线使用 |
| `--landing-gold-ink` | `#826736` | 金色眉题、序号与辅助文字 | 浅底文字对比加强 |
| `--post-violet` | `#654967` | 英文副题、悬停强调、标签文字 | 与 `--landing-violet-soft` 配对 |
| `--sage` / `--sage-ink` | `#6f7f5f` / `#566449` | 在途完成、双城日记书封、正态强调 | `--sage` 只作图形或大字 |
| `--landing-wax` | `#9e4b3a` | 火漆圆点、抵达印记、官方提示 | 克制点缀，不做大面积底色 |
| `--line`（vintage） | `rgba(25, 42, 57, 0.14)` | 台账行与纸面轻分隔 | 装饰分隔 |
| `--line-strong`（vintage） | `#8e795f` | 区块顶线、描边强调 | 柔和棕金线 |

### 2.2 基础与管理台工具色板（`:root`）

| Token | 值 | 用途 | 纸底对比度（相对 `#faf7f0`） |
|---|---|---|---|
| `--paper` | `#faf7f0` | 管理台画布 | — |
| `--surface` | `#fffdf7` | 输入框、面板面 | — |
| `--ink` | `#1e1d19` | 正文、标题 | 15.77 |
| `--ink-soft` | `#3f3d35` | 次级正文 | 10.17 |
| `--muted` | `#6b6759` | 说明、注、输入描边补充 | 5.29 |
| `--line` | `rgba(30, 29, 25, 0.13)` | 1px 轻分隔 | 装饰 |
| `--line-strong` | `rgba(30, 29, 25, 0.3)` | 区块顶线、输入描边 | 约 1.9（邮局输入改用 `--muted`） |
| `--indigo` | `#3b4a68` | 管理台主动作、图表主曲线、链接 | 8.30 |
| `--ochre` / `--ochre-ink` | `#b8823c` / `#96682c` | 图形强调 / 读数文字 | 3.12（图形）/ 4.55（文字） |
| `--red` | `#b2503a` | 拦截章、驳回警示、未读角标 | 4.79 |

用色纪律：
- 颜色只作语义辅助，在途 / 抵达 / 受限 / 审核结论均须配文字或印章表达；
- 禁止渐变文字、彩色阴影、发光边框与高饱和彩虹状态徽章；
- 正文与 15px 以下小字对比度以 ≥4.5:1 为准，非文字关键轮廓与主按钮 ≥3:1。

## 3. 字体

自 `LANDING-P1-01` 起，仓内启用零外链 CDN 的**自托管 OFL 衬线字体分片**（`apps/web/public/fonts/`，`Cormorant Garamond` 400/400i/600 与 `Noto Serif SC` 400/600 `unicode-range` 分片，由 `apps/web/index.html` 静态 `<link>` 加载，不进入 Vite CSS 入口分片链）：

```css
--post-serif: 'Cormorant Garamond', 'Noto Serif SC', 'Songti SC', 'Noto Serif CJK SC', 'SimSun', Georgia, serif;
--font-sans: 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, sans-serif;
--font-kai:  'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif;
--font-mono: 'SF Mono', 'SFMono-Regular', ui-monospace, Menlo, Consolas, 'Roboto Mono', monospace;
```

| 角色 | 字体 | 规格 |
|---|---|---|
| C 端画册章题 / 封面 H1 | `--post-serif` 600 | `clamp(32px, 4.1vw, 60px)`（邮局首页 `clamp(56px, 6.1vw, 92px)`），`line-height: 1.18–1.24` |
| 通用 / 管理台 H1 | `--font-sans` 600 | `clamp(26px, 3vw, 38px)` / `1.22` / `-0.01em` |
| 区块标题 H2 | `--heading-font` | `17px`（官网分屏 `clamp(28px, 3.2vw, 42px)` 衬线） |
| 阅读页正文（明信片 / 世界来信 / 故事 / 双城日记） | `--post-serif` | `16.5px` / `1.95` / 行长 `≤62ch` |
| 界面正文 | `--font-sans` | `15px` / `1.75` |
| 页边注 / 空态标题 / 落款 | `--font-kai` | `13–15px` / `1.75` |
| 数字 / 日期 / KPI / 编号 | `--font-mono` | `tabular-nums` 强制对齐 |

排版约束：禁止正文铺满超宽屏造成串行；中英文混合保持合理行距与段间距；重要标题与首屏文案须经人工精简校验，避免生硬腔调。

## 4. 骨架、每屏单主角与减法规则

### 4.1 骨架
- **C 端顶栏**：通透奶油羊皮纸浅色顶栏（`rgba(247, 241, 227, 0.92)`、1px 香槟金底线、深蓝墨字、衬线字标），四个主导航 + 右侧工具链接，**无侧栏**，移动端为两行顶栏；
- **内容列宽**：带封面首页最大 `1280px` 居中；详情、编辑与设置保持阅读/表单舒适列宽（`600–760px`）；`PageHeader` 封面左侧 `55%` 与上方 `45%` 留白供深蓝衬线标题直接落字，**不使用 `--veil` 渐变遮罩**；移动端 `≤700px` 通过底部留白将文字与右下角插画分离，避免叠压；
- **区块与空态**：不画多余外框；一条 `--line-strong` 顶线收住标题与计数，空态用「—— 」楷体短句呈现。

### 4.2 防「AI 味」减法硬规则
1. **每屏一个视觉主角**：放大主标题、核心画作或关键指标时，周边分隔线、辅助说明与次要操作必须主动做轻、做淡；
2. **禁止卡片套描边子卡片**：外层已有面板或边框时，内部项改用留白或单向 `1px` 细底线分隔，不叠加多层描边圆角框；
3. **禁止无信息量英文眉标与重复 `eyebrow`**：去掉 `02 · Slow Post Office`、`Delivery Preview · Distance Estimator` 等凑装饰编号英文眉标；业务页 `PageHeader` 的 `eyebrow` 仅在表达明确上下级关系（如「发现 · 写作」「纪念册 · 双城日记」）时保留中文，去掉与 `title` 语义重复或孤立英文的 `eyebrow`；
4. **控制说明小字密度**：图形、标题与布局已能自解释的区域，删掉冗余副标题与灰字说明；合规与边界声明浓缩为克制单行注脚，不塞在表单按钮上方或卡片多处重复；
5. **禁止虚构凑整指标与空泛口号**：空态与失败态诚实降级，不编造示例用户故事或凑整统计数字。

## 5. 控件

| 控件 | 规格 |
|---|---|
| 主按钮（`shared/ui/button`） | C 端画册封面与深色动作采用 `--post-navy` 底、`--post-cream` 字；通用层 `--indigo` 底纸字；高 `36px`、圆角 `2px`；hover 抬起 `1px`、按下归位 |
| 次按钮（`Button` `quiet`） | 透明底、`--line-strong` 描边，hover 转墨与轻洗底 |
| 输入框 | `2px` 圆角、`--line-strong`（邮局侧 `--muted`）描边，focus 转墨，聚焦环 `2px --indigo` |
| 台账行 `.record-row` | 邮局、通知、后台共用行高与 `1px --line` 底线 |
| 状态签（`shared/ui/badge`） | 中性 `pill` 与语义淡底签 `pill-sage` / `pill-ochre` / `pill-red`；信件状态用 `LetterStatusLabel` |
| 管理台控件收口 | `/admin/*` 与审核台全部 8 个视图统一向 `shared/ui/button` 迁移，不删除全局旧 `.button` 规则（供尚未迁移的其余视图继续使用） |

## 6. 动效与分层滚动

- **邮局精灵图与拆信**：8 帧送信人行走与抵达动画、`DeliveryRoute` 推进（`--dur-3: 420ms`）、已送达拆信过渡；动画不承担唯一状态表达，也不由前端计时决定投递可读性；
- **官网零依赖轻动效**：各屏使用轻量 `IntersectionObserver` 单次滚动入场（短位移 + 透明度过渡），书封、卡片与拆信提供克制悬停反馈；
- **M1 / M4 原生像素对齐分层滚动**：允许将现有定稿原画通过 `google/nano-banana-3`（`layer_decomposition`，`2K`，`max_images=3`）拆为全画幅像素对齐的 3 层透明 WebP，按物理合理平面锚定——**建筑与水面须保持同平面，禁止全层跟随鼠标产生贴纸式错位飘移**，仅在滚动时施加轻微纵深位移与温和天色渐变；透明层入库前须清除 `alpha < 14` 残余灰边；
- **减少动态效果铁律**：`prefers-reduced-motion: reduce` 下由 `apps/web/src/shared/styles/responsive.css` 压平全部动画与过渡，分层场景静态叠合还原原图。

## 7. 页面主角与管理台排版规范

### 7.1 C 端 6 张核心封面（`PageHeader`）

6 张封面均以方向 01 官网 Hero 为星型参考重绘为同一种美好年代日光水彩与植物铜版媒介（原地替换 `.webp`，左 `55%` 与上 `45%` 干净奶油白留白，零渐变遮罩）：

| 首页 | 封面文件与场景意象 |
|---|---|
| 邮局 | `post-office/venezia.webp`：晨雾威尼斯石拱运河桥、火漆信封与紫罗兰 |
| 发现 | `editorial/paris.webp`：柔焦巴黎雕花铁艺窗台与浅暖石墙街景 |
| 共途 | `editorial/valley.webp`：浅金晨光山谷缓坡与蜿蜒远行小径 |
| 纪念册 | `editorial/books.webp`：复古亚麻布面精装书叠与压花书签 |
| 世界来信 | `editorial/literary-desk.webp`：古典书桌角隅、手账书页与蘸水笔 |
| 世界记忆地图 | `editorial/rhine.webp`：薄雾莱茵河谷弯道与香槟金铜版经纬弧线 |

次级页（通知、设置、头像）与认证页（`/auth/*` 双栏画册壳）共享同一组色板与字体；发现匿名态与登录态一致展示封面；私人手记进入独立大纸面编辑视图。

### 7.2 管理台 `/admin/*` 排版规范（清冷工具风）

- **外壳（`AdminShell.vue`）**：清晰的品牌名、单行可换行导航栏与当前页选中指示，右侧账号角色与退出动作对齐，移动端无横向溢出；
- **运行看板（`AdminDashboardView.vue`）**：
  - 保留 `运行看板`、`核心运行概览`、`慢邮时效分布（12–120 小时）` 等既有标题与 `svg rect` 契约（见 `tests/e2e/admin-dashboard.spec.ts`）；
  - 核心指标改为**细分组、`tabular-nums` 严格对齐的 KPI 网格**，去掉大段平铺行与冗余子框；
  - 时效分布升级为标签与条形对齐的细条横向柱状图（克制低饱和深蓝灰与浅底轨道，无重黑边框）；
  - `近 7/14/30 天离线日快照` 升级为**轻量自绘平滑 SVG 趋势面积图**（浅虚线参考线、零外部图表库），可兼顾明细查阅；
  - **小样本隐匿铁律**：样本 `< 5`（`suppressed`）的区间或日期在图表中**显式断层或以灰点/隐匿标签标记，禁止补零或插值伪造曲线**；
- **审核与列表页**：统一 `shared/ui/button`、筛选条间距、队列行高与轻边框，维持既有双栏审核与权限契约不变。

## 8. 禁用清单与位图白名单

禁用项：渐变文字、玻璃拟态、彩色阴影、卡片套描边卡片、彩色底 + 彩色字、`#id` 选择器、`!important`（`reduced-motion` 除外）、动效承担唯一状态、无信息量英文编号眉标、虚构示例故事或指标。

图标来源仅限两处：产品自绘 SVG（邮票 / 邮戳 / 头像 / 编辑器工具 / 共同手帐书封线稿）与 `@lucide/vue`；不引入第二套图标库。

局部视觉豁免：
1. **自托管衬线字体（`LANDING-P1-01`）**：允许 `apps/web/public/fonts/` 存放零外链 OFL 衬线分片（`Cormorant Garamond` 400/400i/600、`Noto Serif SC` 400/600），经 `apps/web/index.html` 静态 `<link>` 独立加载；
2. **共同手帐（`NOTEBOOK-HOME-REDESIGN`）**：`/memories/notebooks/:id` 桌面列宽放宽至 `1200px` 居中，允许实体精装书封与纸面卡片使用柔和落桌投影、书脊柱面渐变高光与圆角（8–12px），配色限定在标准六色与朱红火漆印章内。

位图白名单（仅以下四处，均须守干净留白与零深色渐变遮罩）：
1. 送信人与抵达 8 帧精灵图（`apps/web/src/assets/`）；
2. 6 张核心页画册封面（`apps/web/src/assets/{editorial,post-office}/`）；
3. 官网 5 屏底图及 M1 / M4 像素对齐 3 层分层 WebP（`apps/web/src/assets/landing/` 与 `apps/web/src/assets/landing/layers/`）；
4. 2 枚透明底水彩植物角饰 WebP（`apps/web/src/assets/landing/`，替换手写植物线稿，`aria-hidden="true"`，仅作克制角隅装饰）。

## 9. 与工程约束及盲审的接口

| 约束 | 检查位置 | 现状 |
|---|---|---|
| 入口只 `@import`，分片 ≤300 行；Tailwind 入口由 `main.ts` 引入并单独受控 | `scripts/check-web-css.mjs` | 通过 |
| 单组件 class 不留全局层 | 同上 | 通过（allowlist 已归零） |
| entry ≤160 KB、JS ≤990 KB、CSS 入口 ≤36 KB、CSS 总量 ≤136 KB（单一来源：`scripts/check-web-bundle.mjs`） | `scripts/check-web-bundle.mjs` | 实测见 `tasks/current.md` |
| 禁止 `localStorage` / `sessionStorage` | `tests/architecture/check-boundaries.mjs` | 通过 |
| 视觉基线 | `tests/e2e/visual.spec.ts`、`passages-visual.spec.ts` | `pnpm test:visual` 手动运行、不进 verify |
| 截图盲审闭环 | 零历史代码上下文子 Agent（仅传截图） | 重大视觉改动限 1–2 轮收敛至 ≥9/10 |

样式分层：`shared/styles/index.css` 是自有样式唯一入口，只允许 `@import`；分片为 `tokens.css`、`layout.css`、`components/`、`features/`、`responsive.css`；`shared/styles/tailwind.css` 是 Tailwind 独立入口，由 `main.ts` 在 `index.css` 之前引入，不走分片链。

## 10. 邮局视觉层

邮局专用约束（信封、邮票、邮戳、拆信、写信与 `DeliveryRoute`）见 [design-post-office.md](design-post-office.md)：
- 暖纸白、深蓝灰、暖陶土复用全站 token，鼠尾草绿由 `--sage` / `--sage-ink` / `--sage-soft` 直接引用；
- `tokens.css` 保留的 `[data-surface='post-office']` 可选作用域钩子当前无视图挂载，新增邮局样式直接引用 `--sage*`。

## 11. Tailwind / shadcn-vue 层（渐进迁移中）

- **token 桥接**：`shared/styles/tailwind.css` 用 `@theme inline` 把 `tokens.css` 变量映射为工具类，不另立色板；只引入 theme + utilities 两层，**不引入 preflight**（全局 reset 由 `tokens.css` 承担）；
- **层叠优先级**：既有全局样式与 `<style scoped>` 在层外，优先级高于 utilities 层；迁移组件时须移除对应 scoped 样式；
- **原语**：`shared/ui/button`、`shared/ui/badge` 基于 `cva` + `reka-ui` + `cn()`，`components.json` 记录别名；
- **已迁移**：`SectionCard`、`EmptyState`、`LetterStatusLabel`、信友页、通知页、设置页、邮局首页控件与布局、共同手帐首页与装帧区、`.status-pill` 全部使用点；
- **待/分批迁移**：管理台与审核台 8 个视图的按钮迁至 `shared/ui/button`（`DESIGN-P3-02`）；其余未迁移组件（`PageHeader`、`EnvelopeCard`、`PostageStamp`、`PostalMark`、`UserAvatar`、`DeliveryRoute`、`LetterCardMeta`、`DiscoverNav`）保持现状，不混用覆盖其 scoped 样式。

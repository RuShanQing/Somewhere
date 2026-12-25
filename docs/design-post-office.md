# Somewhere · 邮局视觉规范

> 状态：**已实施**。只定义邮局的视觉语言与样式接口，不改业务规则、接口、DTO、权限与投递算法。上位文档 [design.md](design.md)（全站 v2「速写」）；与业务 Spec 冲突时以 [specs/04-post-office.md](../specs/04-post-office.md) 和 `AGENTS.md` 的产品不变量为准。
>
> 登录后的核心页面共用 [design.md](design.md) 定义的复古外壳。本文件补充信封、拆信、邮路和写信页面的专用约束。

## 1. 范围与作用机制

覆盖 /post-office（三段摘要与附属入口）、/post-office/archive、/post-office/compose、/postcards/:id。不覆盖写信 / 回信流程、后端与投递算法、数据库结构。

1. `apps/web/src/shared/styles/tokens.css` 定义邮局的 `--post-*` 与鼠尾草绿系列，其余语义令牌沿用全站。
2. **当前没有视图挂载** `data-surface="post-office"`。tokens.css 里的该作用域钩子（把 `--ochre` 映射到鼠尾草绿）保留为可选机制，不参与现状；
3. 邮局的鼠尾草绿由 `apps/web/src/shared/ui/PostageStamp.vue`、`apps/web/src/shared/ui/DeliveryRoute.vue`、`apps/web/src/shared/ui/LetterStatusLabel.vue`、`apps/web/src/features/post-office/components/ReceptionStatus.vue`、`apps/web/src/features/post-office/views/ComposeView.vue` 的 scoped 样式**直接引用 `--sage*`**；新样式沿用这一方式，不要假设根节点属性已存在；
4. 新样式只允许出现在 SFC `<style scoped>`；全局层只加 token，不加 class。未采用邮局视觉层的页面取值不变。

### 画册风邮局首页（LANDING-P2-01 更新）

邮局首页与全站 C 端统一使用通透奶油羊皮纸浅色顶栏（古典深蓝墨字 + 香槟金细线），页首 `post-office/venezia.webp` 为以一期 Hero 为星型参考重绘的美好年代水彩与铜版威尼斯运河晨雾底图（左 55% 与上 45% 干净留白，零 `--veil` 渐变遮罩）。羊皮纸底衬托紫罗兰火漆信封与手绘邮路，鼠尾草绿标注在途与选中状态；颜色来自 `apps/web/src/shared/styles/tokens.css` 的 `--post-*`、`--landing-*` 与 `--sage*`，正文与阅读页接入自托管 `--post-serif`。

信封紫罗兰贴花素材沿用既有 `sealed-envelope.webp`（美国国家美术馆公共领域参考 Joris Hoefnagel《Plate 80: Purple and Yellow Viola》）。

## 2. 色板

### 2.1 主色

| Token | 值 | 邮局用途 | 纸底对比度 |
|---|---|---|---|
| `--paper` | `#faf7f0` | 画布 | — |
| `--surface` | `#fffdf7` | 信纸、邮票面、纸件 | — |
| `--indigo` | `#3b4a68` | 标题、正文强调、链接、主按钮、信封墨 | 8.30 |
| `--indigo-deep` | `#32405c` | 主按钮 hover | 9.70 |
| `--red` | `#b2503a` | 邮戳、邮票面值、抵达、拦截 | 4.79 |
| `--sage` | `#6f7f5f` | 结构线、完成态、手画线（图形或 ≥24px 大字） | 4.02 |
| `--sage-ink` | `#566449` | 鼠尾草文字、读数 | 5.92 |
| `--sage-soft` | `rgba(111,127,95,.12)` | 完成态、选中态的底 | 5.18（配 `--sage-ink`） |

阅读页与档案沿用全站三色。首页复古用色见 §1。

### 2.2 墨与线（原样复用）

| Token | 值 | 用途 | 纸底对比度 |
|---|---|---|---|
| `--ink` | `#1e1d19` | 正文、页标题 | 15.77 |
| `--ink-soft` | `#3f3d35` | 次级正文 | 10.17 |
| `--muted` | `#6b6759` | 注、日期说明、页边注 | 5.29 |
| `--line` | `rgba(30,29,25,.13)` | 台账行、纸件内部辅助线 | 装饰 |
| `--line-strong` | `rgba(30,29,25,.3)` | 区块顶线、输入默认描边 | 约 1.9（见 2.4） |

### 2.3 用色规则

1. **深蓝灰**承担「可读的字 + 可点的动作」；一个视图只允许一种蓝。
2. **暖陶土**只表示「已经发生的官方动作」：邮戳、面值、抵达、受限；不做装饰性背景或大段文字。
3. **鼠尾草绿**表示「正在变好 / 已经走完」，不得表示错误或未送达。
4. 同屏非文字强调最多一处；状态优先用文字与形状表达，颜色只是辅助。
5. 不经批准不得引入第五种彩色；渐变文字、彩色阴影、彩色底 + 彩色字一律禁止。
6. 状态不能只靠颜色：在途 / 抵达 / 受限必须同时有文字或印章。

### 2.4 对比度

- 正文与 15px 以下文字 ≥ 4.5:1；≥24px 或 ≥18.66px 粗体可放宽到 3:1。
- 非文字（按钮底、邮戳、图标、焦点环）≥ 3:1：`--indigo` 8.30、`--red` 4.79、`--sage` 4.02 均达标。
- 表中数值按 WCAG 2.1 相对亮度公式对 `--paper` 计算，复算命令见 §10。
- 已知差距：`--line-strong` 的 1px 输入描边约 1.9:1，低于 3:1；属全站既有问题，邮局侧输入描边改用 `--muted`（5.29:1）。

## 3. 字体层级

正文与界面控件使用三个系统字体栈：`--font-sans`（黑体）、`--font-kai`（楷体）、`--font-mono`（等宽，数字与编号一律 `tabular-nums`）；章题与衬线阅读层 `--post-serif` 自 `LANDING-P1-01` 起启用自托管零外链 OFL 衬线分片（`Cormorant Garamond` 与 `Noto Serif SC` 400/600，存放于 `apps/web/public/fonts/`），并保留 `Songti SC` 系统回退。

| 角色 | 字体 | 字号 / 行高 | 字距 | 颜色 |
|---|---|---|---|---|
| 页标题 | sans 600 | `clamp(26px,3vw,38px)` / 1.22 | -0.01em | `--ink` |
| 工作台标题 | sans 600 | 24px / 1.3 | -0.01em | `--ink` |
| 区块标题 | sans 600 | 17px / 1.45 | 0 | `--ink` |
| 条目标题 | sans 600 | 14.5px / 1.5 | 0.01em | `--ink` |
| 界面正文 | sans | 15px / 1.75 | 0 | `--ink` |
| 信件正文 | sans | 16.5px / 1.95 | 0 | `--ink` |
| 注 | kai | 13–13.5px / 1.5–1.75 | 0 | `--muted` |
| 眉题 / 字段名 | sans 500 | 11–11.5px / 1 | 0.14–0.24em | `--muted` |
| 读数 | mono | 11–12px / 1.5 | 0.06em | `--ochre-ink`（邮局内 `--sage-ink`） |
| 编号 / 日期 | mono | 10.5–12px / 1.5 | 0.02–0.06em | `--muted` / `--ink-soft` |
| 印章字 | sans 600 | 2.7cqw / 1 | 0.26em | `--ink` |

规则：中文正文不加字距；行高只有 1.22 / 1.5–1.75 / 1.95 三档；信件正文不两端对齐、不首行缩进、`overflow-wrap: anywhere`；一个视图最多两级标题。

## 4. 间距

7 档，不新增第二套间距 token。

| 档 | 值 | 用途 |
|---|---|---|
| 1 | 4px | 行内图标与文字、印章内边距 |
| 2 | 8px | 标签与值、按钮组 |
| 3 | 12px | 表单控件之间、窄屏纸件内边距 |
| 4 | 16px | 段落之间、字段与提示 |
| 5 | 22px | 纸件内边距、卡片内部节奏 |
| 6 | 30px | 页头之下、区块之间 |
| 7 | 44px | `.section-stack` 三段台账间距 |

2–3px 只做光学对齐，不算档位；不得引入 5/14/18/26 这类新节奏。

## 5. 边框、圆角、阴影与纸件

| 类别 | 规格 |
|---|---|
| 边框 | 1px `--line`（台账行 / 纸件辅助线）、1px `--line-strong`（区块顶线 / 输入描边）、2px `--ink`/`--red`（仅印章外框）、1px dashed（仅撕口 / 确认分隔）；禁止 3px 以上描边、双色描边、用边框做阴影 |
| 圆角 | `--radius-sm` 2px（按钮 / 输入 / 标签）、`--radius-lg` 3px（信纸 / 信封）；上限 3px，齿孔用遮罩打孔 |
| 阴影 | L1 落桌 `inset 0 1px 0 rgba(255,255,255,.9), 0 1px 2px rgba(30,29,25,.06)`；L2 抬起 `0 14px 24px -20px rgba(30,29,25,.45)`；只有物理纸件可用，一个纸件最多两层，不加彩色阴影与发光 |

**信纸**：面 `--surface`，1px `--line-strong` 边，3px 圆角，L1 阴影；书写线 1px `--line`、间隔 32px；内边距 22px（≤640px 时 16px）；正文 16.5px / 1.95、行长 ≤62ch；只允许一层 `feTurbulence` 噪点（≤5%），折痕最多一条，不做卷边 / 撕边 / 投影叠层。

**邮票与邮戳**：实现基线是 `apps/web/src/shared/ui/PostageStamp.vue` 与 `apps/web/src/shared/ui/PostalMark.vue`。邮票比例 64:76，齿孔 8px 网格、r=3.35px、四周 6px 打孔带；面值显式用 `--red`。邮戳直径 23.8cqw、双环、`--red` .86、`mix-blend-mode: multiply`、旋转 -8deg，只在 `DELIVERED` 且有真实时间出现；在途不盖，受限改盖 2px 方框「暂停投递」。邮戳是状态证据，不得为了视觉效果给在途信件盖戳。

**信封**：面 `--surface`、L2 阴影、宽度 ≥360px；封舌用两条 45° 斜线；地址区三行（收件人 / 城市或区县 / 寄件人）；邮票位右上、邮戳位右下；只承载地址级信息，不出现精确住址。

## 6. 交互状态

| 状态 | 表现 | 约束 |
|---|---|---|
| default | 纸面平铺，主按钮深蓝灰底纸字，链接 40% 深蓝灰下划线 | 不用边框 + 阴影双重强调 |
| hover | 链接下划线转 100%；主按钮 `--indigo` → `--indigo-deep`；纸件 L1 → L2 或上移 1px | 只在 `@media (hover: hover)`，不改尺寸与布局 |
| focus-visible | 2px `--indigo` outline、offset 3px；输入聚焦描边转 `--ink` | 键盘必须可见；禁止 `outline: none` 且无替代 |
| active | `translateY(1px)` | 不缩放、不加阴影层数、不改颜色 |
| disabled | `opacity: .45` + `cursor: not-allowed`，同时设 `disabled` / `aria-disabled` | 不用灰字代替禁用，禁用态不发请求 |
| loading | `role="status"` 文案，按钮保持原宽 | 不用彩色脉冲、骨架闪动或假进度 |
| reduced-motion | 全局把 transition / animation 压到 0.01ms | 动画只能承载气氛，不能是唯一状态表达 |

## 7. 层级与动效

- 层级只有三档：0 纸面内容、1 纸件、2 邮戳 / 印章；跳过链接沿用 20。不使用固定顶栏的负 `z-index`；确需浮层用 100。
- 印章压在纸件上靠 DOM 顺序 + `mix-blend-mode`，不靠更大的 `z-index`。
- 已送达且有可读正文时，火漆松开、封舌抬起、信纸抽出，入场只播放一次。进入阅读页即渲染服务端授权的正文；减少动态效果时直接展示信纸。
- **禁止用动效计时决定业务状态**：送达时间只由服务端 `deliverAt` 决定。

## 8. 工程接口

| 约束 | 位置 | 要求 |
|---|---|---|
| 样式入口 | `apps/web/src/shared/styles/index.css` | 只 `@import`；分片 ≤300 行 |
| 全局层 | `apps/web/src/shared/styles/tokens.css` | 只允许 token 与作用域钩子；不新增全局 class |
| 单组件样式 | SFC `<style scoped>` | 不得写入全局层（`pnpm check:web-css` 会失败） |
| 选择器 | 全局与组件 | 禁止 `#id`；`!important` 仅 `apps/web/src/shared/styles/responsive.css` |
| 颜色 | 组件 | 禁止硬编码 hex；SVG 用 `currentColor` 或 `var(--token)` |
| 数据 | 浏览器 | 禁止用 `localStorage` / `sessionStorage` 保存信件正文；正文不进 URL |
| 权限 | 前端 | 视觉不能代替后端权限：在途信件正文不可渲染，不是用 CSS 隐藏 |

## 9. 组件

六个纯展示组件，位于 `apps/web/src/shared/ui/`。只接收 props，不请求 API，不接收正文。

| 组件 | 职责 | 关键 props |
|---|---|---|
| `apps/web/src/shared/ui/EnvelopeCard.vue` | 列表里的一张信封卡片，根节点是 `RouterLink` | `to` / `status` / `title` / `address` / `meta` / `stamp` / `postmark` / `note` / `layout` / `actionLabel` / `ariaLabel` |
| `apps/web/src/shared/ui/PostageStamp.vue` | 齿孔邮票，三种静态主题 | `variant`（`standard`/`airmail`/`night`）/ `denomination` / `unit` / `decorative` |
| `apps/web/src/shared/ui/PostalMark.vue` | 双环邮戳，印城市与真实日期 | `city` / `at`（ISO）/ `decorative` |
| `apps/web/src/shared/ui/LetterStatusLabel.vue` | 状态标签 | `status` / `size` |
| `apps/web/src/shared/ui/LetterCardMeta.vue` | 卡片字段行（`dl`） | `items` / `layout` |
| `apps/web/src/shared/ui/DeliveryRoute.vue` | 邮路：两端城市、寄出 / 预计 / 抵达时间、两节点线路、送信人 | `originCity` / `destinationCity` / `sentAt` / `deliverAt` / `deliveredAt` / `status` / `size` |

状态矩阵：

| 状态 | 邮票 | 邮戳 | 虚线纸边 | 「暂停投递」 |
|---|---|---|---|---|
| `DELIVERED` | 有 | 有 | 否 | 否 |
| `IN_TRANSIT` | 有 | 无 | 否 | 否 |
| `DRAFT` | 无（虚线占位） | 无 | 是 | 否 |
| `RESTRICTED` | 无 | 无 | 否 | 有 |

规则：

1. 邮戳只在 `DELIVERED` 且 邮戳的 at 字段 是合法时间时出现；缺失或非法就不盖章，不编造日期。
2. 草稿即使传入 `stamp` / `postmark` 也不渲染——未寄出的信没有邮资与邮戳。
3. 正文不是 props：卡片只有 `title` / `meta` / `note` 三个文本入口，页面不得把正文塞进 `meta`。
4. 卡片根节点是原生链接：`Tab` 可聚焦、`Enter` 走浏览器默认行为，不手写 `role="button"`。
5. 整张信封是 `aria-hidden` 装饰区；状态、标题、字段、动作组成链接的无障碍名称；受限原因走 `note`。
6. `PostageStamp` 默认装饰，`decorative=false` 时才 `role="img"` 并读面值。
7. 组件不 import `apps/web/src/shared/api`；`pnpm test:architecture` 会拦。

默认信封比例为 320:145，邮票比例为 64:76。首页首封来信使用 `featured` 的带火漆信封，其他来信和草稿使用 `row`。首封来信的贴花为装饰，真实送达邮戳在阅读页和通信档案中展示。

### 9.1 邮路（DeliveryRoute）

| 状态 | 线路 | 终点节点 | 送信人 | 拦截标记 |
|---|---|---|---|---|
| `IN_TRANSIT` | 象征性虚线 | 空心 | `violet_mini_run`，脚底压线 | 无 |
| `DELIVERED` | 鼠尾草绿实线 | `violet_front_happy`，正面 8 帧 | 无 | 无 |
| `RESTRICTED` | 虚线、降低不透明度 | 虚线空心 | 无 | 「暂停投递」 |

1. 线路上只有起点与终点两个节点，**不画中转站**，不出现分拣、转运、路由轨迹。终点在在途 / 受限时是圆点，抵达时由正面抵达动画承担。
2. 状态只读 `status`：`deliverAt` 已过去也不会自动变成「已抵达」，不调用本地钟。
3. 送信人位置按浏览器当前时间相对 `sentAt → deliverAt` 的已用时间百分比定位，夹在 0–98%；超过预计时间仍为 `IN_TRANSIT` 时停在 98%。百分比只用于装饰位置，不改变状态、时间或正文可读性，不输出百分比文字。
4. 城市为 `null` 时显示「未公开的城市」，不回退到猜测值。
5. 紧凑尺寸用短时间 `11.09 20:00`，完整尺寸用 `2026.11.09 20:00`；两者都来自服务端 ISO。
6. 已送达优先显示 `deliveredAt`，没有实际送达时间时退回 `deliverAt`。
7. 不接收正文、`canRead` 或 `canReply`，组件不判断信能否被打开。
8. 在途精灵图 108×156、脚底在帧高 75% 处，轨道线固定在 75%，脚底始终压线。
9. 抵达动画同为 108×156、8 帧 × 120ms（960ms 循环）；`prefers-reduced-motion` 下停在第一帧。

### 9.2 首页附属入口

概览的真实条数随各区域标题展示。页面底部放通信档案、写信灵感和接信状态。灵感只进入写信页，接信设置仍由 /settings 管理。

### 9.3 页面落点

| 页面 | 关键约束 |
|---|---|
| 首页 /post-office | 复古页首，桌面并列新来信和在途邮路，草稿与附属入口在下方。首页请求一次摘要与资料，只为当前选中的在途信请求授权详情。详情失败时保留摘要中的预计时间与原详情入口，并提供重试。 |
| 阅读页 /postcards/:id | `DeliveryRoute`（`size="full"`, `showStatus=false`）→ 信纸 → 时间 → 回信 / 返回共途 / 返回邮局；`readableBody` 只在 `body` 是字符串且非 `RESTRICTED` 时返回；在途收件人详情 404，页面用统一防枚举文案；只有 `canReply === true` 才显示回信按钮 |
| 写信页 /post-office/compose | 左侧编辑区 + 右侧预览；`apps/web/src/features/post-office/components/ComposePreview.vue` 只接收同一个 `body`，不另存草稿；字数 `n / 2000` 超限禁用寄出；保存与寄出分开，确认后发送，用 `Idempotency-Key` 防重复；共途 / 回信收件人由服务端上下文决定 |
| 自动保存 | `apps/web/src/features/post-office/composables/useDraftAutosave.ts`：800ms 防抖、同一草稿单飞、旧响应不覆盖新正文、`pending → saving → saved/error`、首次 `POST` 后续 `PATCH`、失败保留正文并可重试、离开保护；不写浏览器存储 |
| 通信档案 /post-office/archive | 只调用 `GET /postcards/archive`，每页 20 封；`direction` / `month` 筛选，月份换算为半开区间 ISO；复用 `EnvelopeCard`，不含正文；加载 / 空 / 错误 / 加载更多失败都有状态 |

### 9.4 响应式与无障碍

| 宽度 | 首页 | 写信页 | 详情页 |
|---|---|---|---|
| 1440 / 1280 | 新来信、在途双栏，草稿双栏 | 双栏 | 600px 阅读列 |
| 1024 / 768 | 新来信、在途上下排列，草稿双栏 | 单栏 | 收窄的阅读列 |
| 390 | 单栏 | 单栏，预览在编辑之后 | 单列，正文 16.5/1.9 |

- 390px 仍是顶部两行导航（品牌 / 工具 + 四项主导航），不是底部导航。
- 焦点：全局 `:focus-visible` 为 2px `--indigo` 外框；表单不得 `outline: none` 而无替代。
- 点击目标：390px 主内容区所有可见交互元素高度 ≥32px；状态胶囊、接信状态、自动保存都用文字 + 形状，不只靠颜色。
- 图片：邮票 / 邮戳是内联 SVG，装饰时 `aria-hidden`，单独使用时 `role="img"` 带名称；送信人与抵达角色是 `aria-hidden` 轨道里的 CSS 背景。
- 表单控件都有 `label`；DOM 审计无重复 id、无未命名链接 / 按钮 / summary；reduced-motion 下拆信与角色动画变为 `animation-name: none`。

## 10. 复算命令

```bash
node -e "const lum=h=>{const c=h.replace('#','').match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4));return .2126*c[0]+.7152*c[1]+.0722*c[2]};const cr=(a,b)=>{const[x,y]=[lum(a),lum(b)].sort((m,n)=>n-m);return((x+.05)/(y+.05)).toFixed(2)};['#1e1d19','#3f3d35','#6b6759','#3b4a68','#32405c','#b2503a','#6f7f5f','#566449'].forEach(c=>console.log(c,cr(c,'#faf7f0')))"
```

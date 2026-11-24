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

非目标：不改业务语义、接口、DOM 契约、路由、权限与文案；不引入 UI 框架、webfont、图标库；不用盒子和阴影堆层次。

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
| 主按钮 | 靛底、纸字、高 36、圆角 2px、按下下沉 1px |
| 次按钮 | 透明底、`--line-strong` 描边，hover 转墨 |
| 输入 | 2px 圆角、`--line-strong` 描边，focus 转墨；聚焦环 2px `--indigo` |
| 台账行 | `.record-row`：邮局、通知、后台共用同一行高与下线 |
| 状态标签 | `.status-pill` 中性；在途 / 抵达靠 `DeliveryRoute` 与邮戳表达，不加彩色胶囊 |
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

渐变文字、玻璃拟态、彩色阴影、卡片套卡片、彩色底 + 彩色字、图标库、webfont、`#id` 选择器、`!important`（reduced-motion 除外）、用动效承担唯一状态。

位图只允许两处：送信人精灵图与抵达动画精灵图（它们是内容，不是纹理），均在 `apps/web/src/assets/`。

## 9. 与工程约束的接口

| 约束 | 检查位置 | 现状 |
|---|---|---|
| 入口只 `@import`，分片 ≤300 行 | `scripts/check-web-css.mjs` | 通过 |
| 单组件 class 不留全局层 | 同上 | 通过（allowlist 已归零） |
| CSS 总量 ≤80 KB、JS ≤720 KB、entry ≤160 KB | `scripts/check-web-bundle.mjs` | 预算未放宽；实测见 `tasks/current.md` |
| 禁止 `localStorage` / `sessionStorage` | `tests/architecture/check-boundaries.mjs` | 通过 |
| 视觉基线 | `tests/e2e/visual.spec.ts`、`passages-visual.spec.ts` | `pnpm test:visual` 9 个用例 / 12 张图，手动运行、不进 verify |

样式分层：`shared/styles/index.css` 是唯一入口，只允许 `@import`；分片为 `tokens.css`、`layout.css`、`components/`、`features/`、`responsive.css`；全局层只放被两个以上组件使用的选择器，单组件样式写进 SFC `<style scoped>`。

## 10. 邮局视觉层

邮局是第一个带独立配色的模块，完整规范见 [design-post-office.md](design-post-office.md)：

- 暖纸白、深蓝灰、暖陶土复用 `--paper` / `--surface`、`--indigo`、`--red`，只新增鼠尾草绿 `--sage` / `--sage-ink` / `--sage-soft`；
- `tokens.css` 保留了 `[data-surface='post-office']` 作用域钩子（把 `--ochre` / `--ochre-ink` 指向鼠尾草绿），但**当前没有视图挂载该属性**；邮局的绿色实际由 `PostageStamp`、`DeliveryRoute`、`LetterStatusLabel`、`ReceptionStatus`、`ComposeView` 的 scoped 样式直接引用 `--sage*` 系列 token。新增邮局样式沿用这一直接引用方式，不要再假设根节点属性已存在；
- §2 的对比度数值按 WCAG 2.1 相对亮度公式对 `--paper` 复算；`--line-strong` 作输入描边约 1.9:1 低于 3:1，属既有差距，邮局侧改用 `--muted`。

# 当前开发任务 · TASK-024

状态：**DONE（TASK-024 已完成并通过门禁，等待下一任务指令）**

任务名称：**WEB-01 切片：前端失败可恢复与构建体积门禁**

任务类型：P1 工程质量

优先级：P1

变更授权：用户于 2026-11-05 明确同意按推荐顺序执行本任务；TASK-023 已归档到 `tasks/archive/TASK-023.md`。

## 1. 背景与目标

Web 端没有任何全局失败处理：`main.ts` 只创建应用与路由，`router.onError` 与 `app.config.errorHandler` 都未注册。真实后果：

- 发版后用户停留在旧页面，点击懒加载路由会因旧 chunk 404 变成永久白屏；
- 组件渲染异常只进浏览器控制台，用户看不到任何可恢复提示；
- 构建产物没有任何体积阈值，`pnpm verify` 不会因为前端膨胀而失败。

本任务只做「失败可见、可恢复」与体积门禁：

```text
渲染/生命周期未捕获异常 → 结构化日志 + 全页可读错误态 + 一键重新载入
动态 import 失败（旧 chunk 404）→ 整页重载一次，用 URL 参数做一次性标记
未处理的 Promise rejection → 只记日志，不进入错误态
构建产物超过预算 → pnpm verify 失败
```

## 2. 与既有规范的关系

| 来源 | 要求 | 本任务处理 |
|---|---|---|
| `AGENTS.md` §6 | 前端黑盒测试不得调用内部 helper 兜底 | 恢复策略抽成纯函数单测；E2E 仍从页面行为观察 |
| `AGENTS.md` §4 不变量 | 不在浏览器存储保存会话 | 一次性标记走 URL 查询参数，**不使用 localStorage/sessionStorage** |
| `docs/testing.md` §5 门禁 | `pnpm verify` 覆盖 lint/typecheck/build/test | 新增第 10 步 bundle 预算 |
| `docs/architecture.md` §5 Web | 加载/空/错误态与键盘可用 | 错误态补齐，键盘可达 |
| `specs/13` NOTICE-03 | 不泄露私人内容 | 错误态只显示通用文案，不渲染错误对象、堆栈或请求细节 |

## 3. 已确认决策（2026-11-05）

| 编号 | 决策 | 结论 |
|---|---|---|
| R24-D1 | 全局异常 | `app.config.errorHandler` 记录 `info` 与错误到控制台，并把界面切到可读错误态；不上报第三方服务 |
| R24-D2 | 错误态内容 | 只显示「页面出了一点问题」+ 重新载入按钮；不显示堆栈、URL 参数、用户数据 |
| R24-D3 | chunk 恢复 | 命中动态 import 失败特征时整页重载一次；URL 带 `sw-chunk-retry=1` 表示已重试过，再次失败直接进入错误态 |
| R24-D4 | 标记方式 | 只用 URL 查询参数；挂载成功后清除，避免脏 URL 与后续误判；禁止浏览器存储 |
| R24-D5 | Promise rejection | 只 `console.error` 记录，不进入错误态：取消请求等可忽略场景不应该把整页打红 |
| R24-D6 | 体积预算 | entry JS ≤ 160 KB、全部 JS ≤ 400 KB、全部 CSS ≤ 30 KB（当前实测 119.7 / 269.5 / 17.9 KB，忽略 sourcemap，留约 35%–70% 余量） |
| R24-D7 | 不做移动端页头重构 | 实测 390px 下主导航横向滚动、无横向溢出；重构收益低、回归面大 |

## 4. 功能范围

### 4.1 恢复逻辑（`app/chunk-recovery.ts`）

- `CHUNK_RETRY_PARAM = 'sw-chunk-retry'`；
- `isChunkLoadError(error)`：识别 `Failed to fetch dynamically imported module`、`Importing a module script failed`、`ChunkLoadError`、`Loading chunk`、`Unable to preload CSS`，其余错误不匹配；
- `planChunkRetry(href)`：无标记时返回带标记的目标并 `shouldReload=true`；已有标记时返回 `shouldReload=false`；
- `clearChunkRetryFlag()`：应用挂载后删除标记，保留其余查询参数与 hash。

### 4.2 全局装配

- `shared/state/app-health.ts`：只保存布尔状态与报告/重置函数；
- `main.ts`：注册 `app.config.errorHandler` 与 `unhandledrejection` 日志；挂载后清理 chunk 标记；
- `app/router.ts`：`router.onError` 只处理 chunk 失败，其余交给默认行为；
- `App.vue`：`hasFatalError` 为真时渲染全页错误态（`role="alert"`、键盘可达、可重新载入），否则维持现有壳层。

### 4.3 体积门禁

- 新增 `scripts/check-web-bundle.mjs`：读取 `apps/web/dist/assets`，忽略 sourcemap，按 R24-D6 断言；
- `package.json` 增加 `check:web-bundle`；`scripts/verify.mjs` 在 `build` 之后插入该步骤（总步数 9 → 10）；
- 预算失败时输出实际值与阈值，exit 非 0。

### 4.4 测试

- Web 单元：`chunk-recovery.spec.ts`（错误识别、一次性重试、参数保留）、`app-health.spec.ts`（状态切换）；
- E2E：维持既有导航与 390px 用例；不新增无法稳定模拟的 chunk 故障用例；
- 门禁：`pnpm verify` 10 步全部通过；体积超预算的故障注入必须让 `check:web-bundle` 失败。

## 5. 明确不做

- 移动端页头折叠/底部 tab（R24-D7）；
- `main.css` 分层重构（1463 行改造收益低于回归风险，另立任务）；
- 引入 axe / Lighthouse / 视觉回归基线；
- 第三方错误上报、Sentry、日志上传；
- 离线缓存、Service Worker、PWA；
- 任何后端、契约或数据库变更。

## 6. 工作拆分

- [x] `T24-01` 归档 TASK-023，确认决策 R24-D1～D7。
- [x] `T24-02` RED：chunk 恢复与 app-health 单测。
- [x] `T24-03` 恢复模块、全局装配与错误态 UI / 样式。
- [x] `T24-04` 体积门禁脚本与 `pnpm verify` 接入。
- [x] `T24-05` 全量门禁、故障注入、文档同步。

## 7. 验收条件

### AC-01 · 全局错误处理

渲染或生命周期抛错时，控制台出现带前缀的结构化日志，界面显示可读错误态；错误态不含堆栈、请求细节或用户数据；重新载入按钮可用且键盘可达。

### AC-02 · 旧 chunk 恢复

`isChunkLoadError` 只命中动态 import 失败；首次失败整页重载并带一次性标记；带标记再次失败不再重载，进入错误态；挂载成功后标记被清除，其余查询参数与 hash 保持不变。

### AC-03 · 体积门禁

`pnpm check:web-bundle` 在当前产物上 PASS；把预算改小后 FAIL 且 exit 非 0；`pnpm verify` 包含该步骤。

### AC-04 · 回归与门禁

TASK-001～023 既有测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`check:web-bundle`、`pnpm verify` 实际运行 exit 0。

### AC-05 · 文档

`docs/testing.md`（新门禁步骤与实测）、`docs/architecture.md`（Web 失败恢复约定）、`README`、任务卡同步；明确仍不做移动端页头重构与 CSS 分层。

## 8. 开发步骤

1. RED：chunk 恢复与 app-health 单测。
2. 恢复模块、全局装配、错误态 UI 与样式。
3. 体积脚本与 verify 接入。
4. 全量门禁、故障注入与文档同步。

## 9. 执行记录

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-05（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 决策 | R24-D1～D7 按第 3 节执行；R24-D7 依据实测：390px 下主导航横向滚动、无横向溢出，不做页头重构 |
| 代码变更 | 新增 `app/chunk-recovery.ts`（错误识别、一次性重试、标记清理）与 `shared/state/app-health.ts`；`main.ts` 注册 `errorHandler` 与 `unhandledrejection` 日志；`router.ts` 增加 `onError` 恢复；`App.vue` 增加全页错误态与重新载入；`main.css` 增加错误态样式；新增 `scripts/check-web-bundle.mjs`、`check:web-bundle` 脚本与 `verify.mjs` 第 4 步 |
| 新增 / 更新测试 | 后端单元 30 文件 / 192 用例（不变）；Web 单元 16 文件 / 93 用例（新增 2 文件 / 6 条）；集成 22 文件 / 221 用例（不变）；契约 54 条路径（不变）；Playwright 37 用例（不变）；Smoke 31 项（不变） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm check:web-bundle`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；预算故障注入 |
| 通过项 | 全部命令 exit 0；`pnpm verify` 10/10 PASS；证据 `artifacts/verification/TASK-024/verify/2026-11-05T03-31-12-482Z` |
| 未通过 / 阻塞 | 首次 `pnpm verify` 因新文件注释里出现存储关键词，触发 `WEB_NO_SESSION_IN_BROWSER_STORAGE` 架构检查 FAIL；改写注释后通过，规则未放宽 |
| 验收结论 | **DONE · PASS** |

### 9.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 全局错误处理 | `main.ts` 注册 `errorHandler` 与 `unhandledrejection`；`App.vue` 错误态 `role="alert"`、可键盘操作、只显示通用文案 | PASS |
| AC-02 旧 chunk 恢复 | 单测：错误识别 4 条命中 / 4 条不命中；首次失败带 `sw-chunk-retry=1` 并保留原查询与 hash；带标记不再重载；挂载后标记清除 | PASS |
| AC-03 体积门禁 | `pnpm check:web-bundle`：入口 119.7/160 KB、JS 269.5/400 KB、CSS 17.9/30 KB；预算改小后 exit 1；`pnpm verify` 含该步骤 | PASS |
| AC-04 回归与门禁 | 后端单元 192、Web 单元 93、集成 221、契约 54、E2E 37、Smoke 31 全部通过；`pnpm verify` 10/10 PASS | PASS |
| AC-05 文档 | `docs/testing`（第 2/4 节命令表与第 24 节）、`docs/architecture`（Web 失败恢复约定与状态行）、`README`（门禁与进度表）、`specs/00-index`、任务卡同步 | PASS |

补充说明：

- RED：新增 Web 单测先以 `Failed to resolve import` 失败（2 文件 / 6 条），实现后 93/93 通过。
- 故障注入：入口预算临时改为 100 KB 时 `check:web-bundle` exit 1（`artifacts/verification/TASK-024/red/bundle-budget-failure.log`），恢复后 PASS。
- 实现偏差：注释里出现 `localStorage / sessionStorage` 字样也会被架构检查判违规（检查按源码文本匹配），已改写措辞而非放宽规则。
- 未覆盖：chunk 失效的浏览器级模拟需要替换构建产物，测试只覆盖纯函数决策逻辑；错误态 UI 由类型检查与手工路径保证，未新增 E2E。

## 10. 下一步

等待新的任务指令。候选：私人内容举报证据流程（需先做最小化与审计设计）、`RESTRICT` 写入口与通用安全处置、共同手帐。未经批准不自动进入下一任务。

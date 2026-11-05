# 当前开发任务 · TASK-026

状态：**进行中（RED → GREEN）**

任务名称：**CSS-01 样式分层骨架、护栏与视觉基线**

任务类型：P1 工程质量

优先级：P1

变更授权：用户于 2026-11-05 确认按「分层 + 护栏 + 基线」方案执行；TASK-025 已归档到 `tasks/archive/TASK-025.md`。

## 1. 背景与目标

`shared/styles/main.css` 已达 1,519 行 / 238 条规则 / 154 个 class，其中 **91 个 class 只被一个组件使用**（占 59%），却全部留在全局层。没有任何机制阻止继续增长。

本任务只做「结构 + 护栏 + 基线」，**不迁移页面样式**（属于 TASK-027）：

```text
main.css → index.css（只 @import） + 12 个分片，拼接顺序与原文逐字节一致
→ 新增 check:web-css 护栏，锁定「单组件 class 不进全局层」的棘轮
→ 新增 8 张视觉基线，供后续按页迁移时比对
```

## 2. 关键约束

| 约束 | 说明 |
|---|---|
| 层叠等价 | 分片按原文件顺序被 `@import`，拼接后与 `main.css` **逐字节相同**（`diff` 验证） |
| 不改选择器 | 本任务禁止改名、禁止合并/拆分规则、禁止调整声明顺序 |
| 视觉等价 | `pnpm test:e2e` 38 用例保持通过；新增 8 张基线在两次运行中稳定 |
| 不引入依赖 | 护栏用 Node 脚本，不新增 stylelint / postcss 等包 |

## 3. 拆分方案（按规则边界切片）

| 文件 | 行数 | 内容 |
|---|---|---|
| `index.css` | 15 | 只 @import，顺序即层叠顺序 |
| `tokens.css` | 89 | `:root` 变量、reset、排版 |
| `layout.css` | 220 | 应用骨架、页面容器 |
| `components/form.css` | 42 | 按钮与表单 |
| `components/feedback.css` | 43 | 错误态、状态条 |
| `features/auth.css` | 220 | 登录/注册/设置 |
| `features/post-office.css` | 218 | 邮局与明信片 |
| `responsive.css` | 91 | 跨模块媒体查询（保留原位） |
| `features/discover.css` | 164 | 故事站与地图入口 |
| `features/story.css` | 40 | 故事详情与举报 |
| `features/moderation.css` | 82 | 审核台与举报台队列 |
| `features/passage.css` | 177 | 共途与邀请 |
| `features/notification.css` | 133 | 通知列表 |

## 4. 护栏规则（`scripts/check-web-css.mjs`）

1. `index.css` 只允许 `@import`；每个分片恰好被引用一次，无孤儿文件、无重复引用；
2. 单个分片 ≤ 300 行；
3. 禁止 `#id` 选择器；`!important` 只允许 `responsive.css`（reduced-motion）；
4. **棘轮**：只被一个 `.vue` 使用的 class 不得留在全局层，现状 91 项写入 `scripts/web-css-allowlist.json`；新增违规失败，allowlist 里过期项同样失败（只减不增）。

## 5. 视觉基线

- `tests/e2e/visual.spec.ts`：4 个公开页（发现、地图、登录、404）× 2 个宽度（390 / 1280）= 8 张；
- Playwright `projects`：`test:e2e` 只跑 `default`，`test:visual` 只跑 `visual`，不进 `pnpm verify`；
- 基线只在生成它的机器与 Chrome 版本上有效，文档注明。

## 6. 明确不做

- 把页面样式迁进 SFC `<style scoped>`（TASK-027）；
- class 改名、BEM 化、设计 token 增删；
- 引入 UI 框架、CSS-in-JS、Tailwind、stylelint；
- 改变任何页面视觉与交互；
- 修改后端、契约或数据库。

## 7. 工作拆分

- [x] `T26-01` 归档 TASK-025，确认拆分边界与护栏规则。
- [x] `T26-02` 按规则边界切分，`diff` 验证逐字节一致，入口改为 `index.css`。
- [x] `T26-03` `check-web-css` 脚本、allowlist 基线与 `pnpm verify` 接入。
- [x] `T26-04` 视觉基线与 `test:visual` 项目隔离。
- [x] `T26-05` 全量门禁、文档同步与提交。

## 8. 验收条件

### AC-01 · 结构等价

12 个分片按 `index.css` 顺序拼接后与拆分前 `main.css` 逐字节相同；`main.ts` 只引入 `index.css`；最大分片 ≤ 300 行。

### AC-02 · 护栏生效

`pnpm check:web-css` PASS；故意在全局层新增一个单组件 class → FAIL；从 allowlist 删一项 → FAIL（棘轮回压）；超过 300 行 → FAIL。

### AC-03 · 视觉与行为不变

`pnpm test:e2e` 38 用例通过；`pnpm test:visual` 8 张基线连续两次通过。

### AC-04 · 门禁

`pnpm lint`、`typecheck`、`build`、`check:web-bundle`、`check:web-css`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify`（11 步）exit 0。

### AC-05 · 文档

`docs/architecture.md` 样式分层约定、`docs/testing.md` §26 与新命令、`README` 门禁与进度表、任务卡同步。

## 9. 执行记录

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-05（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；Playwright 1.64.1 + 本机 Chrome |
| 代码变更 | `main.css`（1,519 行）拆为 `index.css` + 12 个分片；`main.ts` 改引 `index.css`；新增 `scripts/check-web-css.mjs`、`scripts/web-css-allowlist.json`（91 项）、`tests/e2e/visual.spec.ts` 与 8 张基线；Playwright 增加 `default` / `visual` 两个 project；`package.json` 增加 `check:web-css`、`test:visual`，`test:e2e` 限定 `--project=default`；`verify.mjs` 增加第 5 步 |
| 等价性验证 | `cat` 12 个分片后与拆分前 `main.css` `diff` 为空（逐字节一致） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm check:web-bundle`、`pnpm check:web-css`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:visual`（两次）、`pnpm test:smoke`、`pnpm verify`；护栏故障注入 |
| 通过项 | 全部命令 exit 0；`pnpm verify` 11/11 PASS；视觉 8/8 连续两次通过；证据 `artifacts/verification/TASK-026/verify/2026-11-05T05-34-33-026Z` |
| 未通过 / 阻塞 | 无。过程中发现 `wc -l` 因末行无换行少算 13 行，按真实行数 1,519 重新切分并用 `diff` 确认 |
| 验收结论 | **DONE · PASS** |

### 9.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 结构等价 | 12 个分片拼接后与拆分前逐字节相同；最大分片 220 行；`main.ts` 只引用 `index.css` | PASS |
| AC-02 护栏生效 | 新增 `.css-guard-probe` → exit 1（`red/css-single-use-probe.log`）；删 allowlist 一项 → exit 1（`red/css-ratchet-probe.log`）；恢复后 PASS | PASS |
| AC-03 视觉与行为不变 | `pnpm test:e2e` 38/38；`pnpm test:visual` 8/8 连续两次 | PASS |
| AC-04 门禁 | `pnpm verify` 11/11 PASS、exit 0 | PASS |
| AC-05 文档 | `docs/architecture` 样式分层约定与状态行、`docs/testing` §26 与命令表、`README`、`specs/00-index`、任务卡 | PASS |

补充说明：

- 护栏的棘轮语义：allowlist 只减不增；若某个 class 不再单组件使用（例如被迁走或删除），脚本会因「allowlist 过期」失败，强制同步收缩。
- 视觉基线排除在 `pnpm verify` 之外，文件名带 `-visual-darwin`，只在生成它的机器与 Chrome 版本上有效。
- 本轮**没有**迁移任何页面样式：91 个单组件 class 仍留在 `features/` 分片中，等 TASK-027 逐页搬进 SFC。

## 10. 下一步

TASK-027：按页面把单组件 class 迁入 `<style scoped>`（建议顺序：AppHeader/App → settings → 邮局 → 通知/后台 → 发现 → 共途/纪念册），每搬一页从 allowlist 删对应项，靠视觉基线比对。未获批准不自动进入。

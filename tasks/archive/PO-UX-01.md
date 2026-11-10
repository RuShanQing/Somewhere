# 当前开发任务 · PO-UX-01

状态：**DONE · PASS**（等待用户确认后进入 PO-UX-02）

任务名称：**邮局设计基础规范**

任务类型：P1 设计基础

变更授权：用户 2026-11-09 指定按 PO-UX-01 → PO-UX-12 顺序执行，每轮只做一个任务；TASK-027 已归档到 `tasks/archive/TASK-027.md`。

## 1. 目标

为邮局建立独立的视觉层，只做 token 与规范，不做页面：

```text
现有 4 色里 3 色已有 token（纸白 / 深蓝灰 / 暖陶土）
→ 只新增鼠尾草绿一支
→ 用 [data-surface='post-office'] 作用域把赭色记号换到鼠尾草绿
→ 字体、间距、边框、圆角、阴影、纸件、交互状态写成可核对的规范
```

## 2. 范围

| 类型 | 文件 |
|---|---|
| 修改 | `apps/web/src/shared/styles/tokens.css`：新增 `--sage` / `--sage-ink` / `--sage-soft` 与邮局作用域钩子 |
| 新增 | `docs/design-post-office.md`：邮局视觉规范（色板、字级、间距、边框/圆角/阴影、信纸/邮票/邮戳/信封、状态、工程接口、差距） |
| 修改 | `docs/design.md`：§1 对比度按公式复算修正；新增 §12 指向邮局视觉层 |
| 修改 | `specs/04-post-office.md`：新增 POSTOFFICE-07（视觉层，不改变业务规则） |

不做：三个邮局视图、共享组件、API/DTO/数据库、投递算法、权限、路由、文案。

## 3. 关键决策

| 决策 | 理由 |
|---|---|
| 不新立 `--po-*` 全量命名空间 | 四种主色里三种已有 token，再定义一遍就是第二套事实源 |
| 只新增 `--sage` / `--sage-ink` / `--sage-soft` | 鼠尾草绿是唯一缺失的色相；其余复用 `--paper`/`--surface`、`--indigo`、`--red` |
| `[data-surface='post-office']` 重映射 `--ochre` / `--ochre-ink` | 共享组件（`PageHeader` 手画线、计数、链接下划线）自动换色，不必逐页覆盖 |
| 本任务不挂载作用域 | 只定义接口，保证零视觉变化；挂载留给 PO-UX-02 |
| 不新增间距/字级/阴影 token | CSS 构建后 30,510 B / 30,720 B，余量 210 B；规范用数值约束，不加字节 |

## 4. 验收与证据

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 token 有明确用途 | `tokens.css` 注释 + `design-post-office.md` §1 用途/对比度表 | PASS |
| AC-02 颜色对比符合可访问性 | 按 WCAG 2.1 相对亮度对 `--paper` 复算：ink 15.77、ink-soft 10.17、muted 5.29、indigo 8.30、red 4.79、sage 4.02（图形/大字）、sage-ink 5.92；`--line-strong` 输入描边 1.9 列为既有差距 | PASS（文字全达 AA；描边差距已记录） |
| AC-03 不破坏现有全站样式 | 只新增声明、未改既有声明；作用域未挂载；视觉基线 8/8 | PASS |
| AC-04 `pnpm check:web-css` | 三条 PASS，exit 0 | PASS |
| AC-05 输出规范与文件清单 | `docs/design-post-office.md` + 本轮报告 | PASS |

## 5. 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm check:web-css` | PASS（入口只 import / 无孤儿 / 单组件 class 0 项） |
| `pnpm --filter @somewhere/web build` | PASS（`vue-tsc` + `vite build`，913ms） |
| `pnpm check:web-bundle` | PASS（entry 122.8/160、JS 284.5/400、CSS 29.8/30 KB） |
| 视觉基线（`visual` project，8 张） | 8/8 PASS |
| `pnpm lint` | PASS（exit 0） |

未运行：

- `pnpm verify`、`pnpm test:e2e`、`test:unit`、`test:integration`：本任务无 TS、接口、DTO、数据库改动；且 4301/5273 被遗留 E2E 服务占用，全量 E2E 需要独占端口。
- 视觉基线复用了已在监听的本仓库服务（原配置 `reuseExistingServer:false` 会直接报端口占用），临时配置跑完即删，测试内容与基线未改。

## 6. 风险与遗留

1. CSS 预算只剩约 210 B；PO-UX-02 起新增样式前必须先删等价值，或获批拆分单页样式。
2. `--line-strong` 作输入描边约 1.9:1，低于 3:1（全站既有）；邮局侧改用 `--muted`。
3. 邮局没有视觉基线（`visual.spec.ts` 只覆盖 discover / map / login / not-found）。
4. `PostcardSurface.vue` 的 SVG 仍是硬编码色，作用域挂载后不会跟随 token；已列入迁移清单。

## 7. 下一步

等待确认。确认后执行 PO-UX-02（邮局双栏工作台布局），并挂载 `data-surface="post-office"`。

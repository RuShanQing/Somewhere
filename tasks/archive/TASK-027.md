# 当前开发任务 · TASK-027

状态：**进行中（RED → GREEN）**

任务名称：**CSS-02 把单组件样式迁入 SFC `<style scoped>`**

任务类型：P1 工程质量

优先级：P1

变更授权：TASK-026 完成后用户确认继续执行样式迁移；TASK-026 已归档到 `tasks/archive/TASK-026.md`。

## 1. 背景与目标

TASK-026 建好了分层骨架与棘轮护栏，但 91 个「只被一个组件使用」的 class 仍留在全局层（`features/*.css`、`layout.css`）。本任务把它们按组件搬进对应 SFC 的 `<style scoped>`，让 allowlist 清零。

```text
91 个单组件 class
→ 按“首个 class 属于目标组件”整块搬迁到该组件 <style scoped>
→ 组合选择器（.a, .b）先拆分再搬，避免把别人样式带走
→ allowlist 逐步收缩到 0
→ 视觉基线 + E2E 证明视觉与行为不变
```

## 2. 搬迁规则

| 规则 | 说明 |
|---|---|
| 整块搬迁 | 规则的选择器首个 class 属于目标组件时，整块（含其 `@media` 内的部分）搬走 |
| 组合选择器先拆 | `.admin-user-list, .admin-change-list` 等先拆成两条独立规则，再分别归位 |
| 共享 class 不动 | `.status-pill`、`.field-hint`、`.letter-times`、`.form-field` 等跨组件 class 继续留在全局 |
| 不改声明 | 只搬家，不改属性值、不改选择器、不合并规则 |
| 搬完即验 | 每批迁移后跑 `check:web-css`；全部完成后跑视觉基线与 E2E |

## 3. 迁移清单（按组件）

| 组件 | 搬迁 class 数 |
|---|---|
| `SettingsView` | 7（`settings-form`、`reception-fieldset`、`radio-*`、`blocked-user-*`） |
| `AdminUsersView` | 6（`admin-user-*`） |
| `NotificationsView` | 6（`notification-list/item/main/title/note/more`） |
| `PostcardDetailView` | 6（`letter-card/meta/route/body/afterword`、`detail-actions`） |
| `MapView` | 5（`city-memory-*`） |
| `PostOfficeView` | 5（`delivery-*`） |
| `RoleChangesView` | 4（`admin-change-*`） |
| `DiscoverNav` | 3（`discover-nav*`） |
| `MemoriesView` | 3（`memory-body/form/list`） |
| `PassageDetailView` | 3（`passage-detail-card/facts/actions`） |
| `PageHeader`（共享组件） | 3（`page-header/eyebrow/description`） |
| `AppHeader` / `App.vue` | 4（`notification-entry/dot`、`auth-shell/auth-main`） |
| `AuthPageShell` / `RegisterView` / `NotFoundView` | 5（`auth-brand/footer/actions`、`form-check`） |
| `PassagesView` / `InvitationSection` | 4（`passage-badges/consent-badge`、`invitation-group/error`） |
| `SectionCard` / `EmptyState` | 3（`badge`、`section-description`、`empty-hint`） |
| `MapCityView` / `StoryWriteView` / `ReportsView` | 3（`map-city-actions`、`status-banner`、`evidence-excerpt`） |

## 4. 明确不做

- 修改任何声明值或选择器命名；
- 迁移共享 class（`status-pill` 等）；
- 引入 CSS Modules、Tailwind、stylelint；
- 调整页面结构与交互；
- 后端、契约、数据库变更。

## 5. 工作拆分

- [x] `T27-01` 归档 TASK-026，确认搬迁规则与清单。
- [x] `T27-02` 预拆分组合选择器（admin-user/admin-change、passage-status/consent）。
- [x] `T27-03` 按组件迁移 91 个 class，allowlist 收缩到 0。
- [x] `T27-04` 修复 `navigation.spec.ts` 的挂载竞态（Tab 前等待首屏标题）。
- [x] `T27-05` 全量门禁、文档同步与提交。

## 6. 验收条件

### AC-01 · 归属清零

`scripts/web-css-allowlist.json` 为空数组；`pnpm check:web-css` PASS；全局定义 class 从 154 降到 63；全局 CSS 从 1,519 行降到 680 行左右。

### AC-02 · 视觉不变

`pnpm test:visual` 8 张基线通过；人工抽查后台与通知页截图，布局、侧栏、徽标、卡片与迁移前一致。

### AC-03 · 行为不变

`pnpm test:e2e` 38 用例通过；`navigation.spec.ts` 的键盘断言保留，只在按键前补「等待首屏挂载」。

### AC-04 · 门禁

`pnpm lint`、`typecheck`、`build`、`check:web-bundle`、`check:web-css`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify`（11 步）exit 0。

### AC-05 · 文档

`docs/architecture.md` 的样式分层约定、`docs/testing.md` §27、`README` 进度表、任务卡同步。

## 7. 执行记录

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-05（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；Playwright 1.64.1 + 本机 Chrome |
| 结果 | allowlist 91 → 0；全局定义 class 154 → 63；全局 CSS 1,519 → 约 680 行；单分片最大 117 行 |
| 代码变更 | 23 个 SFC 新增/追加 `<style scoped>`；`features/notification.css` 清空后删除并同步入口；三个组合选择器预拆分；`navigation.spec.ts` 补「等待首屏挂载」 |
| 实际运行命令 | `pnpm check:web-css`、`pnpm test:visual`（两次）、`pnpm test:e2e`（两次）、`pnpm verify` |
| 通过项 | `pnpm verify` 11/11 PASS；视觉 8/8；E2E 38/38；证据 `artifacts/verification/TASK-027/verify/2026-11-05T06-21-15-148Z` |
| 未通过 / 阻塞 | 过程中 `navigation.spec.ts` 出现一次失败：SPA 首屏未挂载就按 Tab，焦点落在 body；补等待后稳定通过，断言未放宽 |
| 验收结论 | **DONE · PASS** |

### 7.1 验收证据

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 归属清零 | `web-css-allowlist.json` 为 `[]`，`check:web-css` PASS；全局 class 63、全局 CSS ~680 行 | PASS |
| AC-02 视觉不变 | `test:visual` 8/8；人工抽查 `admin-users.png`、`notification-list.png` 与迁移前一致 | PASS |
| AC-03 行为不变 | `test:e2e` 38/38；键盘用例只增加挂载等待 | PASS |
| AC-04 门禁 | `pnpm verify` 11/11 PASS | PASS |
| AC-05 文档 | `docs/architecture` 样式约定与状态行、`docs/testing` §27、`README`、`specs/00-index`、任务卡 | PASS |

补充说明：

- 迁移中一度丢失 `notification-entry` / `notification-dot` 两条规则（脚本先改 CSS 后写 SFC，写入被已有 style 块拦下）；已从 Git 历史恢复并补进 `AppHeader.vue`，视觉与截图确认恢复正常。
- 迁移只搬规则，未改任何声明；`@media` 内与目标 class 相关的块随组件一并搬走。

## 8. 下一步

样式技术债收口。建议候选：共同手帐（P1）、双城日记/共途举报、用户级 `RESTRICT` 与通用安全处置。未获批准不自动进入。

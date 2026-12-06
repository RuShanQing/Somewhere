# ADR 0015 · 单仓双壳与前后台认证域四重物理隔离

- 状态：已批准；核心底座已随 `tasks/roles-p0/02` 落地（2026-12-04），能力限制单与审计中心待后续票据
- 关联：`specs/15-roles-and-permissions.md`（ROLE-02～ROLE-08）、`specs/02-auth.md`、`specs/12-safety-and-moderation.md`、`AGENTS.md` §4.11、`docs/architecture.md` §8 / §13、ADR 0016
- 规范依据：`docs/proposal_roles_final.md`（业务口径基准，`A-01`）、`docs/roles_dev_spec.md`（首部规范同步提示、第三章 §1、`U-01` / `A-01` / `A-05`）

## 1. 背景

当前代码为旧单表角色模型（本文写作时的代码事实）：

- `apps/api/prisma/schema.prisma` 中 `users.role: UserRole`（`USER | ADMIN`），权限按 `ADMIN ⊇ USER` 蕴含（`apps/api/src/common/http/role-permissions.ts`）；
- 前后台共用不透明数据库会话 Cookie（默认 `sw_session`，`apps/api/src/config/app-config.ts`）与 `SessionGuard`（`apps/api/src/modules/auth/guards/session.guard.ts`）+ `RolesGuard`（`apps/api/src/common/http/roles.guard.ts`）；
- 存在前后台角色互转端点 `PATCH /api/v1/admin/users/:id/role` 与 `role_changes` 审计（`RoleService` / `RoleRepository`），以及非生产脚本 `apps/api/scripts/grant-role.mjs`；
- 前端单壳 `apps/web/src/App.vue` + 单状态仓库 `apps/web/src/shared/stores/auth.ts`，管理员登录后仍进入 C 端导航；
- 历史上前台 `MODERATOR` / `CURATOR` 角色反复增删（2026-11-01 引入、2026-11-05 / 2026-12-02 移除），暴露单枚举模型承载后台细分职责的脆弱性。

该模型的结构性问题：管理员是普通用户的超集，可以投稿、寄信并成为涉案当事方，存在「自审自处」与自我解禁风险；前后台会话与状态串用；角色互转使权限边界依赖流程纪律而非结构隔离。

## 2. 决策

采用「单仓双壳 + 四重物理隔离」：保持单套 Vue 3 工程与单套 NestJS 部署（单人可维护），在四个维度物理隔离前后台认证域。

### 2.1 四重物理隔离

| 维度 | C 端 | 管理台 |
|---|---|---|
| 数据表 | `users`（移除 `role` 字段） | `admins`（新增，`role: SUPER_ADMIN \| CONTENT_MODERATOR`） |
| JWT Secret | `USER_JWT_SECRET` | `ADMIN_JWT_SECRET` |
| HttpOnly Cookie | `user_token` | `admin_token` |
| 鉴权守卫 | `UserAuthGuard`（及可选 `OptionalUserAuthGuard`） | `AdminAuthGuard` + `AdminRolesGuard`（`@AdminRoles(...)`） |

互斥规则：所有 `/api/v1/admin/*` 端点强制 `AdminAuthGuard`，拒绝任何 `user_token`；所有 C 端社交写接口与 `/api/v1/auth/me` 拒绝任何 `admin_token`。**不提供前后台角色互转端点**（旧 `PATCH /api/v1/admin/users/:id/role` 移除）；管理员账号只能由 `SUPER_ADMIN` 在独立账号池内创建，两池不做身份关联。

### 2.2 单仓双壳与双 Store

`apps/web/src/App.vue` 拆分为 `ClientShell`（`/*`）与 `AdminShell`（`/admin/*`，路由懒加载分包）；`apps/web/src/shared/stores/auth.ts` 拆分为 `useUserAuthStore` 与 `useAdminAuthStore`。管理台经独立登录页 `/admin/login` 认证，跳过 C 端 `/onboarding`。

### 2.3 管理员细分角色与不可协商边界

- `SUPER_ADMIN`：全部后台治理能力 + 管理员账号池维护（创建 / 启停 / 调整细分角色）；`CONTENT_MODERATOR`：故事审核、举报裁决、用户脱敏治理与能力限制单等，**不可**维护账号池（403）。
- **禁止参与前台社交**：管理员无前台个人名片，无寄收信 / 共途 / 信友 / 纪念册能力，仅可按访客态只读公共广场；账号池物理隔离使自审自处从结构上不可能。
- **不构成私人内容直通权限**：不得查看他人邮箱（明文、掩码、哈希或域名），不得无条件读取私人明信片、共同日记、私人手记、共同手帐或隐藏附页；举报证据读取仍是独立、最小、受审计的流程（单条按举报 ID 打开、300 字冻结摘要、30 天时效、只追加查阅日志）。
- 禁止停用 / 降级自身，禁止停用 / 降级最后一名活跃 `SUPER_ADMIN`（事务内锁定计数）。
- 前台用户治理不再走角色降级，改用不可篡改能力限制单 `AccountRestrictionOrder`（`POSTING_RESTRICTED | INVITE_RESTRICTED | LOGIN_SUSPENDED`，正交叠加、期满自动恢复、留痕提前解除）。

### 2.4 审计

角色 / 权限变更与全部后台敏感写操作必须同事务写只追加审计：管理员账号维护（`AdminAccountAuditLog`）、能力限制单、故事审核（`StoryReviewAction`）、证据查阅（`ReportEvidenceAccess`，脱敏防反推举报链）、世界来信上下架（`LiteratureAuditRecord`）、词表变更（`PlatformTaxonomyAudit`），统一经六类只读审计检索端点查询（`docs/roles_dev_spec.md` `A-05`）。

## 3. 被否掉的选项

| 选项 | 为什么不用 |
|---|---|
| 保留单表 `User.role` + 权限蕴含，仅收紧 `RolesGuard` | 管理员仍是普通用户超集，自审自处与角色互转风险靠纪律而非结构约束 |
| 通用 RBAC / `user_roles` 多角色表 | 单人维护成本过高，且重新打开「一人前后台双身份」的口子 |
| 管理台独立仓库 / 独立部署 | 违背单仓单人可持续维护原则；双壳懒加载已满足视图与状态隔离 |
| `admins` 表外键关联 `users` 行 | 重新引入两池身份关联，破坏物理隔离与「管理员无前台能力」的结构性保证 |
| 恢复前台 `MODERATOR` / `CURATOR` | 后台细分职责应由 `admins` 池内 `CONTENT_MODERATOR` 承担，与前台角色无关 |

## 4. 受影响 Spec、迁移与回滚

- 受影响规范：`specs/15-roles-and-permissions.md`（已按本决策同步为目标基线）、`specs/02-auth.md`（C 端认证域，随 `roles-p0/02` / `04` 对齐）、`AGENTS.md` §4.11、`docs/architecture.md` §4 / §5 / §8 / §13。
- 迁移顺序（每步独立票据 + RED 测试，见 `docs/roles_dev_spec.md` 第三章 §1）：`admins` 分表与独立认证域 → 双壳与双 Store → 互斥守卫切换 → 能力限制单与账号池维护 → 审计中心 → 清理 `users.role`、`role_changes`、`RoleService` / `RoleRepository`、角色互转端点与 `grant-role.mjs`（替换为管理员初始化脚本）。
- 迁移期间旧单表实现继续按旧口径运行；规范中的目标口径不代表已具备能力。删除 `users.role` 属破坏性迁移，须单独批准并保留现有 `ADMIN` 账号向 `admins` 池的人工迁移方案；此前不做任何破坏性变更。
- 回滚：`admins` 表与双 Secret / Cookie / 守卫均为增量，切换票据失败可回退旧 `SessionGuard` 路径；清理旧字段的收尾票据在全部验收通过前不执行。

## 5. 验证

- 目标基线验收清单：`specs/15-roles-and-permissions.md` ROLE-AC-01～07（认证域互斥、管理员无前台社交、细分角色边界、账号池维护安全、能力限制单、私人内容与邮箱边界、回归门禁）。
- 每张迁移票据按 `docs/testing.md` 跑受影响旧测试 + 新测试与 `pnpm verify`；本 ADR 为纯文档决策记录，未运行应用测试。
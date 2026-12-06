# 02: 单仓双壳与前后台认证域四重物理隔离

**What to build:** 落地 `U-01` 与 `A-01` 的核心底座重构：在数据库拆分前台 `users` 与后台 `admins`（`SUPER_ADMIN | CONTENT_MODERATOR`，含 `admin_account_audit_logs`）并移除旧 `User.role`；将不透明 `sw_session` 升级为前后台独立秘钥签名 JWT + HttpOnly Cookie（`user_token` / `admin_token`）与互斥守卫（`UserAuthGuard` / `AdminAuthGuard` + `AdminRolesGuard`），保证 C 端登录单会话顶替失效与跨端凭据硬拒绝；新增独立管理台认证与仅 `SUPER_ADMIN` 可管的管理员账号池，清理旧单表 `RoleService` / `grant-role.mjs`；前端将 `App.vue` 与认证 Store 物理拆分为 `ClientShell`（`/*`）与懒加载 `AdminShell`（`/admin/*`），新增 `/admin/login` 与管理员池页面。

**Blocked by:** 01: 前置架构规范与四重隔离 ADR 同步

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-01`、`A-01` 第三章 §1）
- [x] 数据模型与无损迁移：新增 `admins`、`admin_account_audit_logs` 表及会话 `jti` 吊销校验字段；从 `users` 移除旧 `role` 字段及旧 `RoleChange` 外键关联，清理旧单表 `RoleService` / `RoleRepository` / `apps/api/scripts/grant-role.mjs` 并提供新管理员初始化脚本；`pnpm verify:migrations` 重放通过且保留两条手写 partial unique index
- [x] 双认证域与互斥守卫：落地 `USER_JWT_SECRET` / `user_token` / `UserAuthGuard` 与 `ADMIN_JWT_SECRET` / `admin_token` / `AdminAuthGuard` / `AdminRolesGuard`；C 端全接口切至 `UserAuthGuard`、全后台接口切至 `AdminAuthGuard`；C 端重复登录事务吊销旧会话 `jti`（`> 0` 时写 `ACCOUNT_SECURITY` 通知）；`user_token` 访问 `/api/v1/admin/*` 与 `admin_token` 访问 C 端接口均被拒绝（`401`/`403`）
- [x] 独立管理员账号池：`AdminAuthController`（`/api/v1/admin/auth/*`）与 `AdminAccountsController`（`GET/POST /api/v1/admin/accounts`、`PATCH /api/v1/admin/accounts/:id`，限 `SUPER_ADMIN`；`CONTENT_MODERATOR` 访问返回 `403`）；硬禁止停用/降级自身或最后一名活跃 `SUPER_ADMIN`，所有变更写入 `admin_account_audit_logs`；移除旧 `PATCH /api/v1/admin/users/:id/role`
- [x] 前端单仓双壳：拆分 `App.vue` 为 `ClientShell` 与懒加载 `AdminShell`，拆分 `useUserAuthStore` 与 `useAdminAuthStore`；新增 `/admin/login` 与 `/admin/accounts`（`AdminAccountsView.vue`），管理员登录跳过 C 端 `/onboarding`；`1440×900` 与 `390×844` 无横向溢出且键盘可达
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=PASS3-03B E2E_TASK=PASS3-03B pnpm verify`（已合并验证至当前工作树）11/11 PASS、`pnpm test:architecture` 通过；体积实测 JS `846.1 KB` 经批准后调至 `860 KB` 预算（`scripts/check-web-bundle.mjs`）

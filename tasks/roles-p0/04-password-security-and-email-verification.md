# 04: 自助密码安全管理与邮箱归属核验

**What to build:** 为普通用户（`U-02`）补齐完整自助密码安全与邮箱归属核验闭环：已登录用户在设置页验证当前密码（防定时侧信道比对）后修改新密码，成功后立即吊销其他活动会话并轮换当前会话；未登录用户在登录页通过「忘记密码」申请重置，无论邮箱是否存在均返回脱敏一致响应防止账号枚举，令牌仅服务端保存单向 SHA-256 哈希且具备短有效期与单次消费属性；设置页与验证页支持发送与确认邮箱归属核验（复用 `User.emailVerifiedAt`）。

**Blocked by:** 02: 单仓双壳与前后台认证域四重物理隔离

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-02`）
- [x] 数据模型与迁移：复用 `User.emailVerifiedAt`，新增 `AccountToken` 模型（`id`, `user_id`, `purpose: RESET_PASSWORD | VERIFY_EMAIL`, `token_hash`, `expires_at`, `consumed_at`, `created_at`）；`pnpm verify:migrations` 重放通过
- [x] 后端密码与邮箱核验接口：`AuthController` 扩展 `POST /api/v1/auth/password/change`（`UserAuthGuard`，校验原密码后更新并吊销其余会话/轮换当前会话）、`POST /api/v1/auth/password/forgot`、`POST /api/v1/auth/password/reset`、`POST /api/v1/auth/email/verification/send`、`POST /api/v1/auth/email/verification/confirm`；补充限流规则与可检查内存邮件发送适配器替身；重置接口对已注册与未注册邮箱返回一致 `200/202` 状态，过期或已消费令牌拒绝二次使用
- [x] 前端设置页与认证路由：`SettingsView.vue` 新增「修改密码」与「邮箱验证状态 / 重发验证」区块；`LoginView.vue` 新增「忘记密码」入口；新增懒加载路由 `/auth/forgot-password`、`/auth/reset-password`、`/auth/verify-email`；`1440×900` 与 `390×844` 键盘可达、无横向溢出
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=PASS3-03B E2E_TASK=PASS3-03B pnpm verify`（已合并验证至当前工作树）11/11 PASS、`pnpm test:architecture` 通过；实测 JS `846.1 KB` 经用户批准将预算调至 `860 KB` 后通过

# AUTH · 注册、登录和会话

**优先级：P0** · 归属：AuthModule / Web Auth 页面  
首个实现任务：`tasks/current.md` 的 TASK-001。

> 实现状态（2026-12-24）：注册 / 登录 / 退出、`/auth/me`、Argon2id、HttpOnly 会话 Cookie（`user_token`）、单活动会话、限流、Origin 校验、日志脱敏，以及自助修改密码、忘记/重置密码与邮箱归属核验流程（`U-02` / `ROLES-P0-04`，`account_tokens` 短效单次哈希令牌）均已实现。ROLES-P0-02 起 C 端账号不再携带角色：`users` 表无 `role` 列，管理员为独立 `admins` 账号池与独立认证域（见 AUTH-08 与 [15-roles-and-permissions.md](15-roles-and-permissions.md)）。代码见 `apps/api/src/modules/auth/`、`apps/api/src/modules/admin/` 与 `apps/web/src/features/auth/`。**发信边界**：当前发信层为本地内存替身（`InMemoryMailService`），尚未接入生产 SMTP 邮件服务；**仍未实现**：设备会话管理、账号删除、OAuth（见 AUTH-07）。

## AUTH-01 业务目标

允许成年人创建账号、登录、刷新页面保留会话、主动退出；用户能安全访问自己的私人邮局。注册登录是基础设施，不与任何共途或信友关系绑定。

## AUTH-02 输入、字段与基础规则

- 注册：`email`（正规化并唯一）、`password`（最少 12 字符，支持较长密码）、`nickname`（1–32 可显示字符）、`adultConfirmed=true`。
- 登录：`email + password`；失败提示不得区分“账户不存在”和“密码错误”。
- 邮箱不是公开昵称，不返回给其他用户。
- `users.password_hash` 采用 Argon2id；任何日志、审计或异常不得包含明文密码。
- 首阶段保留 `email_verified_at` 字段；邮箱验证可在公开投递前单独完成。TASK-001 不依赖真实发件服务。
- 不提供手机号、人脸、身份证或第三方 OAuth 作为首阶段必需条件。
- 公开上线前应完善邮件验证和找回密码机制；没有这些能力的演示版本不得宣称适合直接对公众部署。

## AUTH-03 API

| Method | URL | 说明 |
|---|---|---|
| POST | `/api/v1/auth/register` | 创建账户；重复提交不会创建第二个账户 |
| POST | `/api/v1/auth/login` | 创建服务器会话并设置 Cookie |
| POST | `/api/v1/auth/logout` | 撤销当前会话并清理 Cookie |
| GET | `/api/v1/auth/me` | 返回当前用户的最小个人资料或 401 |

成功响应：注册与登录返回 `{ id, nickname, cityId?, emailVerified }`，**不返回 email，也不含任何角色字段**（C 端账号无角色）。`GET /auth/me` 额外返回本人 `email`（未来的本人设置接口同理）。邮箱不返回给其他用户；公开故事响应也不包含角色。所有请求参数经 DTO 验证。

错误示例：
- `VALIDATION_ERROR`（422）；`REGISTRATION_CONFLICT`（409，文案不明确指明邮箱存在）。
- `AUTH_INVALID_CREDENTIALS`（401，统一错误）。
- `AUTH_REQUIRED`（401）；`RATE_LIMITED`（429）。

## AUTH-04 Session 与安全

- C 端会话为 `USER_JWT_SECRET` 签名的 HS256 JWT，仅通过 `HttpOnly` Cookie `user_token` 交给浏览器；数据库 `sessions` 表只存会话 `jti` 与过期时间，每请求校验吊销与过期。管理台使用独立 `ADMIN_JWT_SECRET` 与 Cookie `admin_token`，两域凭据互斥（跨域一律 401）。
- 生产必须 `Secure` + HTTPS，`SameSite=Lax`，明确过期与登出吊销；本机纯 HTTP 可有受控的开发专用配置。
- 写请求具备 CSRF 保护或严格 Origin 校验；不在 localStorage/sessionStorage 放 Session Token。
- 登录成功应旋转会话标识；主动退出使服务端会话无法再次使用。
- 采用**单活动会话**策略：登录成功后创建新会话并撤销该用户其他活动会话，旧设备再访问受保护接口即返回 401。同一账号多设备同时在线不在本阶段范围内。被顶替时服务端给本人写一条 `ACCOUNT_SECURITY` 站内通知（TASK-023），只说明「账号在别处登录」，不记录 IP、设备或地点。
- 会话使用固定有效期（当前 7 天），不做滑动续期；过期后回到匿名状态。
- 对注册/登录 IP + 邮箱维度实施合理限流；不要无界地保存失败密码或个人信息。当前限流为单实例内存实现，部署在反向代理后必须先配置可信代理，避免所有请求共享代理 IP。

## AUTH-05 状态

`ANONYMOUS → AUTHENTICATED → REVOKED/EXPIRED`。刷新页面不得产生新的隐式登录；Session 过期后应回到匿名状态。`emailVerified` 是账户属性，不是新的会话状态。

## AUTH-06 验收（TDD + 独立旁路）

- 新用户注册只生成一条数据库记录、密码存哈希。
- 相同邮箱的不同大小写与空格写法不会创建重复账号。
- 注册与登录响应不包含 email、密码哈希或会话 Token；只有 `/auth/me` 返回本人 email。
- 正确密码登录，刷新后 `/auth/me` 仍为本人；错误密码拒绝。
- 同一账号再次登录成功后，旧会话 Cookie 立即无法访问 `/auth/me`，数据库中该用户只保留一个活动会话。
- 退出后旧会话失效；直接访问私人 API 返回 401。
- 未携带有效凭据的用户无法进入私人业务页面。
- 注册输入、错误次数、邮箱与密码长度符合约定。
- 在前端本地存储、浏览器 URL、后端日志中找不到会话明文或密码。

## AUTH-07 后续与现行边界

自助修改密码、忘记/重置密码与邮箱归属核验已随 `ROLES-P0-04`（`U-02`）实现（`/api/v1/auth/password/{change,forgot,reset}`、`/api/v1/auth/email/verification/{send,confirm}` 与 `account_tokens` 表），但发信适配器当前为本地内存替身（`InMemoryMailService`），公网部署前须接入生产邮件服务。设备会话管理、账号删除与 OAuth 仍未实现。

## AUTH-08 角色与管理权限（ROLES-P0-02 已迁移为独立管理台认证域）

> 历史：本节原描述旧单表模型（`users.role = USER | ADMIN`、`RolesGuard` 权限蕴含、`role:grant` 脚本、`role_changes` 审计），已于 2026-12-04 随 ROLES-P0-02 移除。现行事实以 [15-roles-and-permissions.md](15-roles-and-permissions.md) 与 `docs/adr/0015` 为准。

- C 端 `users` 表无 `role` 列；注册、登录、资料修改与 `/auth/me` 的 DTO 不接受也不返回任何角色字段（客户端提交 `role` 被白名单拒绝，422）。
- 管理员在独立 `admins` 表，角色枚举 `SUPER_ADMIN | CONTENT_MODERATOR`；独立登录入口 `POST /api/v1/admin/auth/login`（Cookie `admin_token`，`ADMIN_JWT_SECRET` 域），与 C 端会话互不吊销。
- 管理员初始化只通过非生产受控脚本：`pnpm --filter @somewhere/api admin:init --email=<虚构账号> --password=<虚构密码> [--role=SUPER_ADMIN|CONTENT_MODERATOR]`；账号池日常维护走 `GET/POST /api/v1/admin/accounts` 与 `PATCH /api/v1/admin/accounts/:id`（仅 `SUPER_ADMIN`），变更同事务写 `admin_account_audit_logs` 审计。
- 故事审核与举报处理接口要求管理台凭据（两种管理员都可）：匿名或 C 端凭据一律 401 `AUTH_REQUIRED`；管理台凭据访问 C 端私人接口同样 401。前端隐藏入口不构成权限控制。
- 角色 / 启停变更每请求回查 `admins` 表，下一次请求立即生效，不依赖重新登录；禁止停用 / 降级自身与最后一名活跃 `SUPER_ADMIN`。
- 现有密码哈希、单活动会话（仅 C 端）、Origin 校验、认证限流和日志脱敏规则不因认证域拆分而改变。

验收：

- 注册请求携带 `role` 不产生管理员账号，且请求被拒绝（422）。
- C 端凭据调用审核 / 账号池接口返回 401；`CONTENT_MODERATOR` 维护账号池返回 403；`SUPER_ADMIN` 可维护。
- `/auth/me` 不返回角色；公开故事响应不含任何角色、邮箱或用户 ID。
- 角色撤销 / 停用后，原管理台 Cookie 下一次请求即失效。
- TASK-001 / TASK-002 的认证、会话轮换、Cookie、限流与日志脱敏测试保持通过。

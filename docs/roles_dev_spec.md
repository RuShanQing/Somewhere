# Somewhere · 角色功能开发对照与技术落地规范（Antigravity 开发专用）

> 本文档与 `docs/proposal_roles_final.md`（最新唯一业务口径基准）保持严格一致的**角色分类**与**功能编号**（`G-01`～`G-04`、`U-01`～`U-20`、`A-01`～`A-07`），对照当前仓库真实架构（Vue 3 + TypeScript + NestJS 11 + PostgreSQL 17 + Prisma 6）盘点现状与增量改造点。
> 遵循 `AGENTS.md` 模块化边界规范：`Controller → Service → Domain → Repository`，跨模块仅调用对方导出的 Reader / Policy / Service，全局接口前缀为 `/api/v1`。
> **架构规范同步状态（2026-12-24 已全部落地）**：最新业务口径确立的“单仓双壳 + 认证域与数据表物理隔离”（C 端 `users` 与后台 `admins` 分表、独立 JWT Secret、独立 Cookie `user_token` / `admin_token`、互斥守卫 `UserAuthGuard` / `AdminAuthGuard`，管理员分设 `SUPER_ADMIN | CONTENT_MODERATOR` 且禁止参与前台社交）及下表全部 31 项功能（`G-01`～`G-04`、`U-01`～`U-20`、`A-01`～`A-07`）均已随 `PASS3-01`～`04b`、`ROLES-P0-01`～`12` 与 `ROLES-P1-01`～`09` 落地；旧单表遗留已清理，对应规范（`AGENTS.md`、`docs/architecture.md`、`specs/15-roles-and-permissions.md`、`docs/adr/0015`、`docs/adr/0016`）已同步。下文各功能卡保留原始改造锚点与最小验收标准作为回归参考。

---

## 一、功能实现追踪总表

| 功能编号 | 所属角色 | 功能名称 | 当前状态 | 优先级 |
| :--- | :--- | :--- | :--- | :--- |
| `G-01` | 未登录访客 | 公共广场内容匿名浏览 | ✅ 已实现 | 核心已落地 |
| `G-02` | 未登录访客 | 受限交互登录引导回跳与内容失效统一降级 | ✅ 已实现（ROLES-P0-05） | P0 核心必补 |
| `G-03` | 未登录访客 | 慢邮距离时效交互试算演示 | ✅ 已实现（ROLES-P1-01） | P1 答辩加分 |
| `G-04` | 未登录访客 | 世界记忆地图与文学档案多维联动导览 | ✅ 已实现（ROLES-P1-02） | P1 答辩加分 |
| `U-01` | 普通用户 | 账号注册、成年确认与单会话登录认证 | ✅ 已实现（ROLES-P0-02） | P0 核心必补 |
| `U-02` | 普通用户 | 自助密码安全管理与邮箱归属核验 | ✅ 已实现（ROLES-P0-04，内存发信替身） | P0 核心必补 |
| `U-03` | 普通用户 | 名片冷启动引导、接信状态控制与几何头像定制 | ✅ 已实现 | 核心已落地 |
| `U-04` | 普通用户 | 邮局概览、草稿自动保存与定向写寄 | ✅ 已实现（ROLES-P0-06） | P0 核心必补 |
| `U-05` | 普通用户 | 城市距离延迟投递、在途状态隔离与共途回信 | ✅ 已实现（PASS3-04B / ROLES-P0-06） | P0 核心必补 |
| `U-06` | 普通用户 | 邮局按月通信档案 | ✅ 已实现（ROLES-P0-06） | P0 核心必补 |
| `U-07` | 普通用户 | 基于统一 pgvector 向量引擎的每日相遇语义推荐 | ✅ 已实现（ROLES-P0-07） | P0 核心必补 |
| `U-08` | 普通用户 | 城市故事创作、驳回原因反馈与个性化语义推荐 | ✅ 已实现（ROLES-P0-08） | P0 核心必补 |
| `U-09` | 普通用户 | 城市故事投稿前本地隐私风险预检 | ✅ 已实现（ROLES-P1-03） | P1 答辩加分 |
| `U-10` | 普通用户 | 世界来信文学阅读与离线静态相似推荐 | ✅ 已实现（ROLES-P1-04） | P1 答辩加分 |
| `U-11` | 普通用户 | 多源共途邀请与首封明信片托管 | ✅ 已实现（PASS3-02 / 03A / 03B） | P0 核心必补 |
| `U-12` | 普通用户 | 共途生命周期控制、旅程时间轴与完成纪念票根 | ✅ 已实现（PASS3-01 / 04B） | P0 核心必补 |
| `U-13` | 普通用户 | 双向信友关系管理 | ✅ 已实现（含 PASS3-03A 直开新程） | 核心已落地 |
| `U-14` | 普通用户 | 双城日记自动错身配对与只读浏览 | ✅ 已实现（含 PASS3-02 / ROLES-P0-06） | 核心已落地 |
| `U-15` | 普通用户 | 私人手记与多媒体记录 | ✅ 已实现 | 核心已落地 |
| `U-16` | 普通用户 | 双人书房（共同手帐）定向发起与协作合册 | ✅ 已实现（ROLES-P0-09） | P0 核心必补 |
| `U-17` | 普通用户 | 隐藏附页到期中性唤醒与合册确认核对清单 | ✅ 已实现（ROLES-P1-05） | P1 答辩加分 |
| `U-18` | 普通用户 | 私人手记与年度书册脱敏静态归档导出 | ✅ 已实现（ROLES-P1-06） | P1 答辩加分 |
| `U-19` | 普通用户 | 异步协作全事件站内通知中心 | ✅ 已实现（PASS3-04A / ROLES-P1-05） | P0 核心必补 |
| `U-20` | 普通用户 | 安全举报、举报状态追踪与双向封锁管理 | ✅ 已实现（ROLES-P0-10） | P0 核心必补 |
| `A-01` | 管理员 | 前台用户脱敏治理、能力限制单管控与独立管理员账号维护 | ✅ 已实现（ROLES-P0-02 / 03） | P0 核心必补 |
| `A-02` | 管理员 | 故事审核队列与已发布故事巡检下架 | ✅ 已实现（ROLES-P0-08） | P0 核心必补 |
| `A-03` | 管理员 | 举报处理与同目标聚合分诊 | ✅ 已实现（P0 ROLES-P0-10；P1 ROLES-P1-07） | P0 核心必补（聚合分诊为 P1） |
| `A-04` | 管理员 | 世界来信公有领域声明式种子库与上下架管控 | ✅ 已实现（ROLES-P0-11） | P0 核心必补 |
| `A-05` | 管理员 | 多维度只读审计日志检索中心 | ✅ 已实现（ROLES-P0-12；词表审计随 ROLES-P1-09 接入） | P0 核心必补 |
| `A-06` | 管理员 | 脱敏运行态势与慢邮时效统计看板 | ✅ 已实现（ROLES-P1-08） | P1 答辩加分 |
| `A-07` | 管理员 | 兴趣话题与语言词表动态配置 | ✅ 已实现（ROLES-P1-09） | P1 答辩加分 |

---

## 二、分功能技术实现对照卡

### （一）未登录访客（`G-01` ～ `G-04`）

#### `G-01` 公共广场内容匿名浏览（✅ 已实现）
- **权限与安全约束**：
  - 允许未登录访客、普通用户与管理员（按访客态只读）匿名访问；前端路由不设 `requiresAuth`；后端公开查询接口不挂载认证守卫。
  - 公开故事、世界记忆地图聚合计数（`DiscoveryService.listCityMemories` 现实时委托 `ApprovedStoryReader.listPublicCitySummaries` 查询，无陈旧缓存）及后续多维联动过滤必须共用 `PUBLIC_STORY_CONDITION`（`reviewStatus = 'APPROVED'`、`publishedAt IS NOT NULL`、`archivedAt IS NULL`、`publicConsentAt IS NOT NULL`），若后续引入缓存则须在故事下架/撤回同事务同步刷新，消除下架瞬间计数差值；世界来信仅返回当前有效的 `LiteraryPublicGrant` 对应版本且校验 `isSafeMarkdownBody`；非公开或不存在资源统一返回 `404`。
  - 严禁返回作者 `email`、真实用户编号（公开故事详情与列表仅返回 `authorNickname` 与解析后的 `authorAvatar`）及精确坐标。
- **代码锚点与改动范围**：
  - 前端路由与视图：`apps/web/src/app/router.ts`（`/discover`、`/discover/stories/:id`、`/discover/map`、`/discover/map/:cityId`、`/discover/literature`、`/discover/literature/archive`、`/discover/literature/:workId`），对应 `DiscoverView.vue`、`StoryDetailView.vue`、`MapView.vue`、`MapCityView.vue`、`LiteratureHomeView.vue`、`LiteratureArchiveView.vue`、`LiteratureDetailView.vue`。
  - 后端控制器与服务：`StoriesController`（`GET /api/v1/stories`、`GET /api/v1/stories/:id`）、`DiscoveryController`（`GET /api/v1/discovery/cities`）、`DiscoveryService`、`ApprovedStoryReader`、`LiteratureIssueController`（`GET /api/v1/literature/issues/current|recent|calendar|:date`）、`LiteraturePublicController`（`GET /api/v1/literature`、`GET /api/v1/literature/:workId`）、`CitiesController`（`GET /api/v1/cities`）、`AvatarController`（`GET /api/v1/avatar/catalog`）。
  - 数据模型：`Story`、`City`、`LiteraryWork`、`LiteraryVersion`、`LiteraryPublicGrant`、`DailyIssue`、`DailyIssueRevision`。
- **最小验收标准（DoD）**：
  1. 未携带会话 Cookie 请求公开故事、城市记忆与已上线世界来信端点均返回 `200`，响应不含 `email`、`centroidLat`/`centroidLon` 或作者 UUID。
  2. 访问 `DRAFT` / `PENDING` / `REJECTED` / `REMOVED` 故事或已下架文学作品时，统一返回 `404`（不区分不存在与无权），且地图对应城市的 `publicStoryCount` 实时同步减少。

#### `G-02` 受限交互登录引导回跳与内容失效统一降级（✅ 已实现 · ROLES-P0-05）
- **权限与安全约束**：
  - 登录跳转参数必须经过 `safeRedirectTarget`（`apps/web/src/app/redirect.ts`）白名单校验，防止开放重定向漏洞。
  - **抗探测强制约束**：不存在、未过审、已撤回与已下架的故事/文学作品，接口必须返回完全一致的 HTTP 状态码（`404`）与响应结构；前端统一降级页必须固定引导返回公共发现首页（`/discover`）或文学档案根目录（`/discover/literature/archive`），严禁依据失效资源的历史城市属性动态生成 `/discover/map/:cityId` 回跳链接，也不得泄露撤回原因、审核状态或作者身份。
- **代码锚点与改动范围**：
  - 锚点：`apps/web/src/app/router.ts`（`beforeEach` 重定向至 `/auth/login?redirect=...`）、`apps/web/src/shared/views/NotFoundView.vue`、`StoryDetailView.vue`、`MapCityView.vue`、`LiteratureDetailView.vue`、`apps/web/src/app/navigation.ts`、`apps/web/src/features/post-office/views/ComposeView.vue`。
  - 已落地（ROLES-P0-05）：已清理 `navigation.ts` 与 `ComposeView.vue` 残留旧文案；`LoginView.vue` 与 `OnboardingView.vue` 支持操作上下文（`intent=invite|report`）回跳；已抽取统一失效降级组件并锁定固定根路径回跳锚点。
- **最小验收标准（DoD）**：
  1. 访客点击公开故事页“登录后邀请”并完成注册 + 名片引导后，自动跳转回原故事详情或直接进入共途邀请页，且不会跳转到外部域名。
  2. 访问已撤回、已下架与随机伪造 UUID 的故事详情接口时，响应状态码与 JSON 结构完全一致；降级页仅提供返回 `/discover` 或 `/discover/literature/archive` 的固定入口。
  3. 全站前端页面与导航文案中不再出现已取消模块或废弃“公开信池”的无效引导字样。

#### `G-03` 慢邮距离时效交互试算演示（✅ 已实现 · ROLES-P1-01）
- **权限与安全约束**：
  - 公开只读能力，不关联任何用户或明信片记录；坐标仅来自服务端静态 `City` 表质心且不向前端明文返回经纬度，仅返回计算后的距离公里数与延迟小时数。
- **代码锚点与改动范围**：
  - 建议前端：在 `apps/web/src/features/discover/` 新增 `DeliveryPreviewCalculator.vue` 组件并在 `DiscoverView.vue` 或独立路由 `/discover/delivery-preview`（`DiscoverNav.vue` 或页首引导入口）挂载；复用 `DeliveryRoute.vue` 展示象征性轨迹。
  - 建议后端：在 `apps/api/src/modules/delivery/` 新增只读接口 `GET /api/v1/delivery/preview?originCityId=...&destinationCityId=...`，内部调用现有 `DeliveryPolicy.plan`（`apps/api/src/modules/delivery/delivery-policy.service.ts`，规则实现于 `domain/distance.ts`）。
  - 数据模型：只读复用 `City`，无需新增表。
- **最小验收标准（DoD）**：
  1. 访客在未登录状态下选择两个城市，可准确得出 `12h`（同城）至 `120h`（远距离）区间内的预计送达时长且不暴露城市经纬度字段。
  2. 传入非法或不存在的 `cityId` 时接口返回 `422` 校验错误。

#### `G-04` 世界记忆地图与文学档案多维联动导览（✅ 已实现（ROLES-P1-02） · P1 答辩加分）
- **权限与安全约束**：
  - 延续 `G-01` 公开数据源隔离规则，仅展示当前 `PUBLIC_STORY_CONDITION` 与有效 `LiteraryPublicGrant` 数据。
- **代码锚点与改动范围**：
  - 建议前端：更新 `apps/web/src/features/discover/views/MapView.vue`、`MapCityView.vue` 与 `StoryDetailView.vue`，增加按主题跳转同主题公开故事或联动跳转至 `/discover/literature/archive?mood=...`（基于 `U-10` 心境/文体筛选）的导览链接。
  - 建议后端：扩展 `DiscoveryController`（`GET /api/v1/discovery/cities`）支持可选 `topic` / `mood` 联合过滤（沿用 `PUBLIC_STORY_CONDITION`）。
- **最小验收标准（DoD）**：
  1. 访客在世界记忆地图页按主题筛选后，仅显示拥有匹配公开故事的城市且故事计数与跳转后的单城列表一致。
  2. 从故事详情可一键跳转至同主题/相似心境的公开文学作品档案列表。

---

### （二）普通用户（`U-01` ～ `U-20`）

#### `U-01` 账号注册、成年确认与单会话登录认证（✅ 已实现 · ROLES-P0-02）
- **权限与安全约束**：
  - 注册/登录由 `AuthRateLimitGuard` 按 IP（注册、登录）与规范化邮箱哈希（登录）限流；全局 `OriginGuard` 校验写请求来源；密码使用 Argon2id 哈希且长度限定 12～256 字符；`adultConfirmed` 必须为 `true`。
  - **C 端认证域物理隔离**：普通用户运行于独立 C 端布局壳与 `users` 账号池，登录成功后签发独立 JWT Secret（`USER_JWT_SECRET`）与独立 HttpOnly Cookie（`user_token`），并在事务内吊销同账号旧会话记录以维持单会话顶替失效（撤销旧会话数量 `> 0` 时写入 `ACCOUNT_SECURITY` 通知）；`/api/v1/auth/me` 仅接受 `user_token` 且是唯一返回本人 `email` 的认证接口，任何管理员 `admin_token` 凭证不得通过 C 端鉴权。
- **代码锚点与改动范围**：
  - 现有锚点：`apps/web/src/features/auth/views/RegisterView.vue`、`LoginView.vue`，`apps/web/src/app/components/AppHeader.vue`（登出），`apps/web/src/shared/stores/auth.ts`，`apps/web/src/App.vue`，`AuthController`（`POST /api/v1/auth/register`、`POST /api/v1/auth/login`、`POST /api/v1/auth/logout`、`GET /api/v1/auth/me`）、`AuthService`、`SessionService`、`PasswordService`、`SessionGuard`。
  - 待改动范围（单仓双壳 + C 端认证域隔离）：
    - 后端：从现行不透明数据库令牌 `sw_session` + `SessionGuard` 升级为独立 C 端签名 JWT + `user_token` Cookie + 会话撤销/jti 校验表，**建议新增** `UserAuthGuard` 替换 C 端所有接口的 `SessionGuard`（硬拒绝 `admin_token` 凭证）；在 `User` 模型迁移移除旧 `role` 字段（与 `admins` 物理分表）。
    - 前端：将 `App.vue` 拆分为 `ClientShell`（`/*`）与 `AdminShell`（`/admin/*`）；将 `apps/web/src/shared/stores/auth.ts` 拆分为 C 端 `useUserAuthStore` 与后台 `useAdminAuthStore`（见 `A-01`）。
  - 数据模型：`User`（移除 `role`）、`Session`（扩展或适配 C 端 JWT `jti` 吊销校验）、`Notification`（`NotificationKind.ACCOUNT_SECURITY`）。
- **最小验收标准（DoD）**：
  1. 未勾选 `adultConfirmed` 或密码少于 12 位时注册返回 `422`；重复邮箱注册返回 `409`。
  2. 同一用户第二次登录成功后，首次登录的 `user_token` Cookie 立即失效（返回 `401`），且账号收到一条 `ACCOUNT_SECURITY` 通知。
  3. 携带管理台 `admin_token` 访问 `/api/v1/auth/me` 或任何 C 端写接口时，被 `UserAuthGuard` 拒绝（`401`/`403`）。

#### `U-02` 自助密码安全管理与邮箱归属核验（✅ 已实现 · ROLES-P0-04，本地内存发信替身）
- **权限与安全约束**：
  - 修改密码接口必须挂载 `UserAuthGuard` 且验证当前原密码（防定时侧信道比对），成功后立即吊销该用户所有其他活动会话并轮换当前会话。
  - 密码重置令牌与邮箱验证令牌必须在服务端仅保存单向哈希（如 SHA-256），具备短有效期（如 30 分钟）与单次消费属性；申请重置时无论邮箱是否存在均返回脱敏一致响应（防止账号枚举）。
- **代码锚点与改动范围**：
  - 建议前端：修改 `SettingsView.vue` 增加“修改密码”与“邮箱验证状态/重发验证”区块；在 `LoginView.vue` 增加“忘记密码”链接并新增 `/auth/forgot-password`、`/auth/reset-password`、`/auth/verify-email` 路由及对应视图组件。
  - 建议后端：扩展 `AuthController`（`POST /api/v1/auth/password/change`、`POST /api/v1/auth/password/forgot`、`POST /api/v1/auth/password/reset`、`POST /api/v1/auth/email/verification/send`、`POST /api/v1/auth/email/verification/confirm`），新增限流规则与邮件发送适配器接口（本地/测试环境使用可检查内存替身）。
  - 数据模型：在 `apps/api/prisma/schema.prisma` 复用 `User.emailVerifiedAt`，**待新增** `AccountToken` 模型（`id`, `userId`, `purpose: RESET_PASSWORD | VERIFY_EMAIL`, `tokenHash`, `expiresAt`, `consumedAt`, `createdAt`）。
- **最小验收标准（DoD）**：
  1. 用户输入正确旧密码修改新密码后，旧密码无法登录，其他活动会话全部失效。
  2. 请求忘记密码对已注册与未注册邮箱均返回一致的 `200/202` 状态，使用有效重置令牌重置后令牌不可二次消费。

#### `U-03` 名片冷启动引导、接信状态控制与几何头像定制（✅ 已实现）
- **权限与安全约束**：
  - 由 C 端认证守卫 `UserAuthGuard` 鉴权；所有读写仅限 `CurrentUser.id`。
  - `ProfileService.updateForUser` 校验 `cityId` 存在性、`receptionMode`（`OPEN | RESTING | CLOSED`）、`bio`（≤300 字符）、`languages`（≤5，白名单）、`topicTags`（≤8，词表）、`avatar` 部件与点缀色板白名单。
- **代码锚点与改动范围**：
  - 前端：`OnboardingView.vue`（`/onboarding`）、`SettingsView.vue`（`/settings`）、`AvatarCustomizerView.vue`（`/settings/avatar`）、`EncounterPreferencesForm.vue`。
  - 后端：`ProfileController`（`GET /api/v1/profile/me`、`PATCH /api/v1/profile/me`）、`ProfileService`、`AvatarController`、`CitiesController`。
  - 数据模型：`User`、`Profile`、`City`、`EncounterPreference`。
- **最小验收标准（DoD）**：
  1. 新用户注册成功后引导进入 `/onboarding`，保存城市与兴趣标签后可在 `/settings` 正确回显。
  2. 提交不在服务端白名单内的头像部件、语言或话题标签时返回 `422`。

#### `U-04` 邮局概览、草稿自动保存与定向写寄（✅ 已实现 · ROLES-P0-06）
- **权限与安全约束**：
  - 全程由 C 端 `UserAuthGuard` 鉴权，禁止管理台账号凭证调用。
  - 草稿创建、编辑、删除与发送均校验 `draft.ownerId === user.id`；若草稿处于邀约托管锁定态（`escrowedInvitationId !== null` 且邀请尚未过期/结束），拒绝编辑、删除或手动发送（返回 `409 DRAFT_ESCROWED`）。
  - 非共途寄信仅允许向有效 `PenpalConsent`（双方 `ALLOW`）或 `postcardDemoRecipientEmails` 白名单账号寄出；共途寄信必须满足双方非封锁、共途 `ACTIVE` 且双方 `consentState === 'ALLOW'`；发送前必校验双方城市已设、收件人 `receptionMode === 'OPEN'`、发件人未处于 `LOGIN_SUSPENDED` 限制单、每日发送上限及 `Idempotency-Key` 幂等键。
  - **抗探测中性报错强制约束**：当无法寄出是因为“对方 `receptionMode` 为 `RESTING`/`CLOSED`”或“存在单向封锁”时，服务端必须返回**完全一致的 HTTP 状态码、错误码与中性不可达文案**，禁止再通过 `contactBlocked` 与 `recipient:notReceiving` 暴露封锁状态。
- **代码锚点与改动范围**：
  - 现有锚点：`PostOfficeView.vue`（`/post-office`）、`ComposeView.vue`（`/post-office/compose/:id?`）、`useDraftAutosave.ts`、`ComposePreview.vue`、`PostOfficeController`（`GET /api/v1/post-office/summary`）、`PostcardsController`（`GET /api/v1/postcards/recipients`、`GET/POST /api/v1/postcards/drafts`、`GET/PATCH/DELETE /api/v1/postcards/drafts/:id`、`POST /api/v1/postcards/drafts/:id/send`）、`PostcardService`。
  - 待改动范围：
    - 改造 `PostcardService`（现第 211、270、359、378 行独立抛出 `AppError.contactBlocked()`，第 410 行抛出 `AppError.validation(['recipient:notReceiving'])`）：合并为统一中性不可达错误（如统一 `409/422` 中性错误码 `RECIPIENT_UNAVAILABLE`），同时在 `getRecipients` 中对已封锁对象作等价降级过滤；
    - 接入 `UserAuthGuard` 与待新增 `AccountRestrictionOrder` 检查。
  - 数据模型：`PostcardDraft`、`Postcard`、`AccountRestrictionOrder`（待新增）。
- **最小验收标准（DoD）**：
  1. 使用同一 `Idempotency-Key` 并发调用两次发送草稿接口，数据库仅生成 1 条 `Postcard` 且草稿绑定唯一 `sentPostcardId`。
  2. 分别尝试向“关闭接信的信友”与“已将自己单向封锁的信友”建草稿或寄信，两者返回的 HTTP 状态码、错误码与前端提示文案完全一致，无法区分拒收原因。

#### `U-05` 城市距离延迟投递、在途状态隔离与共途回信（✅ 已实现 · PASS3-04B / ROLES-P0-06）
- **权限与安全约束**：
  - 投递时间仅由服务端 `DeliveryPolicy.plan`（`MIN_DELAY_MINUTES = 720`，`MINUTES_PER_KM = 0.4`，`MAX_DELAY_MINUTES = 7200`）根据起止城市质心计算并写入 `deliverAt`。
  - **全链路在途绝对隔离**：送达前（含受邀方接受共途邀请后自动触发的托管首封明信片），收件人在邮局（`listTransit`、`getPostcard` 统一返回 `404`）、共途详情、旅程双邮戳、时间轴与接口响应中均严禁获知或查看在途信封、寄出事件及预计到达时间，仅寄件人可追踪己方寄出进度；`RESTRICTED` 与 `DELIVERED_SUPPRESSED` 均严禁向收件人返回正文。
  - **在途遭遇封锁与冻结规则**：投递定时任务在投递到期时必须复检双向封锁——若在途期间任一方执行单向封锁，信件静默转入 `DELIVERED_SUPPRESSED`（抑止完结态：不向收件方投递、不发 `POSTCARD_DELIVERED` 通知、不参与双城日记配对、不推动一次性共途完成，后续解除封锁不补发），寄件方视角维持中性已寄出完结态；管理员签发 `LOGIN_SUSPENDED` 限制单不影响冻结前已进入邮路的普通在途信件正常到期投递（除非具体信件被 `A-03` 单独限制）。
  - 回信校验严格遵循 `replyBlockReason`：非本人收到的、未送达、无共途绑定（`passageId === null`）、已存在封锁、共途不可发信或已有回信（`replyToPostcardId` 唯一约束）均拒绝。
- **代码锚点与改动范围**：
  - 现有锚点：`PostcardDetailView.vue`（`/postcards/:id`）、`DeliveryRoute.vue`、`PostcardsController`（`GET /api/v1/postcards/transit`、`GET /api/v1/postcards/inbox`、`GET /api/v1/postcards/:id`）、`PostcardService`、`PostcardDeliveryService`、`PostcardRepository.deliverDue`（`apps/api/src/modules/postcard/repositories/postcard.repository.ts`）、`apps/api/src/worker/main.ts`、`apps/api/src/modules/journey/domain/timeline.ts`、`apps/api/src/modules/journey/domain/delivery-progress.ts`。
  - 待改动范围：
    - 数据模型：在 `PostcardStatus` 枚举**待新增** `DELIVERED_SUPPRESSED`（抑止完结态）。
    - 后端投递任务：改造 `PostcardRepository.deliverDue` 与 `PostcardDeliveryService`——目前 `deliverDue` 直接执行 `UPDATE postcards SET status = 'DELIVERED'` 而未校验封锁，需改为在锁内复检 `user_blocks`，命中双向封锁的到期信件改写为 `status = 'DELIVERED_SUPPRESSED'`（不生成 `POSTCARD_DELIVERED` 通知，并由 `findBilateralDeliveredPassages` 天然排除）；同步核验寄件人视角（`listArchive` / `Passage` 详情）将其呈现为中性已寄出完结态，不暴露抑止原因。
    - 全链路在途隔离修复：改造 `apps/api/src/modules/journey/domain/timeline.ts`（当前第 110～120 行对未送达对方信件仍生成 `SENT` 事件）与 `apps/api/src/modules/journey/domain/delivery-progress.ts`（当前第 26～38 行向收件人返回 `counterpartState: 'IN_TRANSIT'`）——当 `senderId !== viewerId && status === 'IN_TRANSIT'` 时，`timeline.ts` 跳过 `SENT` 事件，`delivery-progress.ts` 返回 `NONE`，彻底封堵通过共途时间轴/双邮戳窥探未送达信件及托管首信的通道。
- **最小验收标准（DoD）**：
  1. 在 `deliverAt` 到期前（含托管首信刚寄出后），收件人访问明信片详情（`404`）、在途列表、共途邮戳及时间轴均无法获知对方已寄信；Worker 扫描到点后未封锁信件转为 `DELIVERED`，收件人方可阅读正文并生成唯一送达通知。
  2. 明信片在途期间任一方封锁对方，到期时 Worker 将其置为 `DELIVERED_SUPPRESSED`：收件人收件箱/通知/双城日记/一次性共途完成状态均无变化，后续解除封锁也不补发。
  3. 同一张已送达共途明信片并发触发两次回信建草稿/寄出，只允许成功一次。

#### `U-06` 邮局按月通信档案（✅ 已实现 · ROLES-P0-06）
- **权限与安全约束**：
  - `UserAuthGuard` 鉴权；严格排除 `IN_TRANSIT`、`DELIVERED_SUPPRESSED` 与草稿，查询本人作为 `senderId`（`direction=sent`）或 `receiverId`（`direction=received`）的 `status IN ('DELIVERED', 'RESTRICTED')` 历史送达信件；时间区间校验 `[from, to)` 最长 32 天；游标绑定查询方向，不返回正文列表。
  - **受限记录降级**：因举报被管理员裁决为 `RESTRICTED` 的原已送达明信片，在按月档案与详情入口统一降级展示为“该记录因安全规范限制不可查看”占位提示，绝不展示正文、摘要或举报方信息。
- **代码锚点与改动范围**：
  - 现有锚点：`ArchiveView.vue`（`/post-office/archive`）、`ArchiveCard.vue`、`archive-month.ts`、`PostcardsController`（`GET /api/v1/postcards/archive`）、`PostcardService.listArchive`、`PostcardRepository.listArchivePage`。
  - 待改动范围：
    - 后端：改造 `PostcardRepository.listArchivePage`（现第 286、311 行仅过滤 `status: 'DELIVERED'`）为包含 `DELIVERED` 与 `RESTRICTED`（且仅限 `deliveredAt !== null` 记录，严格排除 `DELIVERED_SUPPRESSED`），在 `ArchiveItemDto` 返回状态标记供前端展示合规占位，并在 `getPostcard` 对 `RESTRICTED` 返回结构化受限占位响应（或供详情页展示统一占位文案）。
    - 前端：更新 `ArchiveCard.vue`、`ArchiveView.vue` 与 `PostcardDetailView.vue` 渲染“该记录因安全规范限制不可查看”占位态。
  - 数据模型：`Postcard`（含 `deliveredAt` 与 `sentAt` keyset 分页索引）。
- **最小验收标准（DoD）**：
  1. 切换“收到/寄出”及月份，分页返回当月 `DELIVERED` 与原已送达的 `RESTRICTED` 占位记录；`IN_TRANSIT`、`DELIVERED_SUPPRESSED` 与草稿绝不出现。
  2. 已送达信件被 `A-03` 置为 `RESTRICTED` 后，双方在邮局按月档案及详情页均见统一合规占位提示且无法读取任何正文。
  3. 将 `received` 方向的游标传给 `sent` 查询时返回 `422` 校验错误。

#### `U-07` 基于统一 pgvector 向量引擎的每日相遇语义推荐（✅ 已实现 · ROLES-P0-07）
- **权限与安全约束**：
  - `UserAuthGuard` 鉴权；必须满足自身 `participate === true`、`receptionMode === 'OPEN'`、已设置 `cityId` 且未处于 `INVITE_RESTRICTED` / `LOGIN_SUSPENDED` 限制单下，否则返回 `active: false` 及状态提示。
  - **防二分枚举探测约束**：限制用户修改 `EncounterPreference`（期望性别/年龄段范围、排除城市/话题等筛选条件）的**每日修改次数上限**，并按自然日为用户生成相遇推荐候选池快照（避免当日内高频微调筛选区间反推他人隐藏性别/年龄段属性）。
  - 硬过滤边界绝不因引入向量相似性而放松：14 天活跃窗口（`lastActiveAt`）、双向 `genderRange` / `ageBandRange`、语言交集、排除话题与排除城市、封锁、未归档共途、待回应/曾拒绝邀请、账号能力限制单及 30 天内已展示冷却仍为前置硬过滤条件。
  - **公私域嵌入边界**：仅允许将用户在个人名片中公开/半公开授权匹配的字段（`Profile.bio` + `Profile.topicTags` + `Profile.languages` 拼接的脱敏匹配文本）送入统一 `EmbeddingService`；严禁将私人明信片、私人手记或共同手帐正文用于用户向量生成；推荐卡返回值绝不暴露向量距离分值、对方 `gender`、`ageBand` 或回复率。
- **代码锚点与改动范围**：
  - 现有锚点：`apps/web/src/features/discover/views/EncountersView.vue`、`apps/api/src/modules/encounter/`（`EncounterController`、`EncounterService`、`encounter-pool.ts`、`EncounterRepository`）、`apps/api/src/common/identity/encounter-options.ts`（当前硬编码 `ENCOUNTER_DAILY_COUNT = 3`）、`ProfileController`、`ProfileService`。
  - 待改动范围：
    - **日级快照 + 偏好评率限制**：在 `ProfileService` 对修改 `EncounterPreference` 增加每日修改配额计数校验；移除 `ENCOUNTER_DAILY_COUNT = 3` 截取上限，在 `EncounterService` 按自然日生成当日高匹配候选池快照并记录 `EncounterView`，扩展 `GET /api/v1/encounters/daily` 支持 `cursor` / `limit` 分页展示推荐卡；`EncountersView.vue` 更新页头文案并支持加载更多分页展示。
    - **统一 `pgvector` 与 `EmbeddingService` 集成**：**建议新增**共享模块 `apps/api/src/modules/embedding/` 提供唯一抽象 `EmbeddingService`（对接同一兼容 OpenAI 格式轻量向量接口或本地单模型，测试环境使用 Mock）；在 `Profile` 表（Prisma 映射表名 `profiles`，对应业务文档逻辑名 `user_profiles`）**待新增**单个 `profileEmbedding Unsupported("vector(dim)")?` 列及更新哈希字段 `embeddingTextHash`，在 `ProfileService.updateForUser` 更新 `bio`/`topicTags` 后异步刷新向量；在 `EncounterRepository` 中结合硬过滤条件使用 pgvector 余弦距离（`1 - (profile_embedding <=> viewer_vec)`）输出语义相似度，交由 `encounter-pool.ts` Stage 2 与回复健康度（0.30）、活跃衰减（0.15）加权融合排序（无向量时降级为现有 Jaccard 标签重合度）。
- **最小验收标准（DoD）**：
  1. 同一自然日内修改 `EncounterPreference` 超过每日配额后接口拒绝修改（返回 `429`）；当日推荐快照支持分页浏览全部高匹配候选卡片且突破 3 张硬限制。
  2. 两人 `topicTags` 不完全字面重合但 `bio` 语义相近时，开启向量匹配后在推荐列表中排序显著靠前；硬过滤规则仍严格生效，且用户处于 `INVITE_RESTRICTED` 或关闭 `participate` 时不返回推荐。

#### `U-08` 城市故事创作、驳回原因反馈与个性化语义推荐（✅ 已实现 · ROLES-P0-08）
- **权限与安全约束**：
  - 创建/编辑/提交/撤回/删除/切换邀请开关均挂载 `UserAuthGuard` 且严格校验 `story.authorId === user.id`；提交审核保留滚动 7 天至多 3 次配额且校验发件人未处于 `POSTING_RESTRICTED` / `LOGIN_SUSPENDED` 限制单；仅 `DRAFT` 与 `REJECTED` 可编辑与提交，仅 `DRAFT` 可删除。
  - **取消同城候补**：移除 `storyMaxActivePerCity` 同城上限判断，审核通过即直接写入 `publishedAt = now`。
  - **零延迟索引与关联入口事务一致性**：作者撤回或管理员下架故事时，必须在**同一数据库事务内**同步撤销其公开检索资格并将 `Story.storyEmbedding` 置为 `NULL`（消除“幽灵召回”），同时自动作废源自该故事的所有 `PENDING` 共途邀请并解锁退回托管草稿；仅关闭 `inviteOptIn` 只拦截此后新发起的邀请，不影响此前已发出的待回应邀请。
  - 公开列表/详情与语义搜索必须严格叠加 `PUBLIC_STORY_CONDITION`；**仅已通过审核且公开的故事**才会触发统一 `EmbeddingService` 向量化入库；驳回/下架 `reasonCode` 仅允许在 `GET /api/v1/stories/mine` 及 `GET /api/v1/stories/mine/:id` 向作者本人返回。
- **代码锚点与改动范围**：
  - 现有锚点：`StoryWriteView.vue`、`MyStoriesView.vue`、`DiscoverView.vue`、`StoryActionsController`、`MyStoriesController`、`StoriesController`、`StoryService`、`StoryRepository`、`story-visibility.ts`。
  - 待改动范围：
    - **取消候补与驳回反馈**：清理 `apps/api/src/config/app-config.ts` 中的 `storyMaxActivePerCity`、修改 `StoryRepository.decideStory` 审核通过即写入 `publishedAt`、移除 `promoteNextLocked` 递补逻辑与 `MyStoriesView.vue` 第 167～169 行排队提示；在 `OwnStoryDto` **待扩展** `lastDecisionReason` 返回最近 `REJECTED`/`REMOVED(ADMIN)` 原因码给作者。
    - **同事务向量置空与邀请作废联动**：在 `StoryService.withdrawStory` 与 `StoryService.decideStory`（`REMOVE` 分支）中将 `storyEmbedding` 置为 `NULL`（同一事务），并调用 `PassageInvitationService` 暴露的失效处理方法作废所有源自该故事的 `PENDING` 邀请、释放托管草稿并发送中性通知。
    - **统一 `pgvector` 语义检索与推荐**：在 `Story` 表（映射表 `stories`，对应逻辑名 `city_stories`）**待新增** `storyEmbedding Unsupported("vector(dim)")?` 列及 HNSW 部分索引；**建议新增**可选 C 端鉴权守卫 `OptionalUserAuthGuard`（当前仓库尚无可选登录守卫）；扩展 `GET /api/v1/stories` 支持自然语言查询 `q`（经统一 `EmbeddingService` 向量化后 `<=>` 余弦检索）、关联相似故事推荐排序及登录态结合 `profileEmbedding` 的个性化排序（匿名或无向量时按发布时间降序/关键词降级）；升级 `DiscoverView.vue` 增加自然语言语义搜索框。
- **最小验收标准（DoD）**：
  1. 同城市连续审核通过超过 50 篇故事均立即写入 `publishedAt` 并公开可见，不再等待候补；作者撤回或管理员下架后，同事务将向量置 `NULL` 且语义检索立即不再召回，源故事待回应邀请同步作废并退回托管草稿。
  2. 关闭已公开故事“接受共途邀请”开关后，新发起邀请被拒，但此前已发出的 `PENDING` 邀请仍可被受邀方正常接受。
  3. 管理员因 `CONTACT_INFO` 驳回故事后，仅作者本人可在“我的故事”查看到原因提示。

#### `U-09` 城市故事投稿前本地隐私风险预检（✅ 已实现 · ROLES-P1-03，2026-12-18）
- **权限与安全约束**：
  - `UserAuthGuard` 鉴权且仅作者本人草稿可触发；**严格纯本地检测**，严禁把未公开的故事草稿发送给任何外部云端 LLM 或外部 Embedding 接口；仅返回脱敏风险类型与字符区间位置提示（不阻断保存或提交）。
- **代码锚点与改动范围**：
  - 建议后端：在 `apps/api/src/modules/story/domain/` 新增纯领域规则 `privacy-precheck.ts`（结合正则表达式与本地词典/上下文规则识别手机号、固话、微信号/QQ、邮箱、身份证号、门牌号/小区楼栋等细粒度地址，排除纯城市名与普通年份/数字），并在 `StoryActionsController` 新增 `POST /api/v1/stories/:id/privacy-check`（同时在 `submit` 阶段自动生成风险标签快照存入 `Story.privacyFlags` 供管理员分诊，详见 `A-02`）。
  - 建议前端：更新 `StoryWriteView.vue` 在“提交审核”前触发预检并展示非阻断风险提示卡片（标注风险类型与建议修改提示，提供“返回修改”与“确认无误并提交”两个操作）。
- **最小验收标准（DoD）**：
  1. 在冻结的隐私预检测试集上验证：包含手机号/微信号/门牌号的故事能正确标出风险类型，纯城市名与普通日期不误报。
  2. 检测到风险后用户仍可选择确认提交，且预检过程无任何外网请求发生。

#### `U-10` 世界来信文学阅读与离线静态相似推荐（✅ 已实现（ROLES-P1-04））
- **权限与安全约束**：
  - 全部公开阅读、心境/文体筛选与基于离线静态向量的相似作品推荐均允许匿名及已登录用户访问（不依赖个人向量、**零线上 Embedding API 调用**）。
  - 列表、详情与相似作品查询必须强制内联 `LiteraryPublicGrant` 有效授权（未撤销、未过期）校验，避免返回已被 `A-04` 下架的作品或历史版本。
- **代码锚点与改动范围**：
  - 现有锚点：`LiteratureHomeView.vue`、`LiteratureArchiveView.vue`、`LiteratureDetailView.vue`、`LiteraturePublicController`、`LiteratureIssueController`、`LiteraturePublicService`、`LiteratureRotationService`。
  - 待改动范围（收敛为零线上向量调用方案）：
    - 数据模型：`LiteraryVersion` 的 `staticEmbedding Unsupported("vector(1536)")?` 列**已随 `A-04`（ROLES-P0-11）落库**，由声明式公有领域种子库命令离线预计算后幂等写入数据库，不在线调用外部 Embedding 模型。
    - 后端：扩展 `GET /api/v1/literature` 强化按心境（`mood`）/文体（`form`）标签的精准筛选；新增 `GET /api/v1/literature/:workId/similar` 仅基于预计算静态向量余弦距离（或心境/文体标签匹配回退）返回至多 4 篇公开相似作品，并过滤掉已下架作品；**明确取消原计划的线上查询词嵌入与登录态实时个性化文学推荐接口**。
    - 前端：在 `LiteratureDetailView.vue` 底部展示“相似心境/静态向量关联阅读”卡片区；在 `LiteratureArchiveView.vue` 聚焦心境与文体过滤交互。
- **最小验收标准（DoD）**：
  1. 在文学详情页请求相似推荐时不触发任何外部 Embedding API 请求即可返回同心境或静态向量相似的公开作品。
  2. 一旦某作品被管理员在 `A-04` 下架，该作品立即从相似推荐与公开档案列表/详情中消失（返回 `404`）；每日世界协调时期刊不受影响。

#### `U-11` 多源共途邀请与首封明信片托管（✅ 已实现 · PASS3-02 / 03A / 03B）
- **权限与安全约束**：
  - `UserAuthGuard` 鉴权；四来源均强制校验双方未封锁、无并发 `ACTIVE` 共途、无重复 `PENDING` 邀请（`pendingPairKey` 唯一键）、发起方未处于 `INVITE_RESTRICTED` / `LOGIN_SUSPENDED` 限制单及每日发起限额；故事来源另校验 `storyPublic && acceptsPassageInvites && receiverOpen`；相遇来源校验目标必须为当日推荐卡快照内对象且 `participate && receiverOpen`。
  - **在途隔离与抗探测强制约束**：托管首信草稿由 `PostcardEscrowService` 锁定，受邀方接受后在单一事务内同步创建共途并寄出托管首信（豁免当日普通寄出配额），但**受邀方的邀请列表/详情响应及 `accept` 返回结果均不得暴露是否附带托管首信、首信寄出状态或信件标识**，严格遵循 `U-05` 在途隔离直到到期送达；发起邀请因对方接信状态受限或存在单向封锁被拒时，必须返回完全一致的中性不可达提示。
  - **三类异步边界收敛**：① **遭遇单向封锁**：受邀方封锁发起方时，邀请对受邀方立即隐匿且服务端禁止接受，对发起方不即时推送拒收提示，待自然到期后自动转为 `EXPIRED` 并释放托管草稿；发起方封锁受邀方时，立即自动取消己方发出的 `PENDING` 邀请并退回托管草稿；② **遭遇管理员限制单**：发起方被签发 `INVITE_RESTRICTED` 或 `LOGIN_SUSPENDED` 时，同一事务内作废其所有待回应发出邀请并退回托管草稿，受邀方尝试操作仅获中性失效提示；③ **遭遇来源故事失效**：源自公开故事的待回应邀请在故事撤回或下架时自动作废并退回托管草稿，向发起方发送不区分撤回与下架原因的中性通知，且列表不再回显失效故事标题与摘要。
- **代码锚点与改动范围**：
  - 现有锚点：`InviteView.vue`（`/passages/invite/:storyId`）、`EncountersView.vue`、`ContinuePassageView.vue`（`/passages/:id/continue`）、`StartPassageView.vue`（`/penpals/:counterpartId/passage`）、`InvitationDrawer.vue`、`FirstLetterEscrowField.vue`、`PassageKindField.vue`、`InvitationsController`（`GET/POST /api/v1/invitations`、`POST /api/v1/invitations/:id/accept|decline|cancel`）、`PassagesController`（`POST /api/v1/passages/:id/continue`）、`EncounterController`（`POST /api/v1/encounters/invitations`）、`PenpalsController`（`POST /api/v1/penpals/:counterpartId/passage-invitations`）、`PassageInvitationService`、`PostcardEscrowService`、`apps/api/src/modules/passage/dto/invitation-response.dto.ts`、`apps/api/src/modules/passage/repositories/passage-invitation.repository.ts`。
  - 待改动范围：
    - 数据模型：在 `PassageInvitationState` 枚举**待新增** `CANCELLED_BY_RESTRICTION`（或统一记录 `cancelReason`：封锁取消 / 限制单取消 / 来源失效取消）。
    - 隐匿与中性错误：改造 `InvitationDto`（现第 60 行固定暴露 `hasEscrowedLetter`）——对 `direction === 'INCOMING'` 强制隐藏 `hasEscrowedLetter`（置 `false` 或省略，仅 `OUTGOING` 发起方本人可见自己是否托管了草稿），且 `accept` 响应 `InvitationActionResponseDto` 严禁附带托管信件 ID 或发送状态；合并发起邀请校验的封锁与 `notReceiving` 错误为一致中性提示。
    - 三类异步收口：在 `PassageInvitationRepository.list` 过滤掉“受邀方已封锁发起方”的 `INCOMING` 行并在 `accept` 内拦截；在 `SafetyService.block` 联动取消发起方对被封锁方发出的 `PENDING` 邀请并退回草稿；提供跨模块方法供 `A-01` 限制单签发与 `U-08`/`A-02` 故事撤回/下架在同事务调用作废 `PENDING` 邀请、调用 `PostcardEscrowService` 解锁草稿并触发 `U-19` 中性通知（且在 `InvitationDto` 彻底抹除已撤回/下架故事标题）。
- **最小验收标准（DoD）**：
  1. 带托管首信发出邀请后，受邀方在待回应列表与接受响应中均无法提前获知存在托管信件；接受后托管信进入在途且对受邀方保持 `U-05` 全链路不可见直至到期送达。
  2. 受邀方封锁发起方后该邀请对受邀方不可见、对发起方保持等待至自然过期后自动解锁草稿；发起方封锁受邀方、发起方被签发 `INVITE_RESTRICTED` 或来源故事下架时，待回应邀请立即作废且托管草稿秒级退回写信草稿箱。

#### `U-12` 共途生命周期控制、旅程时间轴与完成纪念票根（✅ 已实现 · PASS3-01 / 04B）
- **权限与安全约束**：
  - 仅当前共途参与者可读取与操作，非参与者统一返回 `404`；`pause`/`resume` 只改本人 `PassageParticipant.consentState` 且双方互不阻断；`complete` 仅限 `ONGOING` 且 `ACTIVE` 且 `bilateralDeliveredAt !== null` 触发；`end` 仅限 `ACTIVE` 触发且不可逆转为 `ENDED`（不取消已在途信件）；`archive`/`unarchive` 仅改写本人 `archivedAt`。
  - **时间轴与邮戳防泄密约束**：`timeline` 与 `deliveryProgress` 必须按 `viewerId` 严格过滤——对方寄出但尚未送达（`IN_TRANSIT`）或处于 `DELIVERED_SUPPRESSED` 的明信片，在送达前绝不向收件方生成任何 `SENT` 时间轴节点或 `IN_TRANSIT` 邮戳状态。
  - **来源解耦与封锁伪装**：任何已成立共途与来源故事生命周期完全解耦，后续源故事关闭开关、撤回或下架均不中断共途通信，仅在来源标识处统一降级显示“原来源故事已不可访问”；进行中共途遭遇单向封锁时进入静默冻结通信态，被封锁方无法继续寄信且界面提示统一与对方“停泊”一致，不暴露封锁行为。
- **代码锚点与改动范围**：
  - 现有锚点：`PassagesView.vue`（`/passages`）、`PassageDetailView.vue`（`/passages/:id`）、`PassageCard.vue`、`JourneyStamps.vue`、`JourneyKeepsake.vue`、`JourneyLineage.vue`、`JourneyTimeline.vue`、`PassagesController`、`JourneyController`、`PassageService`、`JourneyService`、`apps/api/src/modules/journey/domain/timeline.ts`、`apps/api/src/modules/journey/domain/delivery-progress.ts`。
  - 待改动范围：
    - 修复 `timeline.ts`（第 110～120 行）与 `delivery-progress.ts`（第 26～38 行）收件方在途事件/邮戳泄露（详见 `U-05`），并同步过滤 `DELIVERED_SUPPRESSED` 信件不产生事件与邮戳进度；
    - 改造 `PassageService` 与 `PassageDetailView.vue`：当双方存在双向/单向封锁时，对被封锁方将该共途的写信资格与对方意愿展示伪装为“对方已停泊（`PAUSED`）”，写信拦截统一给出与对方停泊相同的中性提示；
    - 改造 `PassageService.toSummary` 及关联故事读取：当来源故事已非公开态时返回固定降级标记（`sourceStoryAvailable: false`），前端统一显示“原来源故事已不可访问”。
  - 数据模型：`Passage`、`PassageParticipant`、`PassageEvent`。
- **最小验收标准（DoD）**：
  1. 共途进行中一方寄出但未送达前，另一方刷新共途详情与时间轴既看不到 `IN_TRANSIT` 邮戳也看不到 `SENT` 时间轴节点。
  2. 来源故事在共途成立后被下架，既有共途仍可正常写寄与完成，仅故事来源处显示“原来源故事已不可访问”；双方发生单向封锁后，共途冻结写信且被封锁方视图与对方“停泊”一致。

#### `U-13` 双向信友关系管理（✅ 已实现）
- **权限与安全约束**：
  - 由 C 端认证守卫 `UserAuthGuard` 鉴权；发起 `consent` 前校验两人至少有一段 `COMPLETED` 共途且未互相封锁；必须双方各存在一条 `consentState = 'ALLOW'` 记录才认定为有效信友；任一方调用撤销仅修改本人记录为 `REVOKED`，不删除历史信件或共途记录。
- **代码锚点与改动范围**：
  - 前端：`PenpalsView.vue`（`/penpals`）、`StartPassageView.vue`（`/penpals/:counterpartId/passage`）、`PassageDetailView.vue`（信友授权面板）。
  - 后端：`PenpalsController`（`GET /api/v1/penpals`、`POST /api/v1/penpals/consent`、`POST /api/v1/penpals/:counterpartId/passage-invitations`、`DELETE /api/v1/penpals/:counterpartId/consent`）、`PenpalService`。
  - 数据模型：`PenpalConsent`。
- **最小验收标准（DoD）**：
  1. 仅完成 `ENDED` 提前结束而无 `COMPLETED` 共途的双方，请求建立信友被服务端拒绝（`404`）。
  2. 一方撤销信友许可后，邮局直接写信及信友直开新共途入口立即拒绝请求。

#### `U-14` 双城日记自动错身配对与只读浏览（✅ 已实现）
- **权限与安全约束**：
  - 由 C 端认证守卫 `UserAuthGuard` 鉴权；仅两封明信片的参与者可读，且任一封明信片状态为 `RESTRICTED` 时整页日记在列表与详情中自动隐藏（`HIDDEN_BY_RESTRICTION`，返回 `404`）；无写/删/分享入口。
  - **防级联重配约束**：双城日记一旦成页即固化双信引用，即使其中一封后续变为 `RESTRICTED`，`DiaryPage` 配对记录绝不物理删除，另一封未受限明信片**不得退回重配队列**（用户仍可在 `U-06` 邮局按月档案中独立查阅该未受限信件）；`DELIVERED_SUPPRESSED` 信件绝不参与配对。
- **代码锚点与改动范围**：
  - 前端：`MemoriesView.vue`（`/memories` 双城日记区）、`DiaryDetailView.vue`（`/memories/diaries/:id`）。
  - 后端：`DiariesController`（`GET /api/v1/memories/diaries`、`GET /api/v1/memories/diaries/:id`）、`MemoryService.generateDueDiaries`（由 `apps/api/src/worker/main.ts` 周期调用）、`MemoryRepository.listPairedPostcardIds`（已通过只读所有已有 `DiaryPage` 实现防重配）。
  - 类型同步微调：当 `U-05` 新增 `DELIVERED_SUPPRESSED` 后，同步更新 `apps/api/src/modules/memory/domain/diary.ts` 中的 `DiaryPostcardStatus` 联合类型（排除 `DELIVERED_SUPPRESSED` 参与配对）。
  - 数据模型：`DiaryPage`、`Postcard`。
- **最小验收标准（DoD）**：
  1. 同共途内双方各有一封信送达后，Worker 扫描自动生成 1 条 `DiaryPage`（优先显式回信，其次时间顺序错身配对），同一明信片不重复配对。
  2. 其中一封信因举报变为 `RESTRICTED` 后，双方立即无法访问该双城日记详情，且再次运行 `generateDueDiaries` 时，另一封未受限明信片不会被重新拉取与其他信件配对。

#### `U-15` 私人手记与多媒体记录（✅ 已实现）
- **权限与安全约束**：
  - 由 C 端认证守卫 `UserAuthGuard` 鉴权；查询、新建、编辑、删除严格校验 `ownerId === user.id`；拒绝插入 `surpriseRef` 节点；插入图片/音频前通过 `MediaReaderService.assertInsertable` 校验归属、`READY`/`CLEAN` 状态及非附页专属媒体；上传接口受 `MediaUploadGuard`（`MEDIA_UPLOAD_ENABLED`）控制，服务端强制 MIME 嗅探与图片 EXIF 元数据剥离。
- **代码锚点与改动范围**：
  - 前端：`PersonalNotesView.vue`（`/memories/notes`）、`MemoryEditor.vue`、`MediaRecorderControls.vue`、`NotebookEntryBody.vue`、`NotebookContentNode.vue`。
  - 后端：`MemoriesController`（`GET/POST /api/v1/memories/personal`、`PATCH/DELETE /api/v1/memories/personal/:id`）、`MediaController`（`POST /api/v1/media/uploads/stream`、`GET /api/v1/media/quota`、`GET /api/v1/media/assets/:id/bytes`）、`MemoryService`、`MediaService`。
  - 数据模型：`PersonalMemory`、`MediaAsset`、`MediaUsage`、`MediaReservation`、`MediaContext`。
- **最小验收标准（DoD）**：
  1. 非本人尝试编辑、删除手记或读取他人媒体字节时统一返回 `404`。
  2. 上传图片或录音并保存手记后，仅作者本人可通过鉴权端点读取/播放私有媒体字节。

#### `U-16` 双人书房（共同手帐）定向发起与协作合册（✅ 已实现 · ROLES-P0-09，2026-12-06）
- **权限与安全约束**：
  - 全链路强制 `UserAuthGuard` + 对象级 ACL（`SharedSpaceAccess`：必须是 `SharedSpaceMembership` 成员，管理员越权读取统一 `404`）。
  - 草稿 `DRAFT` 仅作者可读；作者撤回 `withdrawnAt` 不受 `LOCKED`/`SEALED`/`ENDED` 限制，撤回后作者仍可读原文、对方仅见安全占位；`NotebookSurprise` 接收人由服务端推导，到期前仅作者可读，且**未到期的隐藏附页严禁纳入合册内容清单与 `manifestHash` 计算**。
  - **合册并发、期满、封锁与事后受限收敛约束**：
    1. 整理期（`GRACE`）内采用乐观版本哈希校验；任一方确认后、另一方尚未确认前，任何书页发布/编辑/撤回、装帧修订、珍藏变更，或有定时隐藏附页到点解锁纳入可封存集合，均自动使旧单方确认失效；最终双人提交合册须在行锁内按实时服务端时间 `NOW()` 复算 `manifestHash`，不一致则返回 `409`。
    2. 整理期届满仍未集齐双方同版本确认时，**不自动合册**，清除未决单方确认并将书册转入**期满只读冻结态（`FROZEN_UNSEALED`）**（已发布书页与已到期附页保留只读与 `U-18` 导出，未发布草稿与未到期附页自动失效）。
    3. 任一方单向结束书房或触发单向封锁时，所有未完成合册的年度书册立即中止合册转为**已终止只读归档态（`CLOSED_UNSEALED`）**：单向封锁对外统一按“已结束只读”呈现，禁止新增与编辑，但保留历史已发布内容只读浏览与 `U-18` 脱敏导出，**不以 `404`/`403` 硬拒报错暴露封锁行为**。
    4. 珍藏明信片在合册前被置为 `RESTRICTED` 时自动排除出合册清单与 `manifestHash`；在合册后被置为 `RESTRICTED` 时保留历史版位与既有 `sealedManifestHash`，但阅读鉴权层实时将正文与元数据替换为统一合规占位提示。
- **代码锚点与改动范围**：
  - 现有锚点：`MemoriesView.vue`、`NotebookSpaceView.vue`（`/memories/notebooks/:id`）、`NotebookBindingDeck.vue`、`NotebookReader.vue`、`NotebookEntryComposer.vue`、`NotebookSpacesController`、`NotebookInvitationsController`、`NotebookVolumesController`、`NotebookEntriesController`、`NotebookSurprisesController`、`NotebookPostcardReferencesController`、`SharedSpaceAccess`、`AnnualVolumeService`、`VolumeSealService`、`VolumeSealRepository`、`apps/api/src/modules/notebook/domain/annual-volume.ts`。
  - ROLES-P0-09 已落地改动（零迁移，生命周期动态推导）：
    - **补齐定向选人发起**：后端 `NotebookSpacesController` 新增 `GET /api/v1/memories/notebooks/candidates`（跨模块调用 `PenpalReader` 与 `PassageReader` + `BlockPolicy` + `SharedSpaceRepository` 返回候选卡）；前端改造 `MemoriesView.vue` 第 245～269 行表单优先点选候选对象并折叠识别码输入框，在 `SettingsView.vue` 增加个人名片识别码（`userId`）一键复制条。
    - **改造合册清单与锁内校验**：修改 `VolumeSealRepository.manifestFacts`（当前纳入未到期附页且未过滤 `RESTRICTED` 珍藏引用）——仅纳入 `unlockAt <= now` 的已到期附页与非 `RESTRICTED` 的珍藏引用，并在 `VolumeSealService.confirm` 行锁内按实时 `now` 复算 `manifestHash`。
    - **改造期满与单方封锁/退出态**：修改 `domain/annual-volume.ts`（现 `canConfirmVolumeSeal` 允许 `LOCKED` 阶段确认，需限制为仅 `GRACE` 阶段允许确认；`LOCKED` 阶段无 `sealedAt` 统一视为 `FROZEN_UNSEALED`），清理旧单方确认并关闭草稿/未到期附页；改造 `SharedSpaceAccess.read`（现第 24～28 行遇 `blocked === true` 直接返回 `null` 即 `404`）——遇双向/单向封锁时不再直接 `404`，而是以“视同 `ENDED` / 未封存书册转为 `CLOSED_UNSEALED` 只读态”放行只读浏览与导出，同时封堵全部写与合册接口。
  - 数据模型：`SharedSpace`、`SharedSpaceMembership`、`SharedSpaceInvitation`、`AnnualVolume`（及状态/派生枚举补齐 `FROZEN_UNSEALED` / `CLOSED_UNSEALED`）、`VolumeSealConfirmation`、`VolumeChapter`、`NotebookEntry`、`NotebookSurprise`、`PostcardReference`。
- **最小验收标准（DoD）**：
  1. 互为信友或已完成共途的两位用户可直接在纪念册页点选对方发起双人书房，接受后进入共写状态；未到期隐藏附页不计入 `manifestHash`，一旦在整理期单方确认后到点解锁，另一方再用旧哈希提交确认必返回 `409`。
  2. 整理期届满未双签自动呈现 `FROZEN_UNSEALED` 只读态且草稿失效；单向封锁后双方书房统一呈现与主动结束一致的“已结束只读（`CLOSED_UNSEALED`）”态而非 `404`。
  3. 管理员与第三人访问任一书房、年册、草稿或未到期隐藏附页一律返回 `404`。

#### `U-17` 隐藏附页到期中性唤醒与合册确认核对清单（✅ 已实现 · ROLES-P1-05，2026-12-18）
- **权限与安全约束**：
  - 通知载荷严禁包含 `NotebookSurprise.payloadJson` 任何正文、附件文件名或暗示文字，仅指向 `(spaceId, volumeId, entryId)`；仅在书房未结束、双方未封锁、原书页已发布未撤回且引用未被移除时触发唤醒。
  - 合册清单接口仅限该书房成员读取，绝不泄露对方未发布的 `DRAFT` 标题或数量，亦**严禁计入或提前泄露尚未到达 `unlockAt` 的隐藏附页数量**。
- **代码锚点与改动范围**：
  - 建议数据模型：**待扩展**枚举 `NotificationKind`（新增 `NOTEBOOK_SURPRISE_UNLOCKED`、`VOLUME_SEAL_INVALIDATED`）与 `NotificationTargetType`（新增 `NOTEBOOK_ENTRY`、`ANNUAL_VOLUME`），并在 `NotebookSurprise` **待新增** `notifiedAt DateTime?` 防重标记（或沿用 `Notification` 的 `@@unique([userId, kind, eventKey])` 唯一约束）。
  - 建议后端：在 `apps/api/src/worker/main.ts` 扫描周期新增 `syncUnlockedSurprises`（调用 `NotebookSurpriseReader` 查找 `unlockAt <= now`、`revokedAt IS NULL`、对应 `entry.state = 'PUBLISHED'` 且 `withdrawnAt IS NULL` 的记录向接收成员写入中性唤醒通知；**若该书册此时正处于单方已确认合册态，同步清除或作废原单方确认并向双方发送 `VOLUME_SEAL_INVALIDATED` 重新核对提醒**）；在现有 `AnnualVolumeDetailDto` 的 `seal` 字段中**待扩展** `manifestSummary`（仅统计：已发布书页数、有效非受限珍藏引用数、**已到期可封存附页数**及季度分布，并提示“未发布草稿与未到期附页不纳入封存”）。
  - 建议前端：更新 `NotificationsView.vue` 支持跳转至 `/memories/notebooks/:spaceId?entry=:entryId`；更新 `NotebookBindingDeck.vue` 在合册确认按钮上方直接渲染可读清单明细。
- **最小验收标准（DoD）**：
  1. 隐藏附页到点后，Worker 扫描对指定接收方生成 1 条不含秘密载荷的中性提醒；若当时书册已有单方合册确认，同时自动失效该确认并提醒双方重新核对。
  2. 合册清单仅统计已发布页、有效非受限珍藏信件与已到期附页数；未发布草稿与未到期隐藏附页均不计入统计且不泄露存在性。

#### `U-18` 私人手记与年度书册脱敏静态归档导出（✅ 已实现 · ROLES-P1-06，2026-12-19）
- **权限与安全约束**：
  - `UserAuthGuard` 鉴权（匿名与 `admin_token` 统一 `401`）；私人手记导出严格限 `ownerId === user.id`；年度书册导出强制校验 `SharedSpaceAccess` 成员资格（非成员与跨书房 ID 统一 `404`），仅支持三种合法终态——**已合册封存态（`SEALED`）、期满只读冻结态（`FROZEN_UNSEALED`）及已终止只读归档态（`CLOSED_UNSEALED`，含因单向封锁降级的历史只读态）**（`OPEN` / `GRACE` 未终态返回 `409 ANNUAL_VOLUME_CONFLICT`）；响应显式设置 `Cache-Control: no-store`。
  - **强制实时复检与脱敏原则**：导出构造器在每次执行导出时**实时回表复检书册内所有珍藏明信片的最新合规状态**（`PostcardReader.resolveTreasured` 复用 `canTreasurePostcard` 口径，严禁任何导出缓存），彻底过滤：双方所有 `DRAFT`、对方已撤回书页原文（输出统一占位文本并清空标题与事件日期）、未到 `unlockAt` / 已撤销 / 引用已移除 / 越终态（含 `SEALED` 叠加结束或封锁）截止点的 `NotebookSurprise` 载荷、已被管理员限制（`RESTRICTED`）的珍藏明信片正文与时间（保留合规占位提示）及媒体 `mediaId` / 私密二进制路径，同时清洗多行标题/题词/说明以防 Markdown 结构注入。
- **代码锚点与改动范围**：
  - 后端：`MemoriesController`（`GET /api/v1/memories/personal/export`）、`MemoryService.exportPersonal`、`MemoryRepository.listAllByOwner`、`domain/personal-memory-export.ts`、`NotebookVolumesController`（`GET /api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/export`）、`NotebookVolumeExportService`、`domain/volume-export.ts`、`domain/annual-volume.ts`（`canExportAnnualVolume` 与 `unsealedSurpriseCutoffAt`）、`apps/api/src/common/memory-content.ts`（`renderSanitizedMemoryMarkdown` 与 `sanitizeSingleLineMarkdown`）。
  - 前端：`PersonalNotesView.vue`、`NotebookPrintSheet.vue`（与 `NotebookReader.vue`、`NotebookSpaceView.vue` 联动，空终态书册亦允许打开弹窗导出）、`apps/web/src/features/memories/archive-export.ts`、`toFriendlyVolumeExportMessage`。
- **最小验收标准（DoD）**：
  1. 书册处于 `SEALED`、`FROZEN_UNSEALED` 或因封锁导致的 `CLOSED_UNSEALED` 均可正常导出；存在对方未发布草稿、撤回页、未到期/越截止点附页或事后被置为 `RESTRICTED` 的珍藏明信片时，导出文件实时将其正文剥离为占位文本。
  2. 非书房成员访问导出接口统一返回 `404`，匿名与后台管理员凭据统一返回 `401`。

#### `U-19` 异步协作全事件站内通知中心（✅ 已实现 · PASS3-04A / ROLES-P1-05）
- **权限与安全约束**：
  - `UserAuthGuard` 鉴权；仅读写 `userId === user.id` 的通知记录；通知表始终不保存寄件人昵称、城市或正文摘要，仅存枚举事件类型与最小关联资源索引，由渲染层做中性跳转。
  - **举报匿名性防侧信道约束**：`POSTCARD_RESTRICTED`（发出明信片受限通知）必须经服务端**随机延迟窗口**异步派发（如写入 `deliverAfter` 由 Worker 延迟释放），且仅作脱敏合规提示，**严禁附带具体 `postcardId`、送达时间或收件人标识**，防止发件人结合 `U-14` 双城日记隐藏时间精确反推举报人。
- **代码锚点与改动范围**：
  - 现有锚点：`NotificationsView.vue`（`/notifications`）、`notifications.ts` store、`NotificationsController`（`GET /api/v1/notifications`、`GET /api/v1/notifications/unread-count`、`POST /api/v1/notifications/:id/dismiss`）、`NotificationService`、`NotificationWriter`。
  - 待改动范围：
    - 数据模型：**待扩展**枚举 `NotificationKind`（新增 `PASSAGE_INVITATION_RECEIVED`、`PASSAGE_INVITATION_RESPONDED`、`INVITATION_CANCELLED_SOURCE_INVALID`、`PENPAL_CONSENT_REQUESTED`、`SHARED_SPACE_INVITED`、`VOLUME_SEAL_INVALIDATED`、`DIARY_PAGE_CREATED`、`REPORT_RESOLVED`）与 `NotificationTargetType`（补齐 `PASSAGE`、`INVITATION`、`PENPAL`、`SHARED_SPACE`、`ANNUAL_VOLUME`、`DIARY`、`REPORT`）；在 `Notification` 表**待新增** `deliverAfter DateTime?` 字段（通知查询接口仅返回 `deliverAfter IS NULL OR deliverAfter <= NOW()` 的条目）。
    - 后端：在 `PassageInvitationService`（创建/接受/拒绝/来源失效取消）、`PenpalService`（单方请求）、`SharedSpaceService`（创建书房邀请）、`VolumeSealService`/`worker`（清单变化或附页解锁使单方合册确认失效）、`MemoryService.generateDueDiaries`（日记生成）、`ReportService.decide`（裁决后通知举报人；对于 `RESTRICT_POSTCARD`，写入带随机延迟 `deliverAfter` 且 `targetType = SYSTEM/NONE` 脱敏不含信件 ID 的 `POSTCARD_RESTRICTED` 通知）调用 `NotificationWriter` 异步幂等写入通知。
    - 前端：更新 `apps/web/src/features/notifications/messages.ts` 与 `NotificationsView.vue` 支持新通知类型的文案映射与安全路由跳转。
- **最小验收标准（DoD）**：
  1. 发起共途邀请、来源失效取消、信友请求、书房邀请、合册确认失效、双城日记生成或管理员处理举报后，对应接收方未读角标递增并可跳转；其中来源故事撤回与下架产生的取消通知文案完全一致。
  2. 管理员将某封明信片置为 `RESTRICTED` 后，发件人不会即时收到通知，在随机延迟到期后收到的通知不含具体信件 ID、收件人昵称或送达时间戳。
  3. 重复触发相同业务动作受 `Notification` 唯一约束 `@@unique([userId, kind, eventKey])` 保护，不产生重复通知。

#### `U-20` 安全举报、举报状态追踪与双向封锁管理（✅ 已实现 · ROLES-P0-10，2026-12-07）
- **权限与安全约束**：
  - `UserAuthGuard` 鉴权；用户只能查看 `reporterId === user.id` 的举报摘要，禁止查看被举报人内部备注或他人的举报；举报创建保留每日上限与单目标未决去重；明信片举报继续仅限本人已送达来信且在提交瞬间冻结 300 字证据；封锁/解封严格限操作本人记录，且不可封锁自己。
  - **全链路抗探测封锁降级编排**：单向封锁立即阻断新寄信、新邀请、新书房创建及相遇推荐，不向对方透露发起方与原因，且不删除已送达历史；各下游触点严格按规约降级——写信/发邀返回与“对方暂不接信”一致的中性提示（`U-04`、`U-11`）、在途信件到期转为 `DELIVERED_SUPPRESSED`（`U-05`）、待回应邀请对受邀方隐匿至自然 `EXPIRED` / 发起方主动封锁立即取消退草稿（`U-11`）、进行中共途伪装为“停泊”冻结通信（`U-12`）、既有双人书房统一降级为“已结束只读（`CLOSED_UNSEALED`）”并支持 `U-18` 脱敏导出（`U-16`）。
- **代码锚点与改动范围**：
  - 现有锚点：`StoryDetailView.vue`、`PostcardDetailView.vue`、`PassageDetailView.vue`、`SettingsView.vue`、`SafetyController`（`POST /api/v1/safety/reports`、`GET /api/v1/safety/reports/mine`、`GET/POST /api/v1/safety/blocks`、`DELETE /api/v1/safety/blocks/:userId`）、`ReportService`、`SafetyService`。
  - 已落地（ROLES-P0-10，2026-12-07；验收见 `specs/12-safety-and-moderation.md` SAFETY-13 与 `apps/api/test/integration/safety-report-tracking-and-block-orchestration.spec.ts`）：
    - 后端：`SafetyController` 新增 `GET /api/v1/safety/reports/mine`（`ReportRepository.listByReporter` + `ReportService.listMine` + `MyReportDto/MyReportListDto`，只返回 `id`, `targetType`, `reason`, `status`, `resolutionAction`, `createdAt`, `resolvedAt`，不返回私人证据或内部操作者）；`SafetyController` 与 `ReportsModerationController` 的 Swagger 描述已对齐 `STORY` 与 `POSTCARD`；`ReportService.decide` 裁决后经 `NotificationWriter` 向举报人发送 `REPORT_RESOLVED` 通知（PASS3-04A 落地，本票核验）；`SafetyService.block` 同事务联动 `PassageInvitationInvalidator.cancelPendingForBlockInTx`（`U-11`）与 `NotebookSealInvalidator.clearUnsealedConfirmationsForBlockInTx`（`U-16`，无环叶子模块 `notebook/invalidation/`，按 id 升序锁 `shared_spaces`，已 `SEALED` 年册不动，零通知）。
    - 前端：`SettingsView.vue` 挂载 `SettingsMyReportsCard.vue`「我提交的举报」只读状态列表（局部失败隔离，0 B 新增 scoped CSS）。
- **最小验收标准（DoD）**：
  1. 用户提交故事或明信片举报后可在设置页看到 `OPEN` 状态记录，管理员处理完毕后更新为 `DISMISSED` 或 `ACTIONED` 并收到 `REPORT_RESOLVED` 通知；用户 A 无权查询用户 B 的举报记录。
  2. 执行单向封锁后，受封锁方在写信、发起邀请、查看进行中共途与进入既有双人书房时均呈现中性降级态（无法通过接口差异或 `404` 反推已被封锁）。

---

### （三）管理员（`A-01` ～ `A-07`）

#### `A-01` 前台用户脱敏治理、能力限制单管控与独立管理员账号维护（✅ 已实现 · ROLES-P0-02 / 03）
- **权限与安全约束**：
  - **单仓双壳 + 四重物理隔离**：
    1. **前端布局与状态隔离**：同一 Vue 3 工程内以 `ClientShell`（`/*`）与 `AdminShell`（`/admin/*`，路由懒加载分包）物理隔离；状态层彻底拆分为 `useUserAuthStore` 与 `useAdminAuthStore`；管理台通过独立登录页 `/admin/login` 认证且跳过 C 端 `/onboarding`。
    2. **数据表与认证域隔离**：Prisma 物理分表 `users` 与 `admins`（分设 `SUPER_ADMIN | CONTENT_MODERATOR`，管理员无前台个人名片、无寄收信/共途/纪念册能力）；后端分别使用独立 JWT Secret（`USER_JWT_SECRET` / `ADMIN_JWT_SECRET`）与独立 HttpOnly Cookie（`user_token` / `admin_token`）；所有后台端点强制挂载互斥的 `AdminAuthGuard`（与 `AdminRolesGuard`，拒绝任何 C 端 `user_token`）；所有 C 端社交写接口拒绝 `admin_token`。
  - **前台用户治理与能力限制单约束**：查询严格白名单字段，绝不返回 `emailNormalized`、`passwordHash` 或私人通信正文；`AccountRestrictionOrder`（能力限制单）记录限制类型（`POSTING_RESTRICTED` / `INVITE_RESTRICTED` / `LOGIN_SUSPENDED`）、规范原因码、生效与到期时间及处置管理员，支持正交叠加、期满自动恢复与留痕提前解除；**签发 `INVITE_RESTRICTED` 或 `LOGIN_SUSPENDED` 时必须同事务作废该用户尚未获回应的待处理共途邀请并退回托管草稿（不中断已进入邮路的普通在途明信片）**。
  - **后台管理员账号池约束**：仅 `SUPER_ADMIN` 可创建、启停或调整管理员细分角色；硬禁止管理员停用或降级自身，且禁止停用或降级最后一名活跃 `SUPER_ADMIN`。
- **代码锚点与改动范围**：
  - 现有锚点：`apps/web/src/App.vue`、`apps/web/src/shared/stores/auth.ts`、`apps/web/src/shared/authz/roles.ts`、`AdminUsersView.vue`（`/admin/users`）、`AdminUsersController`（`GET /api/v1/admin/users`、`PATCH /api/v1/admin/users/:id/role`）、`RoleService`、`RoleRepository`、`apps/api/scripts/grant-role.mjs`。
  - 待改动范围（四重隔离重构 + 能力限制单 + 独立管理账号池）：
    - 数据模型：在 `schema.prisma` **待新增** `Admin`（`@@map("admins")`，含 `id`, `emailNormalized`, `displayName`, `passwordHash`, `role: SUPER_ADMIN | CONTENT_MODERATOR`, `isActive`, `createdAt`, `updatedAt`）及 `AdminAccountAuditLog`；从 `User` 表移除旧 `role` 字段及旧 `RoleChange` 联动关系；**待新增**不可篡改 `AccountRestrictionOrder` 模型（`id`, `userId`, `type`, `reasonCode`, `startsAt`, `expiresAt`, `liftedAt`, `liftedReason`, `actorAdminId`, `liftedByAdminId`, `createdAt`）。
    - 后端：
      - **建议新增**独立管理台认证控制器 `AdminAuthController`（`@Controller('admin/auth')`，签发 `admin_token` Cookie）、`AdminAuthGuard`、`AdminRolesGuard` 与 `@AdminRoles('SUPER_ADMIN' | 'CONTENT_MODERATOR')`；
      - 改造 `AdminUsersController`（切换为 `@UseGuards(AdminAuthGuard)`）：保留 `GET /api/v1/admin/users`，**移除**前后台角色互转端点 `PATCH /api/v1/admin/users/:id/role`，新增能力限制单接口 `GET /api/v1/admin/users/:id/restrictions`、`POST /api/v1/admin/users/:id/restrictions`、`POST /api/v1/admin/restrictions/:id/lift`（写入并在签发 `INVITE_RESTRICTED` / `LOGIN_SUSPENDED` 时同事务联动 `PassageInvitationService` 作废待回应发出邀请并解锁托管草稿）；在 `UserAuthGuard`、`StoryService.submitStory`、`EncounterService`、`PassageInvitationService` 接入实时有效限制单检查；
      - **建议新增** `AdminAccountsController`（`@Controller('admin/accounts')`，仅 `@AdminRoles('SUPER_ADMIN')` 可访问：`GET/POST /api/v1/admin/accounts`、`PATCH /api/v1/admin/accounts/:id`）用于维护独立管理员账号池；
      - 标记旧版 `RoleService`、`RoleRepository`、`apps/api/scripts/grant-role.mjs` 为旧单表架构遗留代码待清理/替换为管理员初始化脚本。
    - 前端：重构 `App.vue` 为 `ClientShell` / `AdminShell` 并拆分 `useUserAuthStore` 与 `useAdminAuthStore`；新增 `/admin/login`；扩展 `AdminUsersView.vue` 为脱敏列表 + 能力限制单签发/解除抽屉；**建议新增** `AdminAccountsView.vue`（`/admin/accounts`）管理独立管理员池。
- **最小验收标准（DoD）**：
  1. 用 C 端 `user_token` 请求任意 `/api/v1/admin/*` 接口被 `AdminAuthGuard` 拒绝；用 `admin_token` 请求 C 端发信/建手记/投故事接口被 `UserAuthGuard` 拒绝；`CONTENT_MODERATOR` 请求 `/api/v1/admin/accounts` 返回 `403`。
  2. 为存在待回应发出共途邀请的用户签发 `INVITE_RESTRICTED` 限制单后，其待回应邀请同事务作废且托管草稿退回草稿箱，限制期满后无需人工干预自动恢复发邀能力；普通在途信件不受 `LOGIN_SUSPENDED` 中断。
  3. 管理员尝试停用/降级自己或最后一名活跃 `SUPER_ADMIN` 被服务端硬拒绝。

#### `A-02` 故事审核队列与已发布故事巡检下架（✅ 已实现 · ROLES-P0-08）
- **权限与安全约束**：
  - 强制 `@UseGuards(AdminAuthGuard)`（允许 `SUPER_ADMIN` 与 `CONTENT_MODERATOR`）；因前后台账号池物理隔离，管理员无法在前台投稿，从结构上彻底杜绝自审自处与前台社交利益冲突；下架操作复用事务并写入 `StoryReviewAction` 审计且异步推送通知。
  - **取消同城候补**：移除 `maxActivePerCity` 校验与队列占位逻辑；审核通过直接设置 `publishedAt = now` 并调用统一 `EmbeddingService` 生成 `Story.storyEmbedding` 索引。
  - **下架同事务强一致性**：管理员执行 `REMOVE` 下架时，必须在同一数据库事务内将 `Story.storyEmbedding` 置为 `NULL`、自动作废所有源自该故事的 `PENDING` 共途邀请并解锁退回托管草稿（不中断基于该故事已正式成立的既有共途）。
- **代码锚点与改动范围**：
  - 现有锚点：`ModerationView.vue`（`/admin/moderation`）、`ModerationController`（`GET /api/v1/moderation/queue`、`POST /api/v1/moderation/stories/:id/decision`）、`StoryService`、`StoryRepository`。
  - 待改动范围：
    - 数据模型：在 `Story` **待新增** `privacyFlags Json?`（存储本地隐私风险预检命中的脱敏标签类别如 `["CONTACT_INFO"]`，绝不存储原文）。
    - 后端：将 `ModerationController` 鉴权升级为 `AdminAuthGuard`；改造 `StoryRepository.decideStory`（移除 `maxActivePerCity` 与 `promoteNextLocked`）及 `StoryService.submitStory` / `StoryRepository.submitOwned`（写入 `privacyFlags`）；在 `StoryService.decideStory` 通过审核时调用统一 `EmbeddingService` 写入待新增列 `Story.storyEmbedding`，`REMOVE` 下架时在**同一数据库事务内**将 `storyEmbedding` 置为 `NULL` 并联动 `PassageInvitationService` 作废待回应邀请、释放托管草稿、通知发起方；在 `ModerationController` 新增 `GET /api/v1/moderation/stories/published`（支持按 `cityId`、时间筛选已公开故事，供巡检后调用 `REMOVE` 下架）。
    - 前端：更新 `ModerationView.vue` 在待审卡片显示只读风险标签徽章，并增加“待审核队列 / 已发布故事巡检”双标签切换。
- **最小验收标准（DoD）**：
  1. 待审队列中带有联系方式/细粒度地址嫌疑的故事正确显示只读风险标签；管理员通过后该故事立即具备 `publishedAt` 并可通过语义搜索召回。
  2. 管理员在“已发布故事巡检”列表主动下架故事后，公开端与语义检索即刻不可见，源自该故事的 `PENDING` 邀请同事务作废且托管草稿解锁，而基于该故事已成立的 `ACTIVE` 共途仍可正常通信。

#### `A-03` 举报处理与同目标聚合分诊（✅ 已实现 · P0 ROLES-P0-10；P1 ROLES-P1-07）
- **权限与安全约束**：
  - 强制 `@UseGuards(AdminAuthGuard)`（允许 `SUPER_ADMIN` 与 `CONTENT_MODERATOR`）；读取私人证据强制单条按举报 ID 打开、写入 `ReportEvidenceAccess` 只追加记录（审计端不展示原明信片与举报人标识），且超过 30 天（`expiresAt <= now`）返回 `410`。
  - **裁决 `RESTRICT_POSTCARD` 全派生视图一致性联动**：将私人明信片置为 `RESTRICTED` 时，必须保证以下全链路一致性：
    - `U-06` 邮局按月档案与详情：降级展示合规占位提示；
    - `U-14` 双城日记：整页隐藏（`HIDDEN_BY_RESTRICTION`）且禁止对端未受限信件退回重配；
    - `U-16` 双人书房珍藏：合册前自动排除出清单与哈希，合册后阅读鉴权层实时替换为占位；
    - `U-18` 脱敏归档导出：每次导出实时回表剥离正文为占位；
    - `U-19` / `U-20` 通知：经服务端随机延迟窗口向发件人发送不含明信片 ID、送达时间及收件人标识的脱敏合规通知，并向举报人回传 `REPORT_RESOLVED` 状态。
- **代码锚点与改动范围**：
  - 现有锚点：`ReportsView.vue`（`/admin/moderation/reports`）、`ReportsModerationController`（`GET /api/v1/moderation/reports`、`GET /api/v1/moderation/reports/:id/evidence`、`POST /api/v1/moderation/reports/:id/decision`）、`ReportService`、`ReportEvidenceRepository`。
  - 改动范围：
    - 核心合规对齐（P0，✅ 已落地）：`ReportsModerationController` 已使用 `@UseGuards(AdminAuthGuard, AdminRolesGuard)` + `@AdminRoles('SUPER_ADMIN','CONTENT_MODERATOR')`（roles-p0/02 落地）；`ReportService.decide` 裁决 `RESTRICT_POSTCARD` 后按 `U-19` 规则写入随机延迟脱敏 `POSTCARD_RESTRICTED` 通知并向举报人写 `REPORT_RESOLVED`（PASS3-04A 落地）；`U-06`/`U-14`/`U-16` 全视图一致性经 ROLES-P0-06/09/10 集成与 E2E 核验（`moderation-restriction-consistency.spec.ts`、`postcard-reports.spec.ts`、`memories-diaries.spec.ts`、`notebook-seal-manifest.spec.ts`）。`U-18` 脱敏导出联动随 `U-18` 票据实现。
    - 聚合分诊增强（P1 答辩加分，✅ 已落地 · ROLES-P1-07）：扩展 `GET /api/v1/moderation/reports` 支持可选 `grouped=true` 按 `(targetType, targetId)` 返回关联未决举报聚合计数与批次信息，新增 `POST /api/v1/moderation/reports/batch-decision` 对同目标所有 `OPEN` 举报在事务内同步裁决并逐条通知举报人；更新 `ReportsView.vue` 展示分组折叠徽章与同目标批量裁决选项（仍维持私人明信片证据按单条举报 ID 查阅与 30 天过期防线）。
- **最小验收标准（DoD）**：
  1. 管理员将某明信片置为 `RESTRICTED` 后，邮局档案降级占位、双城日记隐藏且对端未受限信件不被重配、书房与导出实时剥离正文，发件人仅在随机延迟后收到脱敏提醒。
  2. （P1 聚合分诊）3 名用户举报同一篇公开故事时，后台队列可按目标折叠聚合显示，管理员一次处置即可同步完结这 3 条举报并通知 3 位举报人。
  3. 私人明信片证据每次点击查阅均使 `viewCount` 递增并在 `evidence_access_log` 生成一条只追加记录；超过 30 天后读取返回 `410`。

#### `A-04` 世界来信公有领域声明式种子库与上下架管控（✅ 已实现 · ROLES-P0-11）
- **权限与安全约束**：
  - 强制 `@UseGuards(AdminAuthGuard)`；内容源收敛为仓库内静态声明式**公有领域（Public Domain）种子库**（30～60 篇经典书信，每篇静态标注 `author`、`public_domain_basis`、`license_ref`、`publish_date` 与离线预计算静态向量），通过单一幂等 CLI 命令导入；后台仅保留极简“一键下架 / 恢复上线”状态切换能力（每次切换同步写入只追加 `LiteratureAuditRecord`），**不再建设复杂的版权凭证录入表单与拖拽排期工作台**。
- **代码锚点与改动范围**：
  - 现有底层锚点：`LiteraryWork`、`LiteraryVersion`、`LiteraryPublicGrant`、`DailyIssue`、`LiteratureAuditRecord`、`LiteratureRotationService`、`LiteraturePublicService`；**已清理旧离线采编/审批残留**：已移除 `apps/api/src/modules/literature/approval/`、`apps/api/src/modules/literature/source/`、`apps/api/src/modules/literature/repositories/literature-admin.repository.ts`、`apps/api/src/tools/literature-admin.ts`、`apps/api/src/tools/curate-literature.ts` 及对应 7 份单元测试/集成测试文件与 5 条脚本；`LiteratureSyncService`、`literature-sync.repository.ts` 与 `apps/api/src/tools/sync-literature.ts` 已随 ROLES-P0-11 移除，由声明式种子脚本替换，Worker 仅保留 `LiteratureScanScheduler` 驱动 `ensureCurrentIssue`）。
  - **种子脚本（已落地）**：在仓库 `apps/api/prisma/seeds/world-letters/` 维护声明式 JSON 种子包（`works.json` 36 篇 + `static-embeddings.json` 离线预计算 1536 维单位向量）；`apps/api/scripts/seed-world-letters.mts` 经根 `package.json` 的 `"seed:world-letters"` 脚本幂等写入 `LiteraryWork`、`LiteraryVersion`（含 `staticEmbedding`）、`LiteraryApproval`、`LiteraryPublicGrant` 及当日 `DailyIssue`；已被管理员下架的作品重跑种子不复活。
  - **后台控制器与视图（已落地）**：`LiteratureModerationController`（`@Controller('admin/literature')` `@UseGuards(AdminAuthGuard, AdminRolesGuard)`）提供极简接口：
    - `GET /api/v1/admin/literature`（列表展示作品标题、作者、公有领域依据、是否下架及上线状态）
    - `POST /api/v1/admin/literature/:workId/takedown`（一键下架，撤回当前公开授权并写入 `LiteratureAuditRecord`）
    - `POST /api/v1/admin/literature/:workId/restore`（恢复上线并写入 `LiteratureAuditRecord`）
    在 `apps/web/src/features/moderation/views/LiteratureModerationView.vue` 的极简视图（路由 `/admin/moderation/literature`，置于 `AdminShell` 下）已落地。
- **最小验收标准（DoD）**：
  1. 执行 `pnpm seed:world-letters` 可重复幂等导入声明式公有领域作品与静态向量，不产生重复数据，也不调用任何外部 Embedding API。
  2. 管理员在后台点击某作品“一键下架”后，公开文学档案、当日/历史阅读及 `U-10` 相似推荐即时过滤或返回 `404`，且 `literature_audit_records` 写入只追加记录；点击“恢复上线”后即时恢复可见并再记一笔审计。

#### `A-05` 多维度只读审计日志检索中心（✅ 已实现 · ROLES-P0-12）
- **权限与安全约束**：
  - 强制 `@UseGuards(AdminAuthGuard)`；仅提供只读分页与过滤查询，严禁提供任何更新、删除或包含私人正文、邮箱的导出接口。
  - **隐私反推防护约束**：第 4 类“私人明信片举报冻结证据查阅留痕”**仅记录脱敏举报案件编号与查阅管理员 ID，严禁存储或展示原明信片 ID、举报人 ID 或摘要正文**，防止通过审计日志反推举报关系链。
- **代码锚点与改动范围**：
  - 现有锚点：旧 `RoleChangesView.vue` 与 `GET /api/v1/admin/role-changes` 已随 roles-p0 早期票据清理，仓内无残留；本能力由 `AdminAuditModule`（`apps/api/src/modules/admin-audit/`）与 `AdminAuditView.vue`（`/admin/audit`）落地，六类审计检索（含随 `ROLES-P1-09` 接入的词表审计）均已可用。
  - 实现范围（已在目标环境经全量 verify 验收）：
    - 后端：`AdminAuditModule`（`apps/api/src/modules/admin-audit/`）提供 `AdminAuditController`（`@Controller('admin/audit')` `@UseGuards(AdminAuthGuard)`），替代旧版单表角色变更接口，统一开放**六类只追加只读检索端点**：
      1. `GET /api/v1/admin/audit/admin-accounts`（`AdminAccountAuditLog`：后台管理员账号启停与角色权限变更）
      2. `GET /api/v1/admin/audit/restrictions`（`AccountRestrictionOrder`：前台用户能力限制单签发与提前解除）
      3. `GET /api/v1/admin/audit/story-reviews`（`StoryReviewAction`：城市故事审核与巡检下架）
      4. `GET /api/v1/admin/audit/evidence-access`（`ReportEvidenceAccess`：仅返回脱敏 `reportId`、查阅管理员与查阅时间，不返回 `postcardId`、`reporterId` 或摘要正文）
      5. `GET /api/v1/admin/audit/literature`（`LiteratureAuditRecord`：世界来信作品下架与恢复上线）
      6. `GET /api/v1/admin/audit/taxonomy`（已随 `ROLES-P1-09` 接入 `PlatformTaxonomyAudit` 只读检索，返回 `available: true`）
    - 前端：`AdminAuditView.vue`（路由 `/admin/audit`，置于 `AdminShell` 懒加载）提供六大类审计选项卡与时间范围/操作人/操作类型/目标对象检索条。
- **最小验收标准（DoD）**：
  1. 管理员执行后台账号维护、能力限制单签发/解除、故事审核下架、私人证据查阅、世界来信上下架及词表配置后，六类日志均可按操作人与时间窗口在审计中心精准检出。
  2. `evidence-access` 审计响应中绝对不包含 `postcardId`、`reporterId`、用户邮箱或 300 字取证摘要。

#### `A-06` 脱敏运行态势与慢邮时效统计看板（✅ 已实现 · ROLES-P1-08）
- **权限与安全约束**：
  - 强制 `@UseGuards(AdminAuthGuard)`；**离线聚合与防差分推断约束**：所有看板指标必须基于**小时级或 T+1 离线脱敏聚合视图/快照表**读取（禁止直连实时业务明细表做高并发在线扫描），严禁读取任何文本正文或按邮箱分组；当单一城市或单一时效区间样本量低于安全阈值（如 `< 5`）时，自动执行**小样本脱敏归并**（归入“其他”或隐匿精确数值），防范低活跃场景下的计数跳变反推个体通信行为。
- **代码锚点与改动范围**：
  - 建议数据模型与 Worker：**待新增**离线聚合快照表（如 `DailyOperationalMetric` / `CityDeliveryBucketSnapshot`），在 `apps/api/src/worker/main.ts` 增加小时级/T+1 聚合任务定时刷新计数与分位数。
  - 建议后端：新建 `AdminMetricsController`（`@Controller('admin/metrics')` `@UseGuards(AdminAuthGuard)`：`GET /api/v1/admin/metrics/overview`、`GET /api/v1/admin/metrics/delivery-distribution`），只读取离线快照并在序列化层实施 `< 5` 小样本脱敏归并。
  - 建议前端：在 `apps/web/src/features/admin/views/` **建议新增** `AdminDashboardView.vue`（路由 `/admin/dashboard`），用轻量纯 CSS/SVG 图表展示指标（严格遵守 `scripts/check-web-bundle.mjs` 体积预算）。
- **最小验收标准（DoD）**：
  1. 看板接口不直接查询 `postcards`/`stories` 实时行，即时发信或下架不会引起看板计数毫秒级跳变；某城市或时效区间样本量 `< 5` 时自动归并或隐匿精确值。
  2. 前端打包体积继续严格满足 `pnpm check:web-bundle` 门禁预算。

#### `A-07` 兴趣话题与语言词表动态配置（✅ 已实现 · ROLES-P1-09）
- **权限与安全约束**：
  - 强制 `@UseGuards(AdminAuthGuard)` 修改；公开读取启用词表接口对访客/C 端开放；停用旧词条实行软停用（`isActive = false`），保证已有用户偏好中的历史词条平滑兼容不报错；**所有词表增删改停用操作必须同步写入不可篡改审计日志（接入 `A-05` 第 6 类审计）**。
- **代码锚点与改动范围**：
  - 现有锚点：当前硬编码于 `apps/api/src/common/identity/encounter-options.ts`（`TOPIC_VOCAB`、`LANGUAGE_OPTIONS`）与前端 `apps/web/src/shared/profile/topics.ts`。
  - 待改动范围：
    - 数据模型：**待新增** `PlatformTaxonomy` 模型（`id`, `kind: TOPIC | LANGUAGE`, `code`, `label`, `isActive`, `sortOrder`, `updatedAt`）与 `PlatformTaxonomyAudit` 模型（`id`, `taxonomyId`, `action`, `actorAdminId`, `beforeJson`, `afterJson`, `createdAt`），并初始化迁移预置现有 27 个话题与 12 种语言。
    - 后端：**建议新增** `TaxonomyModule`（公开只读 `GET /api/v1/taxonomy`，管理台写接口 `@UseGuards(AdminAuthGuard)` `POST /api/v1/admin/taxonomy`、`PATCH /api/v1/admin/taxonomy/:id`，同事务写 `PlatformTaxonomyAudit`），并让 `ProfileService` 校验改为读取缓存/数据库有效词表。
    - 前端：在管理台新增词表配置面板；改造 `OnboardingView.vue`、`EncounterPreferencesForm.vue`、`TopicTagPicker.vue` 从 `/api/v1/taxonomy` 动态加载启用项。
- **最小验收标准（DoD）**：
  1. 管理员新增或停用某兴趣话题后，新用户名片引导页即刻同步变化，`PlatformTaxonomyAudit` 生成对应记录并可在 `A-05` 审计中心检出，老用户已选被停用词条读取不报错。
  2. C 端普通用户请求词表写接口被 `AdminAuthGuard` 拦截拒绝。

---

## 三、跨模块核心技术基建与状态收口规约

### 1. 单仓双壳 + 四重物理隔离基线
- **前端双壳与双 Store**：在 `apps/web/src/App.vue` 拆出独立 `ClientShell`（`/*`）与 `AdminShell`（`/admin/*` 路由懒加载分包）；将 `apps/web/src/shared/stores/auth.ts` 拆分为 `useUserAuthStore` 与 `useAdminAuthStore`，消除前后台状态串用与管理员进入 C 端导航问题。
- **后端分表、双秘钥与互斥守卫**：`schema.prisma` 中以 `users` 与 `admins`（`SUPER_ADMIN | CONTENT_MODERATOR`）物理分表；环境变量拆分 `USER_JWT_SECRET` 与 `ADMIN_JWT_SECRET`；Cookie 拆分 `user_token` 与 `admin_token`；守卫拆分互斥的 `UserAuthGuard`（及建议新增 `OptionalUserAuthGuard`）与 `AdminAuthGuard` + `AdminRolesGuard`。
- **规范同步状态**：上述四重物理隔离架构已替代 `AGENTS.md`、`docs/architecture.md` 与 `specs/15-roles-and-permissions.md` 中的旧单表 `User.role` 模型，规范文件与代码清理（旧 `RoleService`/`RoleRepository`/`RoleChange`/`grant-role.mjs`）均已完成。

### 2. 统一 `pgvector` 向量引擎分层落位与隐私隔离底线
1. **PostgreSQL `pgvector` 扩展与迁移策略**：
   - 在显式 Prisma 迁移中启用 `CREATE EXTENSION IF NOT EXISTS vector;`。
   - 在 `Profile`（`profiles.profile_embedding`，对应业务逻辑名 `user_profiles`）、`Story`（`stories.story_embedding`，对应逻辑名 `city_stories`）、`LiteraryVersion`（`literary_versions.static_embedding`）新增统一维度的 `Unsupported("vector(dim)")?` 列，其中 `Story` 配合部分 HNSW 索引（仅索引 `review_status = 'APPROVED' AND archived_at IS NULL AND public_consent_at IS NOT NULL AND story_embedding IS NOT NULL`）。
2. **统一 `EmbeddingService` 与零线上调用分级**：
   - 新增独立共享模块 `apps/api/src/modules/embedding/` 暴露唯一抽象 `EmbeddingService`（对接同一兼容 OpenAI 格式的轻量向量接口或本地单模型，测试与 `pnpm verify` 环境通过 `EMBEDDING_PROVIDER=mock` 隔离外网）。
   - **分层策略**：`U-08`/`A-02`（城市故事语义搜索）与 `U-07`（每日相遇日级快照排序）复用同一 `EmbeddingService`；**故事撤回/下架必须在同一数据库事务内同步置 `story_embedding = NULL`** 消除幽灵召回。`U-10`/`A-04`（世界来信）**不调用线上 Embedding API**，仅随声明式种子库写入离线预计算静态向量或用标签回退过滤。
3. **绝对隐私隔离底线**：
   - 仅允许对已公开审核通过的城市故事、已公开经典文学及用户明确参与相遇的名片公开/半公开摘要（`bio` + `topicTags` + `languages`）做向量化；严禁任何状态下的私人明信片、私人手记、共同手帐、隐藏附页及 `email`/`gender`/`ageBand` 进入外部 Embedding 请求。

### 3. 跨角色异步边界状态收口技术映射表

| 触发事件 | 受影响实体 | 确定性目标状态 | 核心技术实现落点 |
| :--- | :--- | :--- | :--- |
| 单向封锁（`U-20`） | 在途明信片（`U-05`） | `DELIVERED_SUPPRESSED` | `PostcardDeliveryService` / `deliverDue` 锁内复检 `user_blocks`，不通知、不入 `DiaryPage`、不推动完成、解封不补发 |
| 单向封锁（`U-20`） | 待回应邀请（`U-11`） | 受邀隐匿 → 自然 `EXPIRED` / 发起即撤 | `PassageInvitationRepository.list` 过滤受邀隐匿；`SafetyService.block` 联动取消发起方 `PENDING` 邀请并退草稿 |
| 单向封锁（`U-20`） | 进行中共途 / 未合册书房 | 静默停通信（伪装停泊）/ `CLOSED_UNSEALED` | `PassageService` 伪装 `PAUSED`；`SharedSpaceAccess.read` 放行只读浏览与 `U-18` 导出，阻断写入与合册；`SafetyService.block` 同事务经 `NotebookSealInvalidator` 清理未决单方合册确认（已 `SEALED` 保留，零通知） |
| 管理员限制单（`A-01`） | 发起方待回应邀请（`U-11`） | `CANCELLED_BY_RESTRICTION` | 签发 `INVITE_RESTRICTED`/`LOGIN_SUSPENDED` 同事务作废待回应发出邀请并退草稿；不中断既有在途普通信件 |
| 明信片受限（`A-03`） | 邮局档案 / 双城日记（`U-06`, `U-14`） | 档案合规占位 / `HIDDEN_BY_RESTRICTION` | `listArchivePage` 纳入已送达受限占位；`DiaryPage` 隐藏且保持配对记录不退回重配 |
| 明信片受限（`A-03`） | 书房珍藏 / 归档导出（`U-16`, `U-18`） | 合册前排除 / 合册后墓碑占位 | `manifestFacts` 排除未合册受限引用；阅读与 `U-18` 导出实时回表复检 `Postcard.status` |
| 书册写变更 / 附页到期 | 单方已确认合册（`U-16`, `U-17`） | 确认记录失效清空 | `VolumeSealService.confirm` 锁内按实时 `NOW()` 复算 `manifestHash`；Worker 附页解锁联动清理旧确认并发送 `VOLUME_SEAL_INVALIDATED` |
| 整理期届满未双签 | 年度书册（`U-16`） | `FROZEN_UNSEALED` | `domain/annual-volume.ts` 仅允许 `GRACE` 确认；期满转只读可导出并使草稿与未到期附页失效 |
| 故事撤回 / 下架（`U-08`, `A-02`） | 向量 / 待回应邀请 / 既有共途 | 向量置 `NULL` / 邀请作废退草稿 / 共途降级继续 | 单库事务清向量并作废 `PENDING` 邀请、发中性通知；关闭 `inviteOptIn` 不影响存量邀请；既有共途解耦继续 |

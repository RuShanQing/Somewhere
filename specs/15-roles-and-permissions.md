# ROLE · 账号角色与后台权限

**状态：已落地基线（2026-12-24）——单仓双壳 + 前后台认证域四重物理隔离。** 业务口径基准为 `docs/proposal_roles_final.md`，技术落地对照为 `docs/roles_dev_spec.md`；架构决策见 [ADR-0015](../docs/adr/0015-dual-shell-and-auth-domain-isolation.md)（四重物理隔离）与 [ADR-0016](../docs/adr/0016-unified-pgvector-and-privacy-boundary.md)（统一 `pgvector` 与公私域隔离）。

**已落地范围（`ROLES-P0-01`～`12`、`ROLES-P1-07`～`09`）：** `admins` 分表（`SUPER_ADMIN | CONTENT_MODERATOR`）、`admin_account_audit_logs` 审计、`USER_JWT_SECRET` / `ADMIN_JWT_SECRET` 双 Secret、`user_token` / `admin_token` 双 Cookie、`UserAuthGuard` / `AdminAuthGuard` + `AdminRolesGuard` 互斥守卫、独立管理台认证（`/api/v1/admin/auth/*`）与仅 `SUPER_ADMIN` 可维护的账号池（`/api/v1/admin/accounts`）、前端双壳双 Store、能力限制单（`ROLES-P0-03`）、六类审计检索中心（`ROLES-P0-12` + `ROLES-P1-09` 词表审计）、同目标举报聚合分诊（`ROLES-P1-07`）、离线脱敏运行看板（`ROLES-P1-08`）与动态词表配置（`ROLES-P1-09`）均已落地；旧单表遗留（`users.role`、`SessionGuard` / `RolesGuard`、`PATCH /admin/users/:id/role`、`role_changes`、`grant-role.mjs`）已清理。

**关联规范：**
- [02-auth.md](02-auth.md)（C 端认证；目标口径另见 `docs/roles_dev_spec.md` `U-01` / `U-02`）
- [12-safety-and-moderation.md](12-safety-and-moderation.md)（审核、举报与证据最小化）
- `docs/architecture.md` §8 / §13、`docs/testing.md`

## ROLE-01 目标

1. 把「未登录访客」「普通用户」「管理员」三类业务角色分开（对应 `docs/proposal_roles_final.md` 的 `G-*` / `U-*` / `A-*`）。
2. 以**物理隔离**而非权限蕴含落实职责分离（SoD）：管理员与普通用户运行于不同账号池、不同认证域，从源头杜绝自审自处与前后台角色混用。
3. 保持最小权限与可追溯授权：全部角色 / 权限变更与后台敏感操作写只追加审计。
4. 明确后台角色不能绕过原有的私人内容边界。

## ROLE-02 角色定义

| 角色 | 标识 / 账号池 | 说明 | 是否存库 |
|---|---|---|---|
| 未登录访客 | `GUEST`（无账号池） | 只代表没有有效会话；公共广场匿名只读 | **否** |
| 普通用户 | `users` 表 | 平台核心社交与记忆创作主体（寄信、收信、共途、信友、纪念册） | 是 |
| 超级管理员 | `admins` 表 · `SUPER_ADMIN` | 全部后台治理能力 + 独立管理员账号池维护 | 是 |
| 内容审核员 | `admins` 表 · `CONTENT_MODERATOR` | 故事审核、举报裁决、用户脱敏治理与能力限制单等后台治理能力；**不可**维护管理员账号池 | 是 |

### ROLE-02.1 GUEST（未登录访客）

`GUEST` 不是正式账号角色，不写入任何表，不创建 guest 行，也不发放会话或 Cookie。

- 匿名可只读已审核公开的城市故事、世界记忆地图聚合、世界来信期刊与档案、城市目录与头像部件目录（`docs/roles_dev_spec.md` `G-01`）。
- 触发受限交互时引导 C 端登录 / 注册并支持白名单校验的原路回跳；访问失效或未公开资源统一返回无差异 `404` 降级，固定回跳公共发现首页或文学档案根目录（`G-02`，抗存在性探测）。
- 匿名访问邮局、共途、信友、纪念册等私人资源返回 401；访问 `/api/v1/admin/*` 返回 401。
- 前端登录引导只是体验；后端鉴权是唯一事实源。

### ROLE-02.2 普通用户（`users`）

普通用户运行于独立 C 端布局壳（`ClientShell`）与 `users` 账号池，拥有现有 Spec 规定的全部普通业务权限：

- 邮局：草稿、寄出、收信、在途状态、按月通信档案；
- 发现：浏览公开故事、发布自己的故事、每日相遇推荐（目标口径为 `U-07` 统一 `pgvector` 日级快照，见 ADR-0016）；
- 共途：邀请、参与、停泊 / 续程 / 完成 / 提前结束 / 收纳；
- 信友：双方同意后的长期通信许可；
- 纪念册：双城日记、私人手记、共同手帐（书房 / 年册 / 书页 / 隐藏附页）。

普通用户凭证（`user_token`）不能访问任何后台治理接口；`users` 表不再携带后台角色字段。

### ROLE-02.3 管理员（`admins`：`SUPER_ADMIN | CONTENT_MODERATOR`）

管理员运行于独立管理台布局壳（`AdminShell`，`/admin/*`）、独立认证域与物理隔离的 `admins` 账号池，经独立登录页 `/admin/login` 认证，跳过 C 端 `/onboarding`。

职责（两种细分角色共有，除账号池维护外）：

- 前台用户脱敏检索与能力限制单签发 / 解除（`A-01`）；
- 城市故事审核队列与已发布故事巡检下架（`A-02`）；
- 举报受理裁决与私人明信片冻结证据的最小化读取（`A-03`）；
- 世界来信公有领域种子库一键下架 / 恢复上线（`A-04`）；
- 六类只追加审计日志只读检索（`A-05`）、脱敏运行看板（`A-06`）、词表配置（`A-07`）。

仅 `SUPER_ADMIN`：创建、启停管理员账号与调整细分角色（`/api/v1/admin/accounts`）。

限制（不可协商）：

- **禁止参与前台社交**：管理员无前台个人名片，无寄收信、共途、信友、纪念册能力；仅可按访客态只读浏览公共广场。所有 C 端社交写接口对 `admin_token` 一律拒绝。
- **不能查看其他用户的邮箱**：后台用户检索严格白名单字段，不返回 email 明文、掩码、哈希或域名，也不返回 `passwordHash` 或私人通信正文。
- **不能无条件读取私人内容**：私人明信片、共同日记（双城日记）、私人手记、共同手帐、隐藏附页均不因管理员身份开放；举报证据读取是独立、最小、受审计的流程（单条按举报 ID 打开、300 字冻结摘要、30 天时效、每次查阅写只追加日志）。
- 不能绕过审核、送达、封锁或记忆授权规则。
- 不能在没有审计的情况下变更角色 / 权限或执行敏感管理操作。
- **禁止停用或降级自身**，禁止停用或降级**最后一名活跃 `SUPER_ADMIN`**。
- 因账号池物理隔离，管理员无法成为前台涉案当事方，自审自处从结构上不可能。

## ROLE-03 角色模型决策

### ROLE-03.1 四重物理隔离（取代单枚举 + 权限蕴含）

旧版 `users.role` 单枚举与 `ADMIN ⊇ USER` 权限蕴含**废弃**。目标基线在四个维度物理隔离：

| 维度 | C 端 | 管理台 |
|---|---|---|
| 数据表 | `users`（无角色字段） | `admins`（`role: SUPER_ADMIN \| CONTENT_MODERATOR`） |
| JWT Secret | `USER_JWT_SECRET` | `ADMIN_JWT_SECRET` |
| HttpOnly Cookie | `user_token` | `admin_token` |
| 鉴权守卫 | `UserAuthGuard`（及可选 `OptionalUserAuthGuard`） | `AdminAuthGuard` + `AdminRolesGuard`（`@AdminRoles(...)`） |

前端配套：`ClientShell`（`/*`）与 `AdminShell`（`/admin/*`，路由懒加载分包）双壳；`useUserAuthStore` 与 `useAdminAuthStore` 双状态仓库，消除前后台状态串用。

### ROLE-03.2 互斥与禁止互转

- 携带 `admin_token` 访问 C 端认证接口（如 `/api/v1/auth/me`）或任何 C 端社交写接口，被 `UserAuthGuard` 拒绝（401 / 403）；携带 `user_token` 访问任何 `/api/v1/admin/*` 接口，被 `AdminAuthGuard` 拒绝。
- **不提供前后台角色互转端点**：旧 `PATCH /api/v1/admin/users/:id/role` 移除；普通用户不能经任何接口升级为管理员，管理员账号只能由 `SUPER_ADMIN` 在独立账号池内创建。
- 不支持一人同时持有两池账号身份关联；不引入 `user_roles` 多角色表或通用 RBAC 权限树。
- `CONTENT_MODERATOR` 请求管理员账号池接口返回 403。

### ROLE-03.3 角色生效与审计

- 管理员细分角色与启停状态每次请求从 `admins` 表解析；变更后下一次请求立即生效。
- 管理员账号创建、启停与角色调整与 `AdminAccountAuditLog` 审计同事务；能力限制单签发 / 解除、故事审核、证据查阅、世界来信上下架、词表变更均写对应只追加审计（六类审计检索见 `docs/roles_dev_spec.md` `A-05`）。
- C 端单会话顶替失效、会话吊销（jti 校验）等认证域规则见 `docs/roles_dev_spec.md` `U-01`。

## ROLE-04 权限矩阵

| 能力 | GUEST | 普通用户（`users`） | CONTENT_MODERATOR | SUPER_ADMIN |
|---|---|---|---|---|
| 浏览公开故事 / 地图 / 世界来信 | 允许 | 允许 | 允许（访客态只读） | 允许（访客态只读） |
| 发布故事、寄收信、共途、信友、纪念册 | 禁止 | 允许 | **禁止** | **禁止** |
| 故事审核 / 巡检下架 | 禁止 | 禁止 | 允许 | 允许 |
| 举报裁决 / 读取冻结证据 | 禁止 | 禁止 | 允许（最小化 + 审计） | 允许（最小化 + 审计） |
| 前台用户脱敏检索 / 能力限制单 | 禁止 | 禁止 | 允许 | 允许 |
| 管理员账号池维护（创建 / 启停 / 调角色） | 禁止 | 禁止 | **禁止** | 允许（禁自身与最后一名） |
| 审计日志只读检索 | 禁止 | 禁止 | 允许 | 允许 |
| 词表配置 / 运行看板 | 禁止 | 禁止 | 允许（看板只读脱敏聚合） | 允许 |
| 查看其他用户邮箱 | 禁止 | 禁止 | **禁止** | **禁止** |
| 无条件读取他人私人明信片 / 日记 / 手记 / 手帐 | 禁止 | 禁止 | **禁止** | **禁止** |

说明：

- 管理员**不再是**普通用户的超集；两池权限互不蕴含。
- 后台角色不改变任何普通业务接口的私人内容可见性。
- 前端隐藏按钮只影响体验，不构成权限控制。

## ROLE-05 数据模型

### ROLE-05.1 现行模型（已随 `roles-p0/02`、`03` 落地）

- `users`：移除旧 `role` 字段与 `RoleChange` 联动关系；C 端账号不再携带任何后台角色。
- `admins`（新增，`@@map("admins")`）：`id`、`emailNormalized`、`displayName`、`passwordHash`、`role: SUPER_ADMIN | CONTENT_MODERATOR`、`isActive`、`createdAt`、`updatedAt`。
- `AdminAccountAuditLog`（新增）：管理员账号创建、启停与角色调整的只追加审计。
- `AccountRestrictionOrder`（新增，不可篡改）：前台用户能力限制单——`type: POSTING_RESTRICTED | INVITE_RESTRICTED | LOGIN_SUSPENDED`、规范原因码、生效 / 到期时间、处置管理员；支持正交叠加、期满自动恢复与留痕提前解除；签发 `INVITE_RESTRICTED` / `LOGIN_SUSPENDED` 时同事务作废该用户待回应共途邀请并退回托管草稿（不中断已进入邮路的普通在途信件）。详见 `docs/roles_dev_spec.md` `A-01`。

### ROLE-05.2 旧单表遗留（已随 ROLES-P0-02 清理）

- `users.role` 枚举（`USER | ADMIN`）、`role_changes` 表、`RoleService` / `RoleRepository`、`PATCH /admin/users/:id/role` 端点与非生产脚本 `apps/api/scripts/grant-role.mjs` 已于 2026-12-04 移除；管理员初始化改由 `apps/api/scripts/init-admin.mjs`（`pnpm --filter @somewhere/api admin:init`）承担，账号池日常维护走 `/api/v1/admin/accounts`。

### ROLE-05.3 不新增

- 不新增 `GUEST` 枚举值或 guest 行；
- 不新增 `user_roles` 多角色表、通用 RBAC 权限表；
- 不在 `users` 表新增 email 可见性字段；
- 不为后台用户列表开放 email；
- 不恢复前台 `MODERATOR` / `CURATOR` 角色（`CONTENT_MODERATOR` 是 `admins` 池内的后台细分角色，与旧前台 `MODERATOR` 无关）。

## ROLE-06 API（现行口径）

后台端点统一挂载 `AdminAuthGuard`；标注「仅 `SUPER_ADMIN`」的端点另挂 `@AdminRoles('SUPER_ADMIN')`。完整端点与 DoD 见 `docs/roles_dev_spec.md` `A-01`～`A-07`。

| Method | Path | 允许角色 | 说明 |
|---|---|---|---|
| POST | `/api/v1/admin/auth/login` 等 | 匿名（限流） | 独立管理台认证，签发 `admin_token` Cookie |
| GET | `/api/v1/admin/users?query=&cursor=` | 管理员 | 前台用户脱敏检索；白名单字段，不返回 email / 口令哈希 / 私人正文 |
| GET / POST | `/api/v1/admin/users/:id/restrictions` | 管理员 | 能力限制单查询 / 签发 |
| POST | `/api/v1/admin/restrictions/:id/lift` | 管理员 | 留痕提前解除限制单 |
| GET / POST | `/api/v1/admin/accounts` | 仅 `SUPER_ADMIN` | 管理员账号池列表 / 创建 |
| PATCH | `/api/v1/admin/accounts/:id` | 仅 `SUPER_ADMIN` | 启停与细分角色调整；禁自身与最后一名活跃 `SUPER_ADMIN` |
| GET | `/api/v1/moderation/queue` 等审核端点 | 管理员 | 故事审核与巡检（`A-02`） |
| GET / POST | `/api/v1/moderation/reports...` | 管理员 | 举报队列、证据读取与裁决（`A-03`） |
| GET | `/api/v1/admin/audit/*`（六类） | 管理员 | 只追加审计只读检索（`A-05`） |

**移除**：`PATCH /api/v1/admin/users/:id/role`（前后台角色互转）；旧 `GET /api/v1/admin/role-changes` 由 `/api/v1/admin/audit/admin-accounts` 取代。

**当前代码事实（ROLES-P0-12 / ROLES-P1-09 后）**：`/api/v1/admin/users` 为脱敏检索（`id/nickname/createdAt`，两种管理员可读）；`/api/v1/admin/role-changes` 已移除；后台鉴权为 `AdminAuthGuard + AdminRolesGuard`；六类审计检索端点（`/api/v1/admin/audit/*`，含词表审计）与能力限制单、运行看板、动态词表配置均已实现。

### ROLE-06.1 前台用户检索与查找

管理员不能查看其他用户的邮箱，检索必须使用非邮箱标识：

- 支持按用户 `id` 精确查找与按 `nickname` 片段包含匹配；昵称不唯一时返回多条，由后台按 `id` 区分；
- 不提供按 email 查找；不返回 email 的明文、掩码、哈希或域名；
- 返回字段严格白名单（脱敏治理所需最小集合），不含 `emailNormalized`、`passwordHash` 或私人通信正文；
- 治理操作以列表中的 `id` 为目标，不由客户端提交 email。

### ROLE-06.2 管理员账号池维护规则

- 只有 `SUPER_ADMIN` 可以创建、启停管理员或调整细分角色；`CONTENT_MODERATOR` 调用返回 403；
- 禁止停用或降级自身（403），先于幂等判定；
- 禁止停用或降级最后一名活跃 `SUPER_ADMIN`（409），判定在事务内锁定后计数，避免并发互降；
- 每次成功变更与 `AdminAccountAuditLog` 同事务写审计；重复设置幂等且不新增审计；
- 目标账号不存在返回 404；不允许通过后台接口读取或导出任何账号 email（本人认证接口除外）。

## ROLE-07 分阶段实施与历史收敛

### 历史（旧单表模型，已实现并归档）

- 起点 `USER | ADMIN`；TASK-020 曾引入 `MODERATOR`（2026-11-01），`CURATOR` 于 2026-11-05 移除，`MODERATOR` 于 2026-12-02 移除，角色集收敛回 `USER | ADMIN`。
- TASK-021 实现用户查找、角色互转与 `role_changes` 审计；TASK-025 实现私人明信片举报证据（300 字 / 30 天 / 只追加审计）与 `RESTRICT_POSTCARD`。
- 实测证据见 `tasks/archive/TASK-020.md`、`tasks/archive/TASK-021.md` 等归档；上述旧单表遗留已于 2026-12-04 随 `roles-p0/02` 清理替换。

### roles-p0 / roles-p1 迁移（已全部落地）

- 规范与 ADR 先行同步（本票）；代码迁移自 `tasks/roles-p0/02` 起按 `docs/roles_dev_spec.md` 分步落地：`admins` 分表与独立认证域 → 双壳与双 Store → 互斥守卫切换 → 能力限制单与账号池维护 → 审计中心 → 清理旧 `role` 字段与遗留代码。
- 每步必须有独立任务卡、RED 测试与验收证据；角色迁移不得与信友、纪念册、举报功能混在同一任务中。

## ROLE-08 安全与隐私规则

1. **邮箱最小暴露**
   - 注册 / 登录只用于本人认证；他人资料、公开故事、审核队列、后台用户列表都不返回 email；
   - 任何管理员不能查看其他用户的邮箱；C 端本人经 `/api/v1/auth/me`（仅接受 `user_token`）查看自己的 email 不受影响；
   - 日志、错误、审计不记录 email。

2. **私人内容边界**
   - 管理员不因角色获得私人明信片、共同日记、私人手记、共同手帐、隐藏附页的读取权；
   - 现有 `PostcardService`、`MemoryReader` 等不得增加「管理员直通」分支；
   - 举报证据读取必须是独立、最小、受审计的流程；证据查阅审计仅记录脱敏举报案件编号与查阅管理员，不存储原明信片 ID 或举报人标识（防审计反推举报链）。

3. **审核、管理与内容公开边界**
   - 公开内容仍必须遵守同一套 `ApprovedStoryReader` 公开谓词和审计；任何角色都不能把未审核内容变为公开；
   - 前后台账号池物理隔离使管理员无法投稿或成为涉案当事方，自审自处从结构上杜绝。

4. **角色授权与账号池**
   - 只有 `SUPER_ADMIN` 能维护管理员账号池；禁止停用 / 降级自身与最后一名活跃 `SUPER_ADMIN`；
   - 不提供前后台角色互转；不能授予 `GUEST`；
   - 每次变更写只追加审计；前端隐藏入口不是权限控制。

5. **GUEST**
   - 不存库、不发会话、不创建账号；只通过「是否有有效会话」判断；
   - 公开资源匿名可读，私人资源 401，失效资源统一无差异 404 降级（`G-02`）。

## ROLE-09 验收（roles-p0 目标基线，供迁移各票复用）

> 旧单表模型的验收已随 TASK-020 / 021 / 025 执行并归档；下列清单为目标基线验收，未列出的通过结论不代表已经跑过。细化 DoD 见 `docs/roles_dev_spec.md` 各功能卡。

### ROLE-AC-01 · 认证域互斥

携带 `user_token` 请求任意 `/api/v1/admin/*` 接口被 `AdminAuthGuard` 拒绝；携带 `admin_token` 请求 `/api/v1/auth/me` 或 C 端发信 / 建手记 / 投故事接口被 `UserAuthGuard` 拒绝（401 / 403）。

### ROLE-AC-02 · 管理员无前台社交能力

管理员凭证调用任何 C 端社交写接口均被拒绝；`admins` 行无前台名片、共途、信友、纪念册数据；管理员可匿名只读公共广场。

### ROLE-AC-03 · 细分角色边界

`CONTENT_MODERATOR` 可访问审核 / 举报 / 治理端点，但请求 `/api/v1/admin/accounts` 返回 403；`SUPER_ADMIN` 可维护账号池。

### ROLE-AC-04 · 账号池维护安全

禁止停用 / 降级自身（403）；禁止停用 / 降级最后一名活跃 `SUPER_ADMIN`（409，事务内锁定计数）；每次成功变更写 `AdminAccountAuditLog`；重复设置幂等不新增审计。

### ROLE-AC-05 · 能力限制单

签发 `INVITE_RESTRICTED` / `LOGIN_SUSPENDED` 同事务作废待回应发出邀请并退回托管草稿；普通在途信件不受 `LOGIN_SUSPENDED` 中断；期满自动恢复；提前解除留痕。

### ROLE-AC-06 · 私人内容与邮箱边界

管理员访问他人明信片 / 手记 / 手帐详情 404；后台检索响应不含 email、口令哈希或私人正文；证据读取单条留痕、30 天后 410；错误与日志不出现正文、email、会话值。

### ROLE-AC-07 · 回归与门禁

迁移各票必须跑受影响旧测试 + 新测试，并按 `docs/testing.md` 执行 `pnpm verify`；禁止以 skip / only / 改快照掩盖回归。

## ROLE-10 非目标

- 不实现通用 RBAC 权限表、权限点编辑器或可视化权限树；
- 不实现一人多角色或前后台账号身份关联；
- 不把 GUEST 写入数据库；
- 不实现完整举报、封锁、`RESTRICT` 处置细节（属于 SafetyModule，见 [12-safety-and-moderation.md](12-safety-and-moderation.md)）；
- 不恢复前台 `MODERATOR` / `CURATOR`，不实现精选故事 / 城市专题；
- 不允许任何管理员查看其他用户的邮箱，或绕过私人信件、私人记忆和送达规则；
- 不新增「申请管理员」或「申请审核员」的公开接口；管理员账号只能由 `SUPER_ADMIN` 在后台创建（初始化经非生产脚本）。

## ROLE-11 依赖与顺序

```text
历史：USER | ADMIN 单表（TASK-020/021/025，已归档）
  → 2026-12-02 移除 MODERATOR，收敛 USER | ADMIN
  → roles-p0 规范同步（AGENTS.md §4.11 / architecture.md / 本文 / ADR-0015 / ADR-0016）
  → roles-p0/02 已落地（2026-12-04）：admins 分表 + 独立认证域 + 双壳双 Store + 互斥守卫 + 账号池维护 + 清理 users.role 与旧角色代码
  → roles-p0/03 已落地（2026-12-04）：AccountRestrictionOrder 能力限制单 + 五处实时拦截 + 同事务邀请清退 + 治理抽屉
  → roles-p0/12 与 roles-p1/07～09 已落地（2026-12）：六类只读审计检索中心（含词表审计）、举报聚合分诊、离线脱敏运行看板与动态词表配置
现行：users / admins 四重物理隔离（SUPER_ADMIN | CONTENT_MODERATOR）
```

角色扩展不得与信友、纪念册、举报功能混在同一个任务中；每个阶段必须有独立的任务卡、RED 测试和验收证据。

## 当前边界（2026-12-24 现行口径）

- 管理台 JWT 为无状态设计：`POST /admin/auth/logout` 只清理 `admin_token` Cookie，不做服务端 jti 吊销；已签发 Token 的强制失效路径是停用账号（`AdminAuthGuard` 每请求回查 `admins.isActive` 与实时角色）。C 端单活动会话顶替吊销不受影响。
- 账号池 `LAST_SUPER_ADMIN` 保护在事务内对活跃 `SUPER_ADMIN` 行锁定计数；单请求下自改先命中 SELF 403，409 `ROLE_CHANGE_CONFLICT` 只在并发竞态触达。
- 能力限制单已落地：三类正交叠加、到期自动失效（实时判定，无后台任务）、留痕提前解除（只写 `lifted*` 字段）；拦截点为登录 / 双守卫 / 寄信 / 故事投稿 / 相遇推荐与候选过滤 / 共途四类发起入口（含信友直开）。限制单签发 / 解除本身不落 `admin_account_audit_logs`（该表只记账号池变更），留痕由限制单不可变行自身承担并接入 `/api/v1/admin/audit/restrictions`；六类审计检索端点均已上线。

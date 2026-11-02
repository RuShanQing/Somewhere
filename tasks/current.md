# 当前开发任务 · TASK-021

状态：**DONE（TASK-021 已完成并通过门禁，等待下一任务指令）**

任务名称：**ROLE-R2 切片：`ADMIN` 用户查找、角色变更、审计与后台页面**

任务类型：P1 后台角色

优先级：P1

变更授权：本文件确认后才授权范围；TASK-020 验收记录已归档到 `tasks/archive/TASK-020.md`。

## 1. 背景与目标

`specs/15-roles-and-permissions.md` 把 R2 定义为 R1（TASK-020）之后的一步。仓库现状是：

- 角色只能通过非生产脚本 `pnpm role:grant --email=… --role=…` 修改；
- 没有任何 HTTP 用户查询或角色变更入口，后台无法自助完成授权；
- 没有 `role_changes` 审计表，角色变更不可追溯；
- 没有最后管理员保护、没有自改限制；
- `/admin/users`、`/admin/role-changes` 页面不存在（`docs/architecture.md` §9 明确列为规划）。

本任务只做：

```text
ADMIN 按 id 或 nickname 找到用户（响应不含 email）
→ 把用户角色改为 USER / MODERATOR / ADMIN
→ 拒绝授予 GUEST、拒绝自改、拒绝降级最后一个 ADMIN
→ 变更与 role_changes 审计同事务写入；重复设置幂等
→ 非生产脚本 role:grant 也写 source=SCRIPT 审计
→ 目标用户下一次请求即按新角色鉴权
→ ADMIN 可分页查看角色变更审计
→ Web 提供 /admin/users 与 /admin/role-changes
```

不实现 `CURATOR`、一人多角色、邮箱查询/导出、用户删除、平台配置、私人内容访问。

## 2. 与既有规范的关系

| 来源 | 要求 | 本任务处理 |
|---|---|---|
| `specs/15` ROLE-06 | `GET /admin/users`、`PATCH /admin/users/:id/role`、`GET /admin/role-changes` | 三个端点全部实现 |
| `specs/15` ROLE-05.2 | `role_changes` 审计表 | 第 19 次迁移新增表、`source` 枚举与索引 |
| `specs/15` ROLE-06.1 | 列表只返回 `id/nickname/role/createdAt`，不返回 email 明文/掩码/哈希/域名 | DTO 与查询投影双重保证 |
| `specs/15` ROLE-06.2 | 不能授予 GUEST、不能降级最后 ADMIN、禁止自改、幂等 | 已锁定，见第 3 节 |
| `specs/15` ROLE-AC-04/05 | 用户查找、变更生效、权限拒绝、审计、最后管理员、自改、幂等 | 转为第 7 节验收条件 |
| `docs/architecture.md` §4 | 角色管理归 `AuthModule.RoleService`，不新增 `AdminModule` 直连 `users` | 新增 `RoleService` + `AdminUsersController` 于 AuthModule |
| `AGENTS.md` §4 不变量 11 | `ADMIN` 不能查看他人邮箱，不能读取私人内容；角色授予必须审计 | 不读取 `postcards`/`memories`；API 与脚本两条写入路径都审计 |

## 3. 已确认决策（2026-11-02 grilling）

| 编号 | 决策 | 结论 |
|---|---|---|
| R2-D1 | 自改角色 | 一律禁止，先于幂等判定；403 `FORBIDDEN`，不写审计 |
| R2-D2 | 最后管理员并发 | 事务内 `SELECT id FROM users WHERE role='ADMIN' ORDER BY id FOR UPDATE` 锁全部管理员行后计数；降级且仅剩 1 人时 409 `ROLE_CHANGE_CONFLICT` |
| R2-D3 | 会话 | 不撤销；角色是账号属性，下一次请求按新角色鉴权 |
| R2-D4 | 审计身份 | 表只存 `actor_id/target_user_id/from_role/to_role/source/created_at`；读取时联查当前昵称返回 `{ id, nickname }`；脚本行 `actor` 为 `null` |
| R2-D5 | 用户查找 | `query` 可空；空或纯空白为浏览模式；UUID 精确匹配 `id`；其余按 `nickname` 大小写不敏感包含匹配；默认 20、最大 50；`createdAt DESC, id DESC` 游标 |
| R2-D6 | 页面 | `/admin/users` 与 `/admin/role-changes` 两个独立路由 |
| R2-D7 | 脚本审计 | `role_changes.source` 枚举 `API/SCRIPT`；`actor_id` 可空；脚本写 `source=SCRIPT, actor_id=NULL`，API 写 `source=API, actor_id=操作者` |
| R2-D8 | 状态码 | 匿名 401；非 `ADMIN` 403；自改 403；目标不存在 404；非法角色 / `GUEST` / 空值 422；最后管理员 409 |
| R2-D9 | 原因字段 | 不新增 `reason`；审计只记录谁在何时把谁从什么改成什么 |
| R2-D10 | PATCH 响应 | 返回更新后的完整 `AdminUserDto`（`id/nickname/role/createdAt`） |
| R2-D11 | 审计查询 | 只按 `createdAt DESC, id DESC` 游标分页；不提供按目标过滤或导出 |
| R2-D12 | 晋升边界 | 允许提升为 `ADMIN`；只禁止 `GUEST` 与未知值 |

## 4. 功能范围

### 4.1 数据库

新增一次迁移（第 19 次）`add_role_changes`：

- 枚举 `RoleChangeSource`：`API`、`SCRIPT`。
- 表 `role_changes`：
  - `id UUID PK`
  - `actor_id UUID NULL` FK → `users(id)`（`SCRIPT` 行为空）
  - `target_user_id UUID NOT NULL` FK → `users(id)`
  - `from_role UserRole NOT NULL`
  - `to_role UserRole NOT NULL`
  - `source RoleChangeSource NOT NULL`
  - `created_at TIMESTAMPTZ NOT NULL`
- 检查约束：`(source = 'API' AND actor_id IS NOT NULL AND actor_id <> target_user_id) OR (source = 'SCRIPT' AND actor_id IS NULL)`。
- 索引：`(created_at DESC, id DESC)`、`(target_user_id, created_at DESC)`。
- 不保存 email、昵称、会话值或私人内容；不提供更新/删除入口。

### 4.2 后端

- `AuthModule` 新增 `RoleService` 与 `AdminUsersController`；`RoleService` 是唯一写 `users.role` 与 `role_changes` 的位置，同事务完成。
- `GET /admin/users`：`ADMIN`；查询参数 `query?`、`cursor?`、`limit?`；DTO 固定 `id/nickname/role/createdAt`；不支持 email 查询。
- `PATCH /admin/users/:id/role`：`ADMIN`；body `{ role }`；顺序为：目标存在 → 自改 → 角色合法 → 幂等 → 最后管理员 → 事务内更新 + 审计。
- `GET /admin/role-changes`：`ADMIN`；游标分页；返回 `actor/target` 当前昵称、`fromRole/toRole/source/createdAt`。
- 新增错误码 `ROLE_CHANGE_CONFLICT`（409）；不新增 `AdminModule`，不读取 `postcards`/`memories`。
- `apps/api/scripts/grant-role.mjs`：角色变更同样写 `source=SCRIPT`、`actor_id=NULL` 的审计；同角色不写；仍拒绝生产环境与非法角色，失败退出非 0。

### 4.3 契约

- OpenAPI 路径数 51 → 54；新增 `AdminUserDto`、`AdminUserListDto`、`UpdateUserRoleDto`、`RoleChangeDto`、`RoleChangeListDto`，`RoleChangeDto.actor` 可空。
- `packages/api-client` 重新生成；契约检查断言 `UserRole` 仍为三值、用户列表 DTO 不含 `email` 字段、`source` 枚举为两值。

### 4.4 Web

- `shared/authz/roles.ts` 增加 `isAdminRole`；会话 store 暴露 `isAdmin`。
- 新增 `/admin/users`：搜索框（id 或 nickname）、结果列表、角色选择与二次确认、成功/失败提示、空态与错误态。
- 新增 `/admin/role-changes`：审计列表、游标加载更多、`source=SCRIPT` 行显示「系统脚本」、空态。
- 页头 `ADMIN` 增加「用户管理」入口；`MODERATOR` 与 `USER` 不显示，直达跳 `/forbidden`。
- 390px、键盘操作、表单标签、`aria-live` 提示；不显示 email、不提供导出。

## 5. 明确不做

- `CURATOR`、精选故事/城市专题；
- 一人多角色、`user_roles` 表、通用 RBAC、权限点编辑器；
- 按 email 查询、邮箱掩码展示、用户导出/批量操作；
- 用户创建、删除、封禁、改密码、改昵称；
- 平台配置管理；
- 私人明信片、双城日记、个人记忆的任何读取或举报证据流程；
- `RESTRICT`、通用安全处置、申诉；
- 通知、邮件、实时推送；
- 修改投递、审核、封锁、记忆可见性规则。

## 6. 工作拆分

- [x] `T21-01` 归档 TASK-020；grilling 确认第 3 节决策；任务卡与 `specs/15` 状态同步。
- [x] `T21-02` RED：集成（403/404/422/409/幂等/审计/最后管理员/自改/无 email）、契约、Web 单元、E2E 入口。
- [x] `T21-03` 迁移 `role_changes` 与 Prisma Client。
- [x] `T21-04` `RoleService`、三个端点、错误码与事务。
- [x] `T21-05` DTO、OpenAPI、客户端与契约断言。
- [x] `T21-06` `grant-role.mjs` 写 `SCRIPT` 审计。
- [x] `T21-07` Web `/admin/users`、`/admin/role-changes`、守卫与页头入口。
- [x] `T21-08` 集成 / E2E / Smoke 补齐。
- [x] `T21-09` 全量 `pnpm verify`、故障注入、证据归档与文档同步。

## 7. 验收条件

### AC-01 · 用户查找与最小字段

`ADMIN` 可浏览最新用户（默认 20、最大 50、`createdAt DESC, id DESC` 游标）；`query` 为 UUID 时精确命中 `id`，其余按 `nickname` 大小写不敏感包含匹配；响应只含 `id/nickname/role/createdAt`，任何条目都不出现 `email`、`emailNormalized`、`emailVerified`；`MODERATOR`/`USER` 403，匿名 401，非法游标 422。

### AC-02 · 角色变更

`ADMIN` 可在 `USER/MODERATOR/ADMIN` 之间变更（含提升为 `ADMIN`）；目标用户下一次请求即获得/失去对应能力（例如降为 `USER` 后审核队列 403）；不允许 `GUEST`、未知角色、空值（422）；响应返回完整 `AdminUserDto`。

### AC-03 · 安全约束与并发

自改角色一律 403（含同角色请求），不写审计；降级最后一名 `ADMIN` 返回 409 `ROLE_CHANGE_CONFLICT`；两名 `ADMIN` 并发互相降级时只有一个成功，另一个 409，数据库始终至少保留 1 个 `ADMIN`；目标不存在 404；重复设置同一角色 200 且不新增审计。

### AC-04 · 审计

每次成功变更恰好写一条 `role_changes`，`source=API` 时 `actorId` 为操作者，`source=SCRIPT` 时 `actorId` 为空；同角色不写；审计与角色更新同事务（审计写入失败时角色不变）；读取返回 `actor/target` 当前昵称（脚本行为 `null`）、`fromRole/toRole/source/createdAt`；只追加，无修改/删除接口；响应不含 email。

### AC-05 · 权限与隐私

`MODERATOR`、`USER` 调用三个端点均 403；`ADMIN` 访问他人明信片、双城日记、个人记忆仍 404；后台接口不得返回任何私人内容或邮箱；脚本仍拒绝生产环境与非法角色。

### AC-06 · 契约

OpenAPI 路径数 51 → 54；三个新路径与 DTO 与生成客户端一致；`UserRole` 仍为 `USER/MODERATOR/ADMIN`；`RoleChangeSource` 为 `API/SCRIPT`；用户列表 DTO 无 `email` 字段。

### AC-07 · Web

`ADMIN` 登录后页头出现「用户管理」，可进入两个页面完成查找、变更与审计查看；`MODERATOR`/`USER` 看不到入口且直达 `/forbidden`；390px 与键盘可用；错误文案覆盖 403/404/409/422；脚本来源行显示「系统脚本」。

### AC-08 · 回归与门禁

TASK-001～020 既有测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行 exit 0；故障注入后返回非 0 并恢复。

## 8. 开发步骤

1. 确认进入实现，RED：接口权限、查找、变更、审计、最后管理员、自改、幂等、契约、Web 入口。
2. 迁移与 Prisma Client。
3. `RoleService` 与三个端点。
4. DTO、OpenAPI、客户端、契约断言。
5. `grant-role.mjs` 写 `SCRIPT` 审计。
6. Web 两个页面与守卫。
7. 集成 / E2E / Smoke、全量门禁、故障注入与证据归档。

## 9. 执行记录（已完成）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-02（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 决策 | 两轮 grilling，D1–D12 全部确认（第 3 节） |
| 代码变更 | 第 19 次迁移 `20261102090000_add_role_changes`（`role_changes` + `RoleChangeSource`）；`auth/domain/role-change.ts`；`auth/repositories/role.repository.ts`；`auth/role.service.ts`；`auth/admin-users.controller.ts`；`auth/dto/admin-user.dto.ts`；`AppError.roleChangeConflict`；`AuthModule` 注册；`grant-role.mjs` 写 `SCRIPT` 审计；OpenAPI 51 → 54 与客户端再生成；Web `isAdminRole`/`isAdmin`、路由与页头入口、`/admin/users`、`/admin/role-changes`、样式 |
| 新增 / 更新测试 | 后端单元 28 文件 / 186 用例（新增 1 文件 / 11 用例）；Web 单元 14 文件 / 87 用例（新增 2 用例）；集成 20 文件 / 207 用例（新增 1 文件 / 11 条）；契约 54 条路径（新增 3 条）；Playwright 35 用例（新增 3 条）；Smoke 29 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后重跑目标用例 |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-021/verify/2026-11-02T09-00-52-447Z` |
| 未通过 / 阻塞 | 无遗留阻塞。首次 E2E 两次失败均为测试写法问题：同上下文二次注册被 `guestOnly` 重定向；角色文案与下拉选项冲突。分别改为独立上下文与 `.status-pill` 断言，未放宽断言 |
| 验收结论 | **DONE · PASS** |

### 9.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 用户查找与最小字段 | 集成：响应字段恰为 `createdAt/id/nickname/role` 且无 email；浏览、UUID、昵称包含、空结果；`limit=51` 与非法游标 422 | PASS |
| AC-02 角色变更 | 集成：USER→MODERATOR 后审核队列 200；降回 USER 后 403；USER→ADMIN 允许；`GUEST`/未知/空 422；响应为完整 `AdminUserDto` | PASS |
| AC-03 安全约束与并发 | 集成：自改（含同角色）403 且审计 0；目标不存在/非法 UUID 404；同角色 200 审计不增；并发互降 200 + 409、仅 1 条审计、始终 ≥1 个 `ADMIN`；单元锁定 LAST_ADMIN 判定 | PASS |
| AC-04 审计 | 集成：API 变更写 `actorId/from/to/source`，读取返回双方当前昵称且分页不重复；Smoke：脚本写 `source=SCRIPT` 且同角色不写 | PASS |
| AC-05 权限与隐私 | 集成：`MODERATOR`/`USER` 三个接口 403；`ADMIN` 读取他人个人记忆列表为空；列表与审计无 email；脚本仍拒绝生产环境与非法角色 | PASS |
| AC-06 契约 | `pnpm test:contract`：54 条路径；`UpdateUserRoleDto` 三值且无 `GUEST`；`RoleChangeDto` 含 `API/SCRIPT`；生成产物与 OpenAPI 完全一致 | PASS |
| AC-07 Web | E2E：`ADMIN` 有「用户管理」入口，可按昵称查找、改角色、查看审计；390px 下可查找并显示保存按钮；`MODERATOR` 无入口且直达 `/admin/users` 跳 `/forbidden` | PASS |
| AC-08 回归与门禁 | 后端单元 186、Web 单元 87、集成 207、契约 54、E2E 35、Smoke 29 全部通过；`pnpm verify` 9/9 PASS | PASS |

补充说明：

- RED：领域模块不存在时 `role-change` 单元测试加载失败（`red/red-role-change-unit.log`），exit 1。
- 故障注入：临时让 `decideRoleChange` 永不触发最后管理员保护，并发集成用例 FAIL、exit 1（`red/verify-failure-proof.log`）；恢复后转绿。
- 并发证据：自改禁止后，“降级最后管理员”无法通过普通 HTTP 顺序触发；测试用独立事务占住 `ADMIN` 行锁，让两个请求同时进入事务后验证 409 与剩余管理员数量。
- 契约：路径 51 → 54；`UserRole` 仍三值；未新增 `CURATOR`、未开放 email。
- 仍未实现：`CURATOR`、精选专题、一人多角色、按 email 查询、用户删除/导出、私人内容举报证据读取与 `RESTRICT`。

## 10. 下一步

等待新的任务指令。建议候选：私人内容举报证据流程（需先做最小化与审计设计）、`RESTRICT` 写入口与通用安全处置、`STORY_REVIEW_DECIDED` 通知，或共同手帐。未经批准不自动进入下一任务。

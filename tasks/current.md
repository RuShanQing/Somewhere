# 当前开发任务 · TASK-020

状态：**DONE（TASK-020 已完成并通过门禁，等待下一任务指令）**

任务名称：**ROLE-R1 切片：`MODERATOR` 角色、权限蕴含、审核与举报处理权**

任务类型：P1 后台角色

优先级：P1

变更授权：本文件授权范围内；TASK-019 验收记录已归档到 `tasks/archive/TASK-019.md`。

## 1. 背景与目标

`specs/15-roles-and-permissions.md` 把 `MODERATOR` 最小切片（R1）列为角色扩展的第一步，但代码至今只有 `USER | ADMIN`：故事审核台与举报队列都写死 `@Roles('ADMIN')`，`RolesGuard` 只做精确匹配，注册响应里的 `role` 也只声明两个值。结果是「内容审核」与「平台管理」两种职责仍绑在同一角色上。

本任务只做：

```text
新增 MODERATOR
→ 权限蕴含：MODERATOR ⊇ USER，ADMIN ⊇ MODERATOR
→ 故事审核队列/裁决、举报队列/裁决开放给 MODERATOR
→ ADMIN 通过蕴含继续拥有全部能力
→ 非生产脚本授予 MODERATOR，注册仍然不可自选角色
→ Web 页头与路由守卫按「可审核」而不是「等于 ADMIN」判断
```

不做用户管理、角色管理、角色变更审计、`CURATOR`、一人多角色，也不读取任何私人内容。

## 2. 已确认的范围决策

| 决策 | 结论 |
|---|---|
| 角色模型 | 单枚举 `users.role` 增加 `MODERATOR`；不新增 `user_roles` 表 |
| 权限蕴含 | `USER → {USER}`、`MODERATOR → {USER, MODERATOR}`、`ADMIN → {USER, MODERATOR, ADMIN}` |
| 判定位置 | 单点纯函数 + `RolesGuard`；`@Roles` 只写最低所需角色（`MODERATOR`），不做「枚举全部角色」的写法 |
| 开放端点 | 故事审核 2 个 + 举报处理 2 个，共 4 个改为 `@Roles('MODERATOR')` |
| 举报端点 | 一并开放；与 `specs/12` SAFETY-09、`specs/15` ROLE-04 对齐，不再保留中间态 |
| 自审限制 | 保留：故事作者本人不能审核/下架自己的故事，也不能处理针对自己故事的举报；与角色名无关 |
| 私人内容 | `MODERATOR` 不获得任何私人明信片、双城日记或个人记忆读取权 |
| 授予方式 | 仅非生产脚本；脚本改名 `grant-role.mjs`，npm script 改为 `role:grant`，`--role` 缺省 `ADMIN` |
| 角色选择 | 注册/登录/资料 DTO 继续不接受 `role`；无任何 HTTP 角色变更入口 |
| 契约 | 路径数不变（51）；只有 `role` 枚举从 2 值变 3 值 |
| 生效时机 | 角色是账号属性，下一次请求即生效，不要求重新登录 |
| `GUEST` | 仍只表示未登录，不落库、不发会话 |

## 3. 功能范围

### 3.1 数据库

新增一次迁移 `20261101140000_add_moderator_role`（第 18 次）：

- 仅 `ALTER TYPE "UserRole" ADD VALUE 'MODERATOR';`
- 不新增表、不新增列、不回填、不修改既有行。
- 不在同一迁移中写入 `MODERATOR`（Postgres 事务内不能立即使用新增枚举值）。

### 3.2 后端

- 新增 `common/http/role-permissions.ts`：`PLATFORM_ROLES`、`PlatformRole`、`ROLE_IMPLICATIONS`、`grantedRoles`、`hasRequiredRole`。
- `common/http/roles.decorator.ts` 与 `roles.guard.ts` 改用 `PlatformRole` + 蕴含判定。
- `story/moderation.controller.ts`、`safety/reports-moderation.controller.ts` 类级 `@Roles('ADMIN')` → `@Roles('MODERATOR')`。
- `auth/dto/auth-response.dto.ts`：`role` 枚举三值，描述改为「MODERATOR 与 ADMIN 可访问审核接口」。
- 授权脚本：`scripts/grant-admin.mjs` → `scripts/grant-role.mjs`，支持 `--role=MODERATOR|ADMIN`，缺省 `ADMIN`，非法值退出非 0，仍拒绝生产环境。
- `package.json`：`admin:grant` → `role:grant`；不保留旧别名。

### 3.3 前端

- 新增 `shared/authz/roles.ts`：`canModerateRole(role)`（`USER` 以外为真）。
- `shared/stores/auth.ts`：`isModerator` → `canModerate`，按角色蕴含判断。
- `app/router.ts` 的 `requiresModerator` 与 `AppHeader.vue` 的审核台入口改用 `canModerate`。
- 不新增页面；审核台与举报台的内容不变。

### 3.4 契约

- `AuthSessionUserDto` / `AuthUserDto` 的 `role` 枚举加入 `MODERATOR`。
- OpenAPI 路径数 51 不变；`packages/api-client` 重新生成。
- 契约检查显式断言三值都存在。

## 4. 明确不做

- `CURATOR`、精选故事/专题；
- `GET /admin/users`、`PATCH /admin/users/:id/role`、`role_changes` 审计表；
- 最后一个管理员保护、禁止自我降级（R2 用降级入口时才需要）；
- 一人多角色、`user_roles` 表、权限点编辑器；
- 角色管理后台页面、申请成为审核员的接口、审核员专用登录入口；
- 私人内容举报、证据读取、`RESTRICT`、`moderation_actions`；
- 修改认证、密码、会话、Origin、限流、投递、封锁、记忆权限；
- 任何新的故事/邮局/共途/纪念册业务；
- 地图渲染技术；不展开共途邀请专项测试。

## 5. 工作拆分

- [x] `T20-01` 归档 TASK-019；任务卡、`specs/02`、`specs/12`、`specs/15`、`specs/00-index`、`docs/architecture`、`docs/testing`、`README` 口径。
- [x] `T20-02` RED：角色蕴含单元、MODERATOR 集成、role 契约枚举、审核台 E2E 入口。
- [x] `T20-03` 迁移与 Prisma Client。
- [x] `T20-04` 纯函数与 `RolesGuard`；4 个端点降级为 `MODERATOR`。
- [x] `T20-05` DTO、OpenAPI、客户端与契约。
- [x] `T20-06` 授权脚本改名与 `--role`，E2E/Smoke 夹具同步。
- [x] `T20-07` Web 角色判定、页头与路由守卫、单元测试。
- [x] `T20-08` 集成 / E2E / Smoke 补齐、全量 `pnpm verify`、故障注入、证据与文档同步。

## 6. 验收条件

### AC-01 · 角色枚举

`users.role` 支持 `USER/MODERATOR/ADMIN`；空库可重放；无数据回填；既有账号角色不变；数据库枚举标签与代码常量一致。

### AC-02 · 权限矩阵

匿名访问 4 个接口 401；`USER` 403；`MODERATOR` 200；`ADMIN` 200；`MODERATOR` 访问 `@Roles('ADMIN')` 语义的路径不成立（当前无此端点，由单元矩阵锁定）。

### AC-03 · 审核权

`MODERATOR` 可通过/驳回/下架故事，故事站与地图同步变化，`story_review_actions` 的 `moderatorId` 为该用户；城市容量与排队规则不变。

### AC-04 · 举报处理权

`MODERATOR` 可查看举报队列并执行 `DISMISS`/`REMOVE_STORY`；`REMOVE_STORY` 仍写故事审核审计；被举报故事不可见时只允许驳回。

### AC-05 · 利益冲突与私人内容

`MODERATOR` 审核自己的故事 403 且不写审计；处理针对自己故事的举报 403 且举报保持 OPEN；读取他人明信片、双城日记、个人记忆仍 404；响应与日志不含 email、坐标、正文、会话。

### AC-06 · 授权与防提权

注册/资料 DTO 携带 `role` 仍 422；无 HTTP 角色变更接口；脚本拒绝生产环境、拒绝非法角色；`--role` 缺省 `ADMIN`；角色变更下一次请求生效。

### AC-07 · Web

`MODERATOR` 登录后页头出现「审核台」，可进入 `/admin/moderation` 与 `/admin/moderation/reports`；`USER` 进入跳 `/forbidden`；`ADMIN` 行为不变；390px 与键盘不回归。

### AC-08 · 契约

`AuthSessionUserDto`/`AuthUserDto` 的 `role` 枚举含 `USER/MODERATOR/ADMIN`；客户端生成产物与 OpenAPI 一致；路径数仍 51。

### AC-09 · 回归与门禁

TASK-001～019 全部测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行 exit 0；故障注入后返回非 0 并恢复。

### AC-10 · 文档

`specs/02` AUTH-09、`specs/12` SAFETY-09、`specs/15`、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步；明确 `CURATOR`、用户管理、角色变更审计、`RESTRICT` 仍未实现。

## 7. 开发步骤

1. 文档口径与任务卡。
2. RED：单元矩阵、接口 403/200、契约枚举、E2E 入口。
3. 迁移与 Prisma Client。
4. 纯函数、Guard 与 4 个端点。
5. DTO、OpenAPI 与客户端。
6. 授权脚本与夹具。
7. Web 可见性。
8. 集成 / E2E / Smoke、全量门禁、故障注入与证据归档。

## 8. 执行记录（已完成）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-01（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 代码变更 | 第 18 次迁移 `20261101140000_add_moderator_role`（仅 `ALTER TYPE "UserRole" ADD VALUE 'MODERATOR'`）；`common/http/role-permissions.ts`；`roles.guard.ts` 改为蕴含判定；`roles.decorator.ts` 改用 `PlatformRole`；`story/moderation.controller.ts` 与 `safety/reports-moderation.controller.ts` 改为 `@Roles('MODERATOR')`；`auth-response.dto.ts` 角色枚举三值；`scripts/grant-admin.mjs` → `grant-role.mjs`（`--role`，缺省 `ADMIN`），npm script `admin:grant` → `role:grant`；Web `shared/authz/roles.ts`、`canModerate` 更名、路由守卫与页头入口、审核台文案 |
| 新增 / 更新测试 | 后端单元 27 文件 / 175 用例（新增 1 文件 / 5 用例）；Web 单元 14 文件 / 85 用例（新增 1 文件 / 2 用例）；集成 19 文件 / 196 用例（新增 1 文件 / 11 条）；契约 51 条路径（数量不变，role 枚举三值）；Playwright 32 用例（新增 2 条）；Smoke 28 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后再次 `pnpm verify` |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-020/final-verify.log`、`artifacts/verification/TASK-020/verify/2026-11-01T14-34-18-135Z` |
| 未通过 / 阻塞 | 无遗留阻塞。首次 E2E 断言把无权限页标题写成「没有权限」，实际为「这里不对外开放」，已改为真实文案（未放宽断言） |
| 验收结论 | **DONE · PASS** |

### 8.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 角色枚举 | 集成：`enum_range('UserRole')` 排序后恰为 `ADMIN/MODERATOR/USER`，无 `GUEST`；第 18 次迁移只加枚举值，无回填 | PASS |
| AC-02 权限矩阵 | 集成：匿名 4 接口 401；`USER` 4 接口 403；`MODERATOR`/`ADMIN` 队列 200；单元矩阵锁定 `MODERATOR` 不满足 `ADMIN` | PASS |
| AC-03 审核权 | 集成：MODERATOR 通过待审故事后公开详情 200，`story_review_actions` 记录 1 条 `APPROVE` 且 `moderatorId` 为该用户 | PASS |
| AC-04 举报处理权 | 集成：MODERATOR `DISMISS` 保留故事；`REMOVE_STORY` 后公开详情 404，审计新增 `REMOVE`，举报 `ACTIONED` 且 `resolvedById` 正确 | PASS |
| AC-05 利益冲突与私人内容 | 集成：MODERATOR 自审 403 且审计 0 条；处理自己故事举报 403 且举报保持 OPEN；他人个人记忆列表为空、PATCH/DELETE 404 | PASS |
| AC-06 授权与防提权 | 集成：注册携带 `ADMIN`/`MODERATOR` 均 422；Smoke：非法 `--role=SUPERUSER` 退出非 0；`--role=MODERATOR` 后 `/auth/me` 立即为 `MODERATOR` | PASS |
| AC-07 Web | E2E：普通用户无审核台入口且直达 `/forbidden`；授予 MODERATOR 后刷新即出现入口，可进入故事审核台与举报台；390px 与既有导航回归通过 | PASS |
| AC-08 契约 | `AuthSessionUserDto`/`AuthUserDto` 的 `role` 含三值且无 `GUEST`；契约 51 条路径；生成客户端一致 | PASS |
| AC-09 回归与门禁 | 单元 175、Web 85、集成 196、契约 51、E2E 32、Smoke 28 全部通过；`pnpm verify` 9/9 PASS | PASS |
| AC-10 文档 | `specs/02`、`specs/12`、`specs/15`、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步 | PASS |

补充说明：

- RED：`role-permissions` 与 Web `authz/roles` 模块不存在时单元/Web 用例加载失败（`red/red-role-unit.log`、`red/red-role-web.log`）；集成 8 条因 Prisma 拒绝 `MODERATOR` 而失败、3 条基线通过（`red/red-role-api.log`）；契约缺 `MODERATOR`（`red/red-role-contract.log`）；E2E 因 `scripts/grant-role.mjs` 不存在失败（`red/red-role-e2e.log`）。
- 失败证明：临时把 `hasRequiredRole` 中 `MODERATOR` 降级为 `USER` 后，`pnpm verify` 在 unit、integration、E2E、Smoke 四处判 FAIL、exit 1（`red/verify-failure-proof.log`）；恢复后全量门禁 9/9 PASS。
- 设计：`@Roles` 只写最低所需角色，`ADMIN` 由蕴含满足；守卫不再写死角色比较；自审与自举报冲突规则与角色无关，保持原实现。
- 迁移：第 18 次迁移；开发库与测试库均已应用（`db:deploy` / `prepare-test-db`）。
- 脚本：未保留 `admin:grant` 别名；README、E2E、Smoke 已全部切到 `role:grant` / `grant-role.mjs`。
- 仍未实现：`CURATOR`、`GET/PATCH /admin/users`、`role_changes` 审计、最后管理员保护、一人多角色、私人内容举报证据读取、`RESTRICT`。

## 9. 下一步

完成 TASK-020 后，建议下一任务为 `ADMIN` 用户与角色管理（R2），或私人内容举报证据流程，待批准。不自动进入下一任务。

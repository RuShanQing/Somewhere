# ROLE · 账号角色与后台权限

**状态：R1 已实现（TASK-020），R2 已实现（TASK-021）；R3/R4 仍规划。** 2026-11-01 起仓库实际角色为 `USER | MODERATOR | ADMIN`：`RolesGuard` 支持权限蕴含，故事审核与举报处理要求 `MODERATOR`（`ADMIN` 通过蕴含自动满足）。**仍未实现**：`CURATOR`、`ADMIN` 用户与角色管理、`role_changes` 审计、一人多角色。本文件其余内容仍是目标设计，不代表代码已具备。

**已确认实现状态（2026-11-01，TASK-020）：**

| 项 | 状态 | 说明 |
|---|---|---|
| `users.role` 增加 `MODERATOR` | 已实现 | 第 18 次迁移只新增枚举值，无数据回填 |
| 权限蕴含 | 已实现 | 纯函数 `hasRequiredRole` + `RolesGuard`，`@Roles` 只写最低所需角色 |
| 故事审核开放 `MODERATOR` | 已实现 | 队列与裁决两个端点 |
| 举报处理开放 `MODERATOR` | 已实现 | 队列与裁决两个端点（TASK-018 已存在，本任务放开权限） |
| 非生产授予脚本 | 已实现 | `role:grant --email=… --role=MODERATOR\|ADMIN`，缺省 `ADMIN` |
| Web 审核台可见性 | 已实现 | 按「可审核」判定，不再等于 `ADMIN` |
| R2 用户与角色管理 | 已实现 | TASK-021：三个端点、`role_changes`、最后管理员保护、`/admin/users` 与 `/admin/role-changes` |
| `CURATOR` | 未实现 | 属 R4；依赖精选专题 Spec |

**优先级建议：**
- MODERATOR 最小切片与 ADMIN 用户/角色管理：P1，均已由 TASK-020/021 完成；角色管理只覆盖用户查找、角色变更与审计。
- CURATOR：P1，且必须先有“精选故事 / 城市专题”产品规范；当前不实现。
- USER 与 GUEST：维持现状，不需要新阶段。

**关联规范：**
- [02-auth.md](02-auth.md) 的 AUTH-08（当前实现）、AUTH-09（规划）
- [12-safety-and-moderation.md](12-safety-and-moderation.md)
- `docs/architecture.md`、`docs/testing.md`

## ROLE-01 目标

1. 把“未登录游客”和“正式账号角色”分开。
2. 把内容审核、内容策展、系统管理三种后台职责分开，避免所有后台能力都集中在 `ADMIN`。
3. 保持最小权限、职责分离和可追溯授权。
4. 明确后台角色不能绕过原有的私人内容边界。

## ROLE-02 角色定义

| 角色 | 标识 | 说明 | 是否存库 |
|---|---|---|---|
| 普通用户 | `USER` | 使用 Somewhere 的慢社交功能 | 是 |
| 内容审核员 | `MODERATOR` | 审核公开内容、处理举报 | 是 |
| 城市故事策展人 | `CURATOR` | 管理精选城市故事和专题 | 是 |
| 系统管理员 | `ADMIN` | 用户管理、角色授权、平台维护 | 是 |
| 未登录游客 | `GUEST` | 只代表没有有效会话 | **否** |

### ROLE-02.1 GUEST

`GUEST` 不是正式账号角色，不写入 `users.role`，不创建 guest 用户行，也不发放会话。

- 匿名可以读取已审核公开的城市故事和地图城市入口。
- 匿名访问邮局、共途、信友、纪念册、审核后台等私人资源时返回 401。
- 前端登录引导只是体验；后端鉴权仍是唯一事实源。
- 现有 `SessionGuard` 已经实现这一语义，不需要新增枚举值。

### ROLE-02.2 USER

`USER` 是所有正式账号的基础角色，拥有现有 Spec 规定的普通业务权限：

- 邮局：草稿、寄出、收信、在途状态；
- 发现：浏览公开故事、发布自己的故事；
- 共途：参与共同经历、停泊 / 续程 / 完成 / 归档；
- 信友：在双方同意后保持持续通信许可；
- 纪念册：个人记忆与有权限的共同内容。

`USER` 不能访问审核、策展、用户管理、角色授权和平台配置接口。

### ROLE-02.3 MODERATOR

负责：

- 查看待审核的公开城市故事；
- 审核通过、驳回、下架公开故事；
- 处理用户举报（依赖 SafetyModule 举报功能）；
- 查看与审核职责有关的必要记录；
- 对自己权限范围内的公开内容执行安全处置。

限制：

- 不能管理用户；
- 不能授予或修改角色；
- 不能修改平台配置；
- 不能读取用户私人明信片、私人记忆或未授权的共同内容；
- 不能审核自己创作的故事；
- 不能通过审核权限绕过既有隐私规则；
- 不能访问全量管理员审计；只能查看与本人审核职责相关的记录。

### ROLE-02.4 CURATOR

负责：

- 查看已经审核通过且允许公开的城市故事；
- 选择和管理精选故事；
- 整理城市故事专题；
- 维护专题展示内容和排序。

限制：

- 不具有内容审核最终决定权，不能执行 `APPROVE / REJECT / REMOVE`；
- 不能管理用户和角色；
- 不能修改平台配置；
- 不能访问用户私人内容；
- 不能把未审核、未授权、已撤回或已下架的内容设为公开精选；
- 不能形成独立于 `ApprovedStoryReader` 的第二套公开数据源。

**依赖：** 当前 PRD 与 Spec 没有“精选故事 / 城市专题”实体，也没有 `show_on_map`、`show_city` 等字段。CURATOR 必须先等待独立的产品规范，不能先造一个空角色或只改前端页面。

### ROLE-02.5 ADMIN

负责：

- 管理普通用户与工作人员账号；
- 管理后台角色与权限；
- 管理必要的平台配置；
- 查看平台管理信息；
- 执行授权范围内的内容管理操作。

限制：

- **不能查看其他用户的邮箱。** 后台用户列表和角色变更接口不返回 email、email 哈希、掩码邮箱或邮箱域名；本人通过 `/auth/me` 查看自己的 email 不受影响。
- 不能无条件读取用户的私人明信片、共同日记和个人记忆。
- 不能绕过审核、送达、封锁或记忆授权规则。
- 不能在没有审计的情况下变更角色或执行敏感管理操作。
- 不能删除或降级最后一个管理员。

## ROLE-03 角色模型决策

### ROLE-03.1 单枚举 + 权限蕴含（本轮采用）

`users.role` 保持单值枚举，增加 `MODERATOR`；`CURATOR` 在精选专题任务中再增加。

权限蕴含：

```text
USER       -> { USER }
MODERATOR  -> { USER, MODERATOR }
CURATOR    -> { USER, CURATOR }
ADMIN      -> { USER, MODERATOR, CURATOR, ADMIN }
```

含义：

- `@Roles('MODERATOR')` 允许 `MODERATOR` 和 `ADMIN`；
- `@Roles('CURATOR')` 允许 `CURATOR` 和 `ADMIN`；
- `@Roles('ADMIN')` 只允许 `ADMIN`；
- 普通业务接口不要求后台角色，只要求有效会话。

### ROLE-03.2 一人多角色

本轮不支持同一账号同时持有 `MODERATOR` 和 `CURATOR`。如果后续确认工作人员需要兼任：

- 必须单独做架构变更；
- 改为 `user_roles(user_id, role, granted_by, granted_at)`；
- 登录/注册响应从 `role` 改为 `roles`；
- 更新守卫、契约、测试和后台 UI；
- 不得用 `ADMIN` 代替所有兼任角色，以免违反最小权限。

### ROLE-03.3 角色生效

`role` 是账号属性，不是新的会话状态。会话每次请求从数据库解析当前角色；角色变更后，下一次请求立即生效，不要求重新登录。

## ROLE-04 权限矩阵

| 能力 | GUEST | USER | MODERATOR | CURATOR | ADMIN |
|---|---|---|---|---|---|
| 浏览公开故事 / 地图 | 允许 | 允许 | 允许 | 允许 | 允许 |
| 发布、编辑自己的故事 | 禁止 | 允许 | 允许 | 允许 | 允许 |
| 查看审核队列 | 禁止 | 禁止 | 允许 | 禁止 | 允许 |
| 通过 / 驳回 / 下架故事 | 禁止 | 禁止 | 允许 | 禁止 | 允许 |
| 处理举报 | 禁止 | 禁止 | 允许（举报功能实现后） | 禁止 | 允许 |
| 管理精选 / 专题 | 禁止 | 禁止 | 禁止 | 允许（功能实现后） | 允许 |
| 查看用户列表 | 禁止 | 禁止 | 禁止 | 禁止 | 允许 |
| 授予 / 撤销角色 | 禁止 | 禁止 | 禁止 | 禁止 | 允许 |
| 查看角色变更审计 | 禁止 | 禁止 | 禁止 | 禁止 | 允许 |
| 修改平台配置 | 禁止 | 禁止 | 禁止 | 禁止 | 允许（仅具体配置项） |
| 查看其他用户邮箱 | 禁止 | 禁止 | 禁止 | 禁止 | **禁止** |
| 读取他人私人明信片 | 禁止 | 禁止 | 禁止 | 禁止 | **禁止** |
| 读取他人私人记忆 | 禁止 | 禁止 | 禁止 | 禁止 | **禁止** |

说明：

- `MODERATOR`、`CURATOR`、`ADMIN` 同时也是 `USER`，仍可使用邮局、共途、信友和纪念册。
- 后台角色不改变任何普通业务接口的私人内容可见性。
- 前端隐藏按钮只影响体验，不构成权限控制。

## ROLE-05 数据模型（规划）

### ROLE-05.1 角色枚举

第一阶段只新增：

```text
UserRole = USER | MODERATOR | ADMIN
```

`CURATOR` 在精选专题任务中与对应业务表一起新增，避免出现没有业务能力的空角色。

### ROLE-05.2 角色变更审计

新增只追加的审计表：

```text
role_changes
- id
- actor_id          UUID NULL      FK users(id)   -- SCRIPT 行为空
- target_user_id    UUID NOT NULL  FK users(id)
- from_role         UserRole NOT NULL
- to_role           UserRole NOT NULL
- source            RoleChangeSource NOT NULL     -- API | SCRIPT
- created_at        TIMESTAMPTZ NOT NULL
```

约束：

- `API` 行必须有 `actor_id` 且 `actor_id <> target_user_id`；`SCRIPT` 行 `actor_id` 为空；
- 只允许 `ADMIN` 通过 HTTP 写入；非生产脚本 `role:grant` 以 `source=SCRIPT` 写入；
- 不保存 email、昵称、密码、会话值或用户私人内容（昵称在读取时联查，不落审计）；
- 与角色更新在同一事务中完成；
- 审计记录不可由普通接口修改或删除。

### ROLE-05.3 不新增

- 不新增 `GUEST` 枚举值；
- 不新增 guest 用户行；
- 不在本轮新增 `user_roles` 多角色表；
- 不在 `users` 表新增 email 可见性字段；
- 不为后台用户列表开放 email。

## ROLE-06 API（规划）

| Method | Path | 允许角色 | 说明 |
|---|---|---|---|
| GET | `/api/v1/moderation/queue` | `MODERATOR`, `ADMIN` | 故事审核队列；TASK-020 已按此实现 |
| POST | `/api/v1/moderation/stories/:id/decision` | `MODERATOR`, `ADMIN` | 通过 / 驳回 / 下架；不能审核自己的故事；TASK-020 已按此实现 |
| GET | `/api/v1/moderation/reports` | `MODERATOR`, `ADMIN` | 举报队列；TASK-020 已按此实现（TASK-018 建立） |
| POST | `/api/v1/moderation/reports/:id/decision` | `MODERATOR`, `ADMIN` | 驳回 / 下架；不能处理针对自己故事的举报；TASK-020 已按此实现 |
| GET | `/api/v1/admin/users?query=&cursor=` | `ADMIN` | 用户列表；只返回 `id/nickname/role/createdAt`，不返回 email |
| PATCH | `/api/v1/admin/users/:id/role` | `ADMIN` | 修改角色；body `{ role }`，不接受 `GUEST` |
| GET | `/api/v1/admin/role-changes` | `ADMIN` | 角色变更审计；不返回 email |
| CURATOR 相关接口 | 待定 | `CURATOR`, `ADMIN` | 必须由精选专题 Spec 定义后再实现 |

### ROLE-06.1 用户列表与查找

由于 ADMIN 不能查看其他用户的邮箱，用户列表和查找必须使用非邮箱标识：

- 返回字段固定为 `id`、`nickname`、`role`、`createdAt`；
- 支持按 `id` 精确查找；
- 支持按 `nickname` 查找；昵称不唯一时返回多条，由后台根据 `id` 区分；
- 不提供按 email 查找；
- 不返回 email 的明文、掩码、哈希或域名；
- 角色变更以列表中的 `id` 为目标，不由客户端提交 email。

查找语义（TASK-021 确认）：

- `query` 可省略或为纯空白，此时按 `createdAt DESC, id DESC` 浏览最新用户；
- `query` 为合法 UUID 时按 `id` 精确匹配；
- 其余情况按 `nickname` 大小写不敏感包含匹配；昵称不唯一时返回多条；
- 默认 20 条、最大 50 条，游标分页，不返回总数。

管理员本人通过 `/auth/me` 查看自己的 email 不受影响；本限制针对查看其他用户的邮箱。这是有意的隐私取舍：管理员可以完成角色管理，但不能把后台变成邮箱查询工具。

### ROLE-06.2 角色变更规则

- 只有 `ADMIN` 可以修改角色；
- 不能授予 `GUEST`、未知角色或空角色（422）；
- 不能把最后一个 `ADMIN` 降级（409 `ROLE_CHANGE_CONFLICT`）；判定在事务内锁定全部 `ADMIN` 行后计数，避免并发互降；
- 禁止管理员修改自己的角色，先于幂等判定，返回 403 `FORBIDDEN`，不写审计；
- 重复设置同一角色幂等，返回 200 且不写审计；
- 目标用户不存在返回 404 `RESOURCE_NOT_ACCESSIBLE`；
- 角色变更与 `role_changes` 同事务；非生产脚本 `role:grant` 也写 `source=SCRIPT`、`actor_id=NULL` 的审计；
- 角色变更成功后，目标用户下一次请求即使用新角色，不撤销现有会话；
- 不允许通过后台接口读取或导出 email。

## ROLE-07 分阶段实施

### R0 · 现状与 GUEST 语义（现在）

- 保持 `USER | ADMIN`；
- 保持 `ADMIN` 故事审核；
- 补文档与测试：GUEST 不落库、匿名公开可读、私人接口 401；
- 不改认证、邮箱、密码和会话。

### R1 · MODERATOR 最小切片（TASK-020 已完成）

前置：TASK-009/010 的最小封锁与双向信友完成，避免同时改多个领域；举报功能由 TASK-018 完成。

实现（2026-11-01 实测）：

- `UserRole` 增加 `MODERATOR`（第 18 次迁移，只加枚举值）；
- `RolesGuard` 支持权限蕴含，判定收敛到纯函数；
- 故事审核两个端点、举报处理两个端点允许 `MODERATOR`；
- 非生产脚本改为 `role:grant --role=MODERATOR|ADMIN`，缺省 `ADMIN`；
- 测试 USER 403、MODERATOR 200、ADMIN 200、自审 403、自举报冲突 403、私人内容 404。

不实现：

- 用户管理；
- 角色管理 UI 与 `role_changes` 审计；
- CURATOR。

### R2 · ADMIN 用户与角色管理

状态：TASK-021 已完成（2026-11-02 实测）。

实现：

- `GET /admin/users`：可空 `query` 浏览或查找，只返回 `id/nickname/role/createdAt`；
- `PATCH /admin/users/:id/role`：三个角色互转，自改 403、最后管理员 409、同角色幂等；
- `GET /admin/role-changes`：游标分页，返回 `actor/target` 当前昵称与 `source`；
- `role_changes` 审计表（`source=API|SCRIPT`，脚本 `actor_id` 为空），与角色更新同事务；
- 最后管理员保护使用事务内管理员行锁；
- 后台 `/admin/users` 与 `/admin/role-changes` 页面与确认流程；
- 管理员不能查看 email 的契约与 E2E 断言。

### R3 · MODERATOR 举报处理（已并入 R1）

> 2026-11-01 范围调整：举报功能已由 TASK-018 实现，TASK-020 直接把两个举报端点开放给 `MODERATOR`，R3 不再单列。
> **仍未实现**的是私人内容举报的「证据读取」流程：任何后台角色都不得批量读取私人明信片、共同日记或个人记忆；该能力需要独立、最小、受审计的设计，另行立项。

已实现：

- 举报队列与处理权限（公开故事举报，字段最小化）；
- MODERATOR 仍不能读取他人私人明信片或个人记忆。

未实现：

- 私人内容举报 target、证据读取审计；
- 批量查询或导出。

### R4 · CURATOR（P1）

前置：

- “精选故事 / 城市专题”进入 PRD 与独立 Spec；
- 明确专题表、排序、公开入口和撤回联动；
- 继续复用 `ApprovedStoryReader` 的公开谓词。

实现：

- `UserRole` 增加 `CURATOR`；
- 专题管理接口与页面；
- 只能选择已审核、已发布、已授权、未归档的故事；
- 故事撤回/下架后专题同步消失；
- CURATOR 不能审核、不能管理用户、不能查看私人内容。

## ROLE-08 安全与隐私规则

1. **邮箱最小暴露**
   - 注册/登录只用于本人认证；
   - 他人资料、公开故事、审核队列、后台用户列表都不返回 email；
   - ADMIN 也不能查看其他用户的邮箱；本人通过 `/auth/me` 查看自己的 email 不受影响；
   - 日志、错误、审计不记录 email。

2. **私人内容边界**
   - ADMIN 和 MODERATOR 都不因角色获得私人明信片、共同日记、个人记忆的读取权；
   - 现有 `PostcardService`、未来的 `MemoryReader` 不得增加“管理员直通”分支；
   - 举报证据读取必须是独立、最小、受审计的流程。

3. **审核与策展分离**
   - MODERATOR 决定内容是否公开；
   - CURATOR 只能在已公开内容中组织和排序；
   - CURATOR 不能把未审核内容变为公开；
   - ADMIN 可以执行两类操作，但必须遵守同一套公开谓词和审计。

4. **角色授权**
   - 只有 ADMIN 能修改角色；
   - 不能授予 GUEST；
   - 最后一个 ADMIN 不能降级；
   - 每次变更写审计；
   - 前端隐藏入口不是权限控制。

5. **GUEST**
   - 不存库、不发会话、不创建账号；
   - 只通过“是否有有效会话”判断；
   - 公开资源匿名可读，私人资源 401。

## ROLE-09 验收（未来任务使用）

> ROLE-AC-04/05 已由 TASK-021 执行；其余验收项仍为规划。

### ROLE-AC-01 · GUEST 与 USER 边界

匿名访问公开故事 200；匿名访问 `/penpals`、`/postcards/inbox`、`/moderation/queue` 401；数据库中不存在 `GUEST` 角色行。

### ROLE-AC-02 · MODERATOR 审核

USER 访问审核队列 403；MODERATOR 200；ADMIN 200；MODERATOR 可以通过/驳回/下架；MODERATOR 审核自己的故事 403 且不写审计。

### ROLE-AC-03 · MODERATOR 限制

MODERATOR 访问用户管理、角色管理、平台配置接口 403；访问他人私人明信片/记忆 404；不能查看全量角色审计。

### ROLE-AC-04 · ADMIN 用户与角色管理

ADMIN 可浏览用户或按 `id` / `nickname` 找到用户；响应不含 email；可以在 `USER/MODERATOR/ADMIN` 之间修改角色；目标用户下一次请求获得新权限；非 ADMIN 调用返回 403。

### ROLE-AC-05 · 角色变更安全

不能授予 `GUEST`；不能把最后一个 ADMIN 降级（409）；不能修改自己的角色（403，含同角色请求）；每次成功变更写一条审计，`source=SCRIPT` 的脚本变更同样留痕；重复设置幂等且不新增审计。

### ROLE-AC-06 · ADMIN 私人内容边界

ADMIN 访问他人明信片详情、未来他人个人记忆均 404；不得通过后台接口批量读取或导出私人内容；错误与日志不出现正文、email、会话值。

### ROLE-AC-07 · CURATOR（未来）

CURATOR 只能操作 `APPROVED + published + consented + not archived` 的故事；不能审核；不能把未审核/已撤回/已下架故事放入专题；故事撤回后专题公开结果同步消失。

### ROLE-AC-08 · 回归与门禁

TASK-001～020 全部测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行并通过。

## ROLE-10 非目标

- 不实现通用 RBAC 权限表、权限点编辑器或可视化权限树；
- 不实现一人多角色（除非另行批准架构变更）；
- 不把 GUEST 写入数据库；
- 不实现完整举报、封锁、`RESTRICT` 处置（属于 SafetyModule）；
- 不实现精选故事/专题（属于 CURATOR 前置功能）；
- 不允许 ADMIN 查看其他用户的邮箱；
- 不允许任何角色绕过私人信件、私人记忆和送达规则；
- 不新增管理员专用登录入口；
- 不新增“申请管理员”或“申请审核员”的公开接口。

## ROLE-11 依赖与顺序

```text
当前：USER | ADMIN
  ↓
TASK-009/010：最小封锁、双向信友
  ↓
R1：MODERATOR 最小切片
  ↓
R2：ADMIN 用户与角色管理（TASK-021 已完成）
  ↓
R3：MODERATOR 举报处理（已并入 R1）
  ↓
R4：CURATOR + 精选专题（P1，依赖独立产品 Spec）
```

角色扩展不得与信友、纪念册、举报功能混在同一个任务中；每个阶段必须有独立的任务卡、RED 测试和验收证据。

# SAFETY · 审核、封锁、举报与隐私保护

**优先级：P0** · 跨模块约束 · 归属：SafetyModule  
这是所有开发任务的安全基线，不可因“先实现效果”而跳过。

> TASK-009 实现状态（2026-10-29）：已实现最小封锁：`user_blocks`、`GET/POST/DELETE /api/v1/safety/blocks`，并在邮局收件人 / 草稿 / 发送与共途 `canSend` 中拦截。**未实现**：举报、完整审核处置、`RESTRICT`、封锁后隐藏已送达历史。当前封锁只阻止新的通信行为，不删除历史。
>
> TASK-010 实现状态（2026-10-30）：`PenpalPolicy` 消费 `BlockPolicy`。任一方向封锁时，信友不进入 `ACTIVE`、列表隐藏、新的同意返回 403 `CONTACT_BLOCKED`；撤销始终可用；同意行不被删除，解除封锁后按双方原 `ALLOW` 恢复。
>
> TASK-018 实现状态（2026-11-01）：新增公开城市故事举报最小切片：`reports`、`POST /safety/reports`、ADMIN 举报队列与 `DISMISS/REMOVE_STORY` 裁决；下架复用故事审核事务。**未实现**：私人明信片/共途/日记举报、`RESTRICT`、通知与举报申诉。
>
> TASK-020 实现状态（2026-11-01）：新增 `MODERATOR` 角色与权限蕴含；故事审核队列/裁决、举报队列/裁决 4 个端点改为要求 `MODERATOR`（`ADMIN` 自动满足）。
>
> TASK-021 实现状态（2026-11-02）：`ADMIN` 用户与角色管理、`role_changes` 审计与后台页面已完成；`MODERATOR` 仍不能访问用户管理。**未实现**：私人内容举报与证据读取、`RESTRICT`。
>
> 角色模型变更（2026-11-05）：移除规划中的 `CURATOR`，后台角色固定为 `USER | MODERATOR | ADMIN`。
>
> TASK-025 实现状态（2026-11-05）：私人明信片举报最小切片：收件人举报、300 字证据快照（30 天）、`GET /moderation/reports/{id}/evidence`（读审计）、`RESTRICT_POSTCARD` 裁决与发件人通知。**未实现**：双城日记/共途/个人记忆举报、申诉、附件与用户级 `RESTRICT`。

## SAFETY-01 风险边界

Somewhere 面向成年人的陌生人异步交流；主要风险是骚扰、滥用通信权限、公开个人信息、私人记忆泄露、违规内容、冒用身份和通过接力绕过封锁。

任何可能对外展示的信息，后端必须能回答：谁创作、谁允许公开、是否审核、谁可以现在访问、如何撤回。

## SAFETY-02 内容审核

| 内容类型 | P0 默认行为 |
|---|---|
| 城市公开故事 | 提交后 `PENDING`，审核通过且进入活跃池才公开 |
| 私人明信片 | 默认私人、收件前隔离正文；举报后可进入安全处理流程 |
| 个人记忆 | 只属于作者，不自动提交公开审核 |
| 双城日记 | 私有衍生记录；安全下架源内容时同步受限 |
| 善意接力 | P1，上线前必须有审核及滥用防护 |
| 共同手帐 | P1，成员控制共享；公开传播需另行审核与授权 |

审核可以由人工、可审计规则或辅助工具完成；AI 审核不是自动信任来源。审核日志记录动作与原因，不在普通用户接口暴露审核员内部备注。

## SAFETY-03 封锁与报告

- 任意用户可针对另一个用户执行封锁，**立即禁止新的通信、持续联系及接力触达**。
- TASK-009 的最小封锁已覆盖邮局收件人、草稿、发送和共途 `canSend`；TASK-010 起同时覆盖信友列表、信友请求与 `PenpalPolicy.canContinueContact`。封锁是单向记录，但拦截对双方生效。
- 封锁既不要求说明理由，也不向被封锁者发送特殊羞辱性提示。TASK-009 不改变已送达信件的读取权；历史数据保留，解除封锁后恢复新的通信。
- 举报支持 `targetType`, `targetId`, `reason`, `details?`，用户只能提交自己有权限触达的对象；速率限制与滥用防控。
- 被举报对象在调查期间的可见性由审核策略决定，不能自动作为公开定罪。
- 后台工作人员（`MODERATOR` 或 `ADMIN`，由后端授权）可在公开内容范围内查看必要证据并执行 `APPROVE/REJECT/REMOVE`；TASK-025 起私人明信片可通过举报裁决执行 `RESTRICT_POSTCARD`，用户级 `RESTRICT` 仍无写入口。
- 封锁或举报不能通过重新建立共途、信友身份、善意接力或更换公开入口绕过。

## SAFETY-04 接口

- `GET /api/v1/safety/blocks`：本人发起的封锁列表；不返回 email 或“谁封锁了我”。TASK-009 已实现。
- `POST /api/v1/safety/blocks`：封锁用户；重复调用幂等；不能封锁自己；目标不存在 404。TASK-009 已实现。
- `DELETE /api/v1/safety/blocks/:userId`：由封锁者本人解除；重复调用幂等。TASK-009 已实现。
- `POST /api/v1/safety/reports`：提交公开故事举报；TASK-018 已实现，本阶段只接受 `targetType=STORY`。
- `GET /api/v1/moderation/reports?status=OPEN|ALL`：`MODERATOR` 与 `ADMIN` 查看举报队列；TASK-018 已实现，TASK-020 起允许 `MODERATOR`。
- `POST /api/v1/moderation/reports/:id/decision`：`MODERATOR` 与 `ADMIN` 驳回或下架；TASK-018 已实现，TASK-020 起允许 `MODERATOR`。
- `GET /api/v1/moderation/queue`：`MODERATOR` 与 `ADMIN` 访问；匿名 401，普通用户 403。TASK-005 已实现，TASK-020 起允许 `MODERATOR`。
- `POST /api/v1/moderation/stories/:id/decision`：`MODERATOR` 与 `ADMIN` 执行故事审核；匿名 401，普通用户 403。TASK-005 已实现，TASK-020 起允许 `MODERATOR`。
- `POST /api/v1/moderation/targets/:id/restrict`：安全操作必须审计；仅 `ADMIN`（未实现）。

角色定义、授予方式和会话解析见 [02-auth.md](02-auth.md) 的 AUTH-08（当前实现）与 AUTH-09（规划）；完整四角色设计见 [15-roles-and-permissions.md](15-roles-and-permissions.md)。前端隐藏入口不构成权限控制。

管理员不得审核自己创作的故事：即使拥有 `ADMIN` 角色，对本人故事执行 `APPROVE/REJECT/REMOVE` 返回 403 `FORBIDDEN`，且不写入审核动作。该限制用于最小化利益冲突，演示和 E2E 使用两个账号。

TASK-005 已实现“城市故事审核最小闭环”：审核队列、通过 / 驳回 / 下架、自审拒绝与 `story_review_actions` 审计。TASK-009 已实现最小封锁与邮局/共途拦截；TASK-010 已把封锁叠加到信友授权与邮局信友来源；TASK-018 已实现公开故事举报、举报队列与驳回/下架裁决；TASK-020 新增 `MODERATOR` 并把上述 4 个后台端点从 `ADMIN` 调整为 `MODERATOR`（`ADMIN` 通过权限蕴含继续可用）。私人内容举报、通用安全处置和 `RESTRICT` 的实际执行仍未实现，不得在界面或文档中宣称已具备。

请求拒绝需要稳定错误码，不在 API 错误中透露举报人或内部证据。

## SAFETY-05 授权顺序（每次资源读取 / 写入）

1. 身份认证（匿名可访问公开资源除外）。
2. 本人或明确授予访问权的关系验证。
3. 封锁 / 安全限制状态。
4. 发布授权 + 审核公开状态（对公开资源）或送达状态（对私人明信片）。
5. 数据最小化输出：只返回该用户需要的字段。

前端路由隐藏按钮只是体验，不等于权限控制。管理员也不能绕过审计任意导出私人明信片。

## SAFETY-06 账号、隐私与运维

- 收集最少必要信息：邮箱、昵称、城市级设置；禁止默认索取手机通讯录、精确坐标。
- 产品首版要求成年人自声明；公开部署前依据运营地区核对适用隐私和未成年人保护法律。
- 不在日志、Trace、监控中记录密码、Token、完整正文或用户隐私详情。
- 区分逻辑撤回公开权限与实际删除数据；删除时必须考虑缓存、备份、法定保留义务，政策在上线前明确。
- 本地演示与自动化仅使用虚构账号，绝不把真实用户内容导入测试数据。
- 生产环境保管密钥、数据库凭据、Cookie 密钥与邮件令牌；不提交到 Git。

## SAFETY-07 公开故事的并发与缓存

城市故事站和地图都只能通过同一个 `ApprovedStoryReader` 查询公开集合。审核下架或作者撤回后，任何缓存路径必须失效或受权限查询控制；不能出现“站内已下架但地图仍可见”。

## SAFETY-08 验收

- 未登录访问私有邮箱、共途和记忆遭拒；修改资源 ID 不改变结果。
- 封锁立即阻止新联系，即使之前有有效信友授权。
- 未审核公开故事只对作者与审核员可见；被下架后所有公共入口均消失。
- 普通用户无法访问后台审核操作或查看投诉者信息。
- 用户只能操作本人的封锁、公开授权与私人内容。
- 个人记忆只允许本人创建、读取、编辑和删除；`ADMIN` 通过 ID 猜测也返回 404；共途、信友与封锁关系都不构成读取授权。
- 错误信息与日志无密码、会话 Cookie、密文密钥和他人私信正文。
- 在途信件始终受送达前隔离保护，不因错误或通知泄露内容。

## SAFETY-10 公开故事举报最小切片（TASK-018 实现）

> 2026-11-01 实现并验收。本切片只处理公开城市故事，不读取任何私人内容。

### 10.1 目标与边界

- 已登录用户可以举报一篇当前公开的城市故事；匿名 401。
- 举报不自动隐藏故事，也不改变故事状态；只有管理员 `REMOVE_STORY` 才下架。
- 管理员只能看到公开故事的标题、正文与标签；不读取私人明信片、共途、双城日记或个人记忆。
- 本阶段不实现私人内容 target、`RESTRICT`、`MODERATOR`、通知、申诉、附件或自动审核。
- 用户骚扰的即时工具仍是封锁；举报不替代封锁。

### 10.2 数据模型

- 枚举：`ReportTargetType`（`STORY`）、`ReportReason`（`PRIVACY/CONTACT_INFO/HARASSMENT/ILLEGAL/OTHER`）、`ReportStatus`（`OPEN/DISMISSED/ACTIONED`）、`ReportResolution`（`DISMISS/REMOVE_STORY`）。
- `reports`：`id`、`reporter_id`、`target_type`、`target_id`、`reason`、`details?`、`status`、`open_key?`、`created_at`、`resolved_at?`、`resolved_by_id?`、`resolution_action?`。
- `details` 最多 500 个 Unicode 字符；空白规范化为 `null`。
- `open_key = reporterId:STORY:targetId`，可空唯一；处理时清空，保证同一举报人对同一故事最多一个 OPEN 举报。
- 目标为多态引用，本阶段只允许 `STORY`；故事软下架，不建 `stories` 外键，由服务层校验。
- 数据库检查 `OPEN` 必须有 `open_key` 且无处理字段；`DISMISSED` 必须 `resolution_action=DISMISS`；`ACTIONED` 必须 `resolution_action=REMOVE_STORY`。
- 不新增 `moderation_actions`；故事下架继续写 `story_review_actions`，举报行记录处理结果。

### 10.3 API

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| POST | `/api/v1/safety/reports` | 登录用户 | body `{ targetType:'STORY', targetId, reason, details? }`；201 `{ id, status, createdAt }` |
| GET | `/api/v1/moderation/reports?status=OPEN\|ALL&limit=&offset=` | `ADMIN` | 举报队列；默认 `OPEN`，按创建时间升序 |
| POST | `/api/v1/moderation/reports/:id/decision` | `ADMIN` | body `{ action:'DISMISS'\|'REMOVE_STORY' }`；200 `{ id, status, resolvedAt }` |

错误：

- 401 `AUTH_REQUIRED`；403 `FORBIDDEN`；404 `RESOURCE_NOT_ACCESSIBLE`；
- 422 `VALIDATION_ERROR`（自举报、原因/说明非法）；
- 409 `REPORT_ALREADY_OPEN`、409 `REPORT_STATE_CONFLICT`、409 `STORY_STATE_CONFLICT`；
- 429 `RATE_LIMITED`（每账号滚动 24 小时最多 5 次举报）。

响应字段白名单：

- 举报创建只返回 `id/status/createdAt`；
- 队列返回 `id/status/reason/details/createdAt/reporter{id,nickname}/target{type,story{id,title,body,topicTags}|null}`；
- 不返回 email、authorId、坐标、密码、会话或内部备注。

### 10.4 管理员裁决

- `DISMISS`：举报 `DISMISSED`，故事不变。
- `REMOVE_STORY`：复用 `StoryService` 的 `REMOVE` 事务，故事从故事站与地图同步消失，写 `story_review_actions`；举报 `ACTIONED`。
- 管理员是故事作者：`DISMISS` 与 `REMOVE_STORY` 均 403，举报保持 OPEN；需要另一名 `ADMIN`。
- 故事在举报后已不可见：队列 `story=null`；只允许驳回；`REMOVE_STORY` 返回 409。
- 重复裁决 409；并发裁决只允许一个成功。
- 不自动把其他举报一并处理；不自动隐藏故事；不向作者或举报人发送通知。

### 10.5 验收

- 举报公开故事 201；自举报 422；未公开/已撤回/已下架 404；非法输入 422；重复 409；超限 429；匿名 401。
- 举报后故事仍公开；公开接口无举报标记。
- 普通用户不能访问队列/裁决；`ADMIN` 可读取公开故事内容，响应无 email/authorId/坐标。
- `DISMISS` 保持故事；`REMOVE_STORY` 使故事从故事站与地图消失并写审计。
- 管理员不能处理自己故事的举报；重复裁决 409。
- 数据库拒绝空白 details、重复 open key、非法状态/处理组合。
- 既有封锁、故事审核、邮局、共途、信友、记忆与认证回归通过。

## SAFETY-09 角色扩展（TASK-020 实现 MODERATOR 最小切片）

> 2026-10-29 记录目标；2026-11-01 由 TASK-020 实现 `MODERATOR`：故事审核与公开故事举报处理要求 `MODERATOR`，`ADMIN` 通过蕴含自动满足。2026-11-05 移除规划中的 `CURATOR`。完整设计见 [15-roles-and-permissions.md](15-roles-and-permissions.md)。

- 后台角色固定为 `USER | MODERATOR | ADMIN`；`MODERATOR` 为内容审核员，不再规划 `CURATOR`（城市故事策展人）。
- 故事审核与举报处理的 4 个端点已从 `ADMIN` 调整为 `MODERATOR`（`ADMIN` 仍可用）；普通用户 403、匿名 401 的回归保持不变。
- `MODERATOR` 可以审核公开故事、处理公开故事举报，但不能管理用户、角色和平台配置，不能读取私人明信片、共同日记或个人记忆。
- `ADMIN` 不能查看其他用户的邮箱；后台用户列表只使用 `id/nickname/role/createdAt`。`ADMIN` 也不能读取私人信件或私人记忆。
- 举报证据读取必须是独立、最小、受审计的流程；不得为任何后台角色增加私人内容的批量查询或导出。TASK-025 以「举报时冻结 300 字 + 单条读取 + 30 天时效 + 每次审计」实现该要求。
- 角色授予/撤销只能由 `ADMIN` 执行，必须写审计；不能授予 `GUEST`，不能降级最后一个 `ADMIN`。
- 前端隐藏后台入口不构成权限控制；所有后台接口继续由 `SessionGuard + RolesGuard` 强制鉴权。
## SAFETY-11 私人明信片举报、证据与受限处置（TASK-025 实现）

> 2026-11-05 实现并验收。只处理收件人对已送达明信片的举报；不覆盖双城日记、共途与个人记忆。

### 11.1 目标与边界

- 只有**收件人**可以对「已送达且已到点」的明信片发起举报；发件人、第三人、在途、已受限一律 404。
- 举报不自动隐藏内容；只有工作人员裁决 `RESTRICT_POSTCARD` 才把信件置为受限。
- 证据是**举报时冻结**的最小快照：正文前 300 个 Unicode 字符 + 白名单元数据（寄出时间、送达时间、是否共途、举报前是否已封锁发件人）。
- 证据 **30 天**后不可读（410），行与审计保留；不提供列表、搜索、批量读取或导出。
- 每次读取证据都写 `evidence_access_log`，并累加 `view_count`、记录 `first_viewed_at`。
- 不向被举报人披露举报人、原因或证据内容；举报人也不收到处置结果通知。

### 11.2 数据模型

- 枚举：`ReportTargetType` 增加 `POSTCARD`；`ReportResolution` 增加 `RESTRICT_POSTCARD`；`NotificationKind` 增加 `POSTCARD_RESTRICTED`；新增 `EvidenceAccessAction`（`VIEW`）。
- `report_evidence`：`id`、`report_id`（唯一）、`excerpt`（≤300）、`metadata`（JSONB 白名单）、`created_at`、`expires_at`、`first_viewed_at`、`view_count`。
- `evidence_access_log`：`id`、`evidence_id`、`actor_id`、`action`、`created_at`；只追加，不可修改或删除。
- `reports` 的检查约束放宽为 `ACTIONED AND resolution_action IN ('REMOVE_STORY','RESTRICT_POSTCARD')`。
- 不建明信片外键，继续多态引用 + 服务层校验；不新增 `moderation_actions`。

### 11.3 API

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| POST | `/api/v1/safety/reports` | 登录用户（收件人） | body `{ targetType:'POSTCARD', targetId, reason, details? }`；201 `{ id, status, createdAt }` |
| GET | `/api/v1/moderation/reports/{id}/evidence` | `MODERATOR`, `ADMIN` | 200 证据片段与元数据；404 非私人举报；410 已过期 |
| POST | `/api/v1/moderation/reports/{id}/decision` | `MODERATOR`, `ADMIN` | `DISMISS` 或 `RESTRICT_POSTCARD`；200 `{ id, status, resolution, resolvedAt }` |

错误：401 `AUTH_REQUIRED`；403 `FORBIDDEN`（工作人员是当事人）；404 `RESOURCE_NOT_ACCESSIBLE`；409 `REPORT_ALREADY_OPEN` / `REPORT_STATE_CONFLICT` / `POSTCARD_STATE_CONFLICT`；410 `EVIDENCE_EXPIRED`；422 `VALIDATION_ERROR`（`details:blank`、`details:length`、`action:invalid`）；429 `RATE_LIMITED`（每账号 24 小时 5 次）。

响应字段白名单：

- 举报队列的私人目标只返回 `{ type:'POSTCARD', story:null, postcard:{ id, status, evidenceAvailable, evidenceExpiresAt, evidenceViewed } }`；
- 证据只返回 `reportId/targetId/targetStatus/excerpt/metadata/createdAt/expiresAt/firstViewedAt/viewCount`；
- 不返回完整正文、发件人 ID、邮箱、城市、会话或举报人以外的身份。

### 11.4 裁决与通知

- `DISMISS`：举报关闭，明信片状态不变。
- `RESTRICT_POSTCARD`：只允许 `DELIVERED → RESTRICTED` 的条件更新；成功后 `body` 对收发双方都为 `null`，列表保留该信。
- 工作人员是收件人或发件人时 403，需另一名工作人员。
- 处置成功后给**发件人**写一条 `POSTCARD_RESTRICTED` 通知（事件键 `postcard_restricted:<postcardId>`），失败只记日志不影响裁决。
- 不通知举报人，不在通知里携带原因、举报人或证据。

### 11.5 验收

- 收件人举报 201；发件人/第三人/在途/已受限 404；重复 409；非法输入 422；匿名 401。
- 队列不泄露正文、发件人、email；证据恰为前 300 字符且写审计。
- 证据过期 410 且不含片段；普通用户访问证据 403。
- 处置后双方 `body` 均为 `null`；发件人一条通知、举报人零条；重复裁决 409。
- 工作人员是当事人 403；动作与目标类型不匹配 422。
- 既有公开故事举报、封锁、邮局、共途、信友、记忆与角色测试保持通过。

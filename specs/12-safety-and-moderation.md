# SAFETY · 审核、封锁、举报与隐私保护

**优先级：P0** · 跨模块约束 · 归属：SafetyModule  
这是所有开发任务的安全基线，不可因“先实现效果”而跳过。

> 实现状态（2026-12-24）：`user_blocks` 封锁全链路编排（邮局写寄抗探测与在途 `DELIVERED_SUPPRESSED` 抑止、共途伪装停泊、邀约隐匿/即撤、信友拦截、书房 `CLOSED_UNSEALED` 与单方确认票清理）、公开故事审核与巡检下架（含本地隐私风险预检与同事务清空向量）、公开故事与私人明信片举报（收件人发起、300 字证据快照 30 天、读取只追加审计、`RESTRICT_POSTCARD` 全视图联动与随机延迟脱敏通知、本人举报状态追踪 `GET /api/v1/safety/reports/mine`、同目标聚合分诊与批量裁决）、前后台四重物理隔离（`users` / `admins`：`SUPER_ADMIN | CONTENT_MODERATOR`，`ROLES-P0-02`）与能力限制单管控（`account_restriction_orders`：`POSTING_RESTRICTED / INVITE_RESTRICTED / LOGIN_SUSPENDED`，`ROLES-P0-03`）均已实现。详见 [15-roles-and-permissions.md](15-roles-and-permissions.md) 与 `docs/adr/0015`。代码见 `apps/api/src/modules/{safety,story,admin,admin-audit,auth,notification}/`。
>
> **未实现**：双城日记 / 共途 / 私人手记与书册举报 target、用户级通用安全处置、举报申诉与附件、封锁后隐藏已送达历史。当前封锁只阻止新的通信行为，不删除历史；`PenpalPolicy` 消费 `BlockPolicy`，任一方向封锁时信友不进入 `ACTIVE`，解除后按双方原 `ALLOW` 恢复。不得在界面或文档中宣称未实现能力已具备。

## SAFETY-01 风险边界

Somewhere 面向成年人的陌生人异步交流；主要风险是骚扰、滥用通信权限、公开个人信息、私人记忆泄露、违规内容与冒用身份。

任何可能对外展示的信息，后端必须能回答：谁创作、谁允许公开、是否审核、谁可以现在访问、如何撤回。

## SAFETY-02 内容审核

| 内容类型 | P0 默认行为 |
|---|---|
| 城市公开故事 | 提交后 `PENDING`，审核通过且进入活跃池才公开 |
| 私人明信片 | 默认私人、收件前隔离正文；举报后可进入安全处理流程 |
| 个人记忆 | 只属于作者，不自动提交公开审核 |
| 双城日记 | 私有衍生记录；安全下架源内容时同步受限 |
| 共同手帐 | P1，成员控制共享；公开传播需另行审核与授权 |

审核可以由人工、可审计规则或辅助工具完成；AI 审核不是自动信任来源。审核日志记录动作与原因，不在普通用户接口暴露审核员内部备注。

## SAFETY-03 封锁与报告

- 任意用户可针对另一个用户执行封锁，**立即禁止新的通信与持续联系**。
- TASK-009 的最小封锁已覆盖邮局收件人、草稿、发送和共途 `canSend`；TASK-010 起同时覆盖信友列表、信友请求与 `PenpalPolicy.canContinueContact`。封锁是单向记录，但拦截对双方生效。
- 封锁既不要求说明理由，也不向被封锁者发送特殊羞辱性提示。TASK-009 不改变已送达信件的读取权；历史数据保留，解除封锁后恢复新的通信。
- **封锁全链路编排（ROLES-P0-10 已实现）**：`SafetyService.block` 在封锁写入的同一事务内联动两个无环叶子模块——`PassageInvitationInvalidator.cancelPendingForBlockInTx`（取消发起方 `PENDING` 邀请并退回托管草稿，PASS3-03B）与 `NotebookSealInvalidator.clearUnsealedConfirmationsForBlockInTx`（按 id 升序锁 `shared_spaces` 后清理双方未合册年册的单方确认票，已 `SEALED` 年册不动，ROLES-P0-09/10）。清理不产生任何通知；被封锁方在写寄（中性 409）、在途（`DELIVERED_SUPPRESSED`）、邀约（隐匿/即撤/新邀中性拒收）、共途（伪装停泊）与书房（`CLOSED_UNSEALED`）上均呈中性防探测降级态。
- 举报支持 `targetType`, `targetId`, `reason`, `details?`，用户只能提交自己有权限触达的对象；速率限制与滥用防控。
- 被举报对象在调查期间的可见性由审核策略决定，不能自动作为公开定罪。
- 管理员（`admins`：`SUPER_ADMIN | CONTENT_MODERATOR`，经 `AdminAuthGuard` 鉴权）可在公开内容范围内查看必要证据并执行 `APPROVE/REJECT/REMOVE`；私人明信片可通过举报裁决执行 `RESTRICT_POSTCARD`；前台用户能力限制经 `account_restriction_orders`（`POSTING_RESTRICTED / INVITE_RESTRICTED / LOGIN_SUSPENDED`）签发与解除。
- 封锁或举报不能通过重新建立共途、信友身份或更换公开入口绕过。

## SAFETY-04 接口

- `GET /api/v1/safety/blocks`：本人发起的封锁列表；不返回 email 或“谁封锁了我”。TASK-009 已实现。
- `POST /api/v1/safety/blocks`：封锁用户；重复调用幂等；不能封锁自己；目标不存在 404。TASK-009 已实现。
- `DELETE /api/v1/safety/blocks/:userId`：由封锁者本人解除；重复调用幂等。TASK-009 已实现。
- `POST /api/v1/safety/reports`：提交举报；TASK-018 已实现公开故事举报（`targetType=STORY`），TASK-025 起收件人可举报私人明信片（`targetType=POSTCARD`，冻结 300 字证据快照）。
- `GET /api/v1/safety/reports/mine`：本人举报状态追踪（ROLES-P0-10 已实现）；只返回 `id/targetType/reason/status/resolutionAction/createdAt/resolvedAt`，按创建时间倒序；不返回补充说明、证据、目标内容或操作管理员；`admin_token` 与匿名 401。
- `GET /api/v1/moderation/reports?status=OPEN|ALL&grouped=true|false`：仅管理员查看举报队列（STORY 与 POSTCARD）；TASK-018 已实现，roles-p0 起由 `AdminAuthGuard + AdminRolesGuard` 强制鉴权，`ROLES-P1-07` 扩展 `grouped=true` 按 `(targetType, targetId)` 聚合分诊。
- `POST /api/v1/moderation/reports/batch-decision`：仅管理员对同目标全部 `OPEN` 举报在单一事务内原子裁决并逐条推送 `REPORT_RESOLVED` 通知（`ROLES-P1-07`）。
- `POST /api/v1/moderation/reports/:id/decision`：仅管理员裁决 `DISMISS / REMOVE_STORY / RESTRICT_POSTCARD`；TASK-018 已实现，roles-p0 起由 `AdminAuthGuard + AdminRolesGuard` 强制鉴权；裁决后向举报人写 `REPORT_RESOLVED` 通知（PASS3-04A）。
- `GET /api/v1/moderation/queue`：仅管理员（`AdminAuthGuard`）访问；匿名与 C 端凭据 401。
- `POST /api/v1/moderation/stories/:id/decision`：仅管理员执行故事审核；匿名与 C 端凭据 401。
- `GET /api/v1/moderation/stories/published`：仅管理员按城市 / 时间巡检已发布故事（`ROLES-P0-08`）。
- `POST /api/v1/moderation/targets/:id/restrict`：通用跨类型目标限制端点（未实现；前台账号能力限制单改由 `POST /api/v1/admin/users/:id/restrictions` 承载）。

角色定义、授予方式和会话解析见 [02-auth.md](02-auth.md) 的 AUTH-08；完整角色设计见 [15-roles-and-permissions.md](15-roles-and-permissions.md)。前端隐藏入口不构成权限控制。

前后台账号池物理隔离后，管理员无前台投稿能力，从结构上杜绝自审自处。

已实现：城市故事审核与巡检下架闭环（队列、通过 / 驳回 / 下架、本地隐私预检、`story_review_actions` 审计）、封锁全链路编排、公开故事与私人明信片举报（证据快照 + 读取审计 + `RESTRICT_POSTCARD` + 本人举报状态追踪 + 同目标聚合分诊与批量裁决）、能力限制单与四重物理隔离管理台。仍未实现：日记 / 共途 / 私人手记与书册举报、通用跨目标限制、申诉与附件；不得在界面或文档中宣称已具备。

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
- 未审核公开故事只对作者与管理员可见；被下架后所有公共入口均消失。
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
| POST | `/api/v1/safety/reports` | 登录用户 | body `{ targetType:'STORY'\|'POSTCARD', targetId, reason, details? }`；201 `{ id, status, createdAt }` |
| GET | `/api/v1/moderation/reports?status=OPEN\|ALL&limit=&offset=` | `ADMIN` | 举报队列；默认 `OPEN`，按创建时间升序 |
| POST | `/api/v1/moderation/reports/:id/decision` | `ADMIN` | body `{ action:'DISMISS'\|'REMOVE_STORY'\|'RESTRICT_POSTCARD' }`；200 `{ id, status, resolvedAt }` |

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

## SAFETY-09 角色模型演进记录（历史快照，现行见 [15-roles-and-permissions.md](15-roles-and-permissions.md)）

> 历史：2026-11-01 TASK-020 曾引入 `MODERATOR`；2026-11-05 移除 `CURATOR`；2026-12-02 曾收敛为单表 `USER | ADMIN`；**2026-12-04 随 `ROLES-P0-02` 全面升级为前后台四重物理隔离**（`users` / `admins` 分表，`SUPER_ADMIN | CONTENT_MODERATOR`，双 Secret、双 Cookie、互斥守卫 `UserAuthGuard` / `AdminAuthGuard + AdminRolesGuard`），以下历史规则已被 [15-roles-and-permissions.md](15-roles-and-permissions.md) 与 `docs/adr/0015` 取代。
## SAFETY-11 私人明信片举报、证据与受限处置（TASK-025 实现）

> 2026-11-05 实现并验收。只处理收件人对已送达明信片的举报；不覆盖双城日记、共途与个人记忆。

### 11.1 目标与边界

- 只有**收件人**可以对「已送达且已到点」的明信片发起举报；发件人、第三人、在途、已受限一律 404。
- 举报不自动隐藏内容；只有工作人员裁决 `RESTRICT_POSTCARD` 才把信件置为受限。
- 证据是**举报时冻结**的最小快照：正文前 300 个 Unicode 字符 + 白名单元数据（寄出时间、送达时间、是否共途、举报前是否已封锁发件人）。
- 证据 **30 天**后不可读（410），行与审计保留；不提供列表、搜索、批量读取或导出。
- 每次读取证据都写 `evidence_access_log`，并累加 `view_count`、记录 `first_viewed_at`。
- 不向被举报人披露举报人、原因或证据内容；举报人经 `REPORT_RESOLVED` 通知获知裁决完成（PASS3-04A 起），并可在设置页追踪状态（ROLES-P0-10，见 SAFETY-13）。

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
| GET | `/api/v1/moderation/reports/{id}/evidence` | `ADMIN` | 200 证据片段与元数据；404 非私人举报；410 已过期 |
| POST | `/api/v1/moderation/reports/{id}/decision` | `ADMIN` | `DISMISS` 或 `RESTRICT_POSTCARD`；200 `{ id, status, resolution, resolvedAt }` |

错误：401 `AUTH_REQUIRED`；403 `FORBIDDEN`（工作人员是当事人）；404 `RESOURCE_NOT_ACCESSIBLE`；409 `REPORT_ALREADY_OPEN` / `REPORT_STATE_CONFLICT` / `POSTCARD_STATE_CONFLICT`；410 `EVIDENCE_EXPIRED`；422 `VALIDATION_ERROR`（`details:blank`、`details:length`、`action:invalid`）；429 `RATE_LIMITED`（每账号 24 小时 5 次）。

响应字段白名单：

- 举报队列的私人目标只返回 `{ type:'POSTCARD', story:null, postcard:{ id, status, evidenceAvailable, evidenceExpiresAt, evidenceViewed } }`；
- 证据只返回 `reportId/targetId/targetStatus/excerpt/metadata/createdAt/expiresAt/firstViewedAt/viewCount`；
- 不返回完整正文、发件人 ID、邮箱、城市、会话或举报人以外的身份。

### 11.4 裁决与通知

- `DISMISS`：举报关闭，明信片状态不变。
- `RESTRICT_POSTCARD`：只允许 `DELIVERED → RESTRICTED` 的条件更新；成功后 `body` 对收发双方都为 `null`，列表保留该信。
- 工作人员是收件人或发件人时 403，需另一名工作人员。
- 处置成功后给**发件人**写一条随机延迟释放的脱敏 `POSTCARD_RESTRICTED` 通知（事件键 `postcard_restricted:<postcardId>`；`targetType=SYSTEM` + 随机 UUID，不含信件 ID、送达时间或收件人），失败只记日志不影响裁决。
- 裁决落库后向**举报人**写 `REPORT_RESOLVED` 通知（best-effort，失败不回滚裁决）；不在任何通知里携带原因、举报人或证据。

### 11.5 验收

- 收件人举报 201；发件人/第三人/在途/已受限 404；重复 409；非法输入 422；匿名 401。
- 队列不泄露正文、发件人、email；证据恰为前 300 字符且写审计。
- 证据过期 410 且不含片段；普通用户访问证据 403。
- 处置后双方 `body` 均为 `null`；发件人一条脱敏延迟通知、举报人一条 `REPORT_RESOLVED`；重复裁决 409。
- 工作人员是当事人 403；动作与目标类型不匹配 422。
- 既有公开故事举报、封锁、邮局、共途、信友、记忆与角色测试保持通过。

## SAFETY-12 公开信规则预审与举报下架（已废弃，不再实施）

> **废弃（roles-p0，2026-12-04）**：「公开信与主动探索」路线（原 OL-02 / OL-03，见 [18-encounters.md](18-encounters.md) ENC-14.3 与 [ADR-0014](../docs/adr/0014-open-letters-and-ranked-discovery.md)，均已标记废弃）由 `docs/roles_dev_spec.md` `U-07`（统一 `pgvector` 日级快照每日相遇语义推荐）与 `G-02`（受限交互登录引导与内容失效统一降级）取代，决策见 [ADR-0016](../docs/adr/0016-unified-pgvector-and-privacy-boundary.md)。不新增 `ReportTargetType.OPEN_LETTER`、`ReportResolution.REMOVE_OPEN_LETTER`、`open_letter_audit_logs` 与 `OpenLetterSafetyModule`。以下保留为历史规划快照，不代表待实施能力。

- **发布规则预审（对齐 SAFETY-02 可审计规则）**：提交公开信时在服务端执行确定性规则校验（30–500 Unicode 字符、拦截外链 / URL / 邮箱 / 手机号 / 常见外部社交账号模式、低质重复拦截），校验结果（通过或拒绝及命中规则码，不冗余存正文）写入 `open_letter_audit_logs`；通过即 `ACTIVE` 进入定向匹配池。
- **举报与下架**：
  - `ReportTargetType` 新增 `OPEN_LETTER`；`ReportResolution` 新增 `REMOVE_OPEN_LETTER`；`reports` 约束同步放宽至含 `REMOVE_OPEN_LETTER`。
  - 仅当前有权在定向池读到该公开信的登录用户可举报（作者本人、被封锁对象或已下架/过期目标按既有防枚举规则返回 404），举报时复用 `report_evidence` 冻结前 300 字符与元数据（30 天读取审计），与明信片/故事共享 24 小时举报频控。
  - `ADMIN` 裁决 `REMOVE_OPEN_LETTER` 将公开信原子置为 `REMOVED` 并写审计，从匹配池即时消失（不取消已在途的历史回信）；管理员不得处置自己发布的公开信（403）。
- **模块边界**：通过无反向依赖的叶子模块 `OpenLetterSafetyModule`（`apps/api/src/modules/open-letter/safety/`）供 `SafetyModule` 调用，避免 `SafetyModule ⇄ OpenLetterModule` 循环依赖。

## SAFETY-13 举报状态追踪与封锁全链路编排（ROLES-P0-10 实现）

> 2026-12-07 实现。对应 `docs/roles_dev_spec.md` `U-20` 与 `A-03` P0 核心部分；P1 同目标聚合分诊（`grouped=true` / `batch-decision`）随后随 `ROLES-P1-07` 落地（见 SAFETY-14）。零数据库迁移。

### 13.1 我的举报状态追踪（U-20）

- `GET /api/v1/safety/reports/mine`（`UserAuthGuard`）：严格 `reporterId === user.id` 过滤，`createdAt desc, id desc` 排序，**默认最多返回最近 50 条**；响应仅 `{ items: [{ id, targetType, reason, status, resolutionAction, createdAt, resolvedAt }] }`；仓储层 `select` 只投影这 7 个白名单列，不读取 `details/targetId/resolvedById/openKey`。
- 不返回 `details`、证据、目标内容、`targetId`、`reporterId`、`resolvedById` 或他人举报；`admin_token` 与匿名 401。
- 前端 `SettingsView.vue` 挂载 `SettingsMyReportsCard.vue` 只读状态列表；加载失败局部隔离，不影响其余设置卡片。
- 代码锚点：`ReportRepository.listByReporter`、`ReportService.listMine`、`MyReportDto / MyReportListDto`、`SafetyController`。

### 13.2 封锁全链路编排（U-20 + 09 + PASS3-03B）

- `SafetyService.block` 同事务调用 `PassageInvitationInvalidator.cancelPendingForBlockInTx` 与 `NotebookSealInvalidator.clearUnsealedConfirmationsForBlockInTx`；重复封锁幂等且同样执行联动。
- `VolumeSealRepository.deleteUnsealedConfirmationsBetweenUsers`：按 id 升序 `FOR UPDATE` 锁定双方所在 `shared_spaces`（遵循 `shared_spaces → annual_volumes` 锁序），仅删除所属年册 `sealedAt IS NULL` 的确认票；已 `SEALED` 年册的 `sealedAt / sealedManifestHash` 永不触碰。
- 抗探测：清理不向任何一方发送 `VOLUME_SEAL_INVALIDATED` 或其他提示；被封锁方只看到中性 `CLOSED_UNSEALED` 降级。
- 模块边界：`apps/api/src/modules/notebook/invalidation/notebook-seal-invalidator.{module,service}.ts` 只依赖 `VolumeSealRepository` 与全局 `PrismaModule`；`SafetyModule` 导入该叶子模块，保持 `NotebookModule → SafetyModule` 单向无环（`tests/architecture/check-boundaries.mjs` 已注册公共 API）。

### 13.3 A-03 P0 裁决一致性（核验锚点）

- `ReportsModerationController` 使用 `@UseGuards(AdminAuthGuard, AdminRolesGuard)` + `@AdminRoles('SUPER_ADMIN','CONTENT_MODERATOR')`。
- `ReportService.decide` 裁决后写 `REPORT_RESOLVED`；`RESTRICT_POSTCARD` 写随机延迟脱敏 `POSTCARD_RESTRICTED`（见 SAFETY-11.4）。
- 全视图一致性：邮局档案/详情占位（U-06）、双城日记 `HIDDEN_BY_RESTRICTION` 且对端不重配（U-14）、书房合册前排除/合册后保留 `sealedManifestHash` 与阅读占位（U-16）、证据 30 天 410 与只追加审计（SAFETY-11）。
- 验收测试：`apps/api/test/integration/safety-report-tracking-and-block-orchestration.spec.ts`（U-20 追踪与封锁编排，含反向封锁对称清理与重复封锁/解封不复活）、`apps/api/test/integration/moderation-restriction-consistency.spec.ts`（A-03 全视图一致性与证据审计；公共夹具 `safety-report-fixtures.ts`）、`tests/e2e/reports.spec.ts`（设置页状态更新）、`tests/e2e/safety.spec.ts`（中性停泊降级）。

## SAFETY-14 同目标未决举报聚合分诊与批量裁决（ROLES-P1-07）

> 对应 `docs/roles_dev_spec.md` `A-03` P1 聚合分诊增强与 `U-19`。零数据库迁移。

### 14.1 聚合队列（`GET /api/v1/moderation/reports?grouped=true`）

- 仅 `AdminAuthGuard + AdminRolesGuard`（`SUPER_ADMIN | CONTENT_MODERATOR`）可访问；默认 `grouped=false` 保持既有逐条队列兼容，`grouped=true` 按 `(targetType, targetId)` 分页返回 `groups[]`（`items: []`）。
- 每组只返回白名单字段：`targetType`、`targetId`、`openCount`、`totalCount`、`reasonCounts`（按数量降序、原因枚举顺序破平）、`earliestCreatedAt`、`latestCreatedAt`、`target`（故事公开摘要或明信片最小状态，含 `null` 不可见兜底）与 `reports[]`（每组最多 50 条关联举报摘要；明信片组成员仅携带该举报的 `evidenceAvailable / evidenceExpiresAt / evidenceViewed`）。
- 绝不在聚合队列返回 `authorId`、`senderId`、邮箱、坐标、明信片摘要正文或完整正文。

### 14.2 单事务批量裁决（`POST /api/v1/moderation/reports/batch-decision`）

- 入参 `{ targetType, targetId, action }`（`DISMISS | REMOVE_STORY | RESTRICT_POSTCARD`，并校验动作与目标类型匹配，否则 `422`）。
- 事务锁序固定为先按 `id` 升序 `FOR UPDATE` 锁定同目标全部 `OPEN` 举报，再锁定目标故事或更新明信片；无任何 `OPEN` 举报时若存在历史举报返回 `409 REPORT_STATE_CONFLICT`，否则返回 `404 RESOURCE_NOT_ACCESSIBLE`。
- `REMOVE_STORY` 从未决举报中按最高频（同票取最早时间、再按举报 ID 字典序）选择主 `reasonCode`，在**同一事务内**调用 `StoryService.removeStoryForModerationInTx` 完成下架、`story_embedding` 置 `NULL`、单条 `StoryReviewAction` 审计与取消源自该故事的 `PENDING` 共途邀请并解锁托管草稿；若故事已撤回或已不可见，整笔事务回滚（`409 STORY_STATE_CONFLICT`），不修改任何举报状态。
- `RESTRICT_POSTCARD` 在同一事务内执行 `DELIVERED → RESTRICTED`；若非 `DELIVERED` 返回 `409 POSTCARD_STATE_CONFLICT`。管理员不得处置本人参与的举报或故事（`403`）。
- 事务提交后按 best-effort 向每位被本次裁决完结的举报人批量写入 `REPORT_RESOLVED` 通知（按 `reportId` 幂等）；若触发下架或受限，同步发送作者/邀请取消或发件人随机延迟脱敏 `POSTCARD_RESTRICTED` 通知。

### 14.3 私人明信片证据隔离

- 聚合视图与批量裁决均不提供私人明信片正文片段的列表或批量读取；`GET /api/v1/moderation/reports/:id/evidence` 继续维持按单条举报 ID 查阅、每次写 `evidence_access_log` 只追加审计与 30 天过期 `410` 防线。

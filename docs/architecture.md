# Somewhere · 工程架构（当前架构）

状态：**代码已落地**（2026-11-18）。本文只写架构约束与代码定位，不是任务流水账；历史落地记录见 `tasks/archive/`，实测证据见 `artifacts/verification/`，当前任务见 `tasks/current.md`。技术栈以 Web 优先、单人可持续维护为原则，本文不规定地图视觉实现技术。

## 0. 当前实现与发布状态

- **已实现**：认证与单活动会话、城市目录与最小资料、定制头像、相遇推荐、邮局与通信档案、按距离延迟投递 Worker、城市故事与审核、世界记忆地图业务入口、共途（邀请 / 续程 / 停泊 / 归档 / 自动完成）与只读旅程视图、信友、双人书房（邀请 / ACL / 结束）、年度书册与季度章节、原创书页（草稿隔离 / 发布 / 稳定入序 / ECHO / revision 409）、书册阅读器、邮局明信片珍藏引用、年度冻结与双人合册、作者撤回、隐藏附页时间锁、私人手记与双城日记、媒体图片 / 音频卡（本地可审计替身）、站内十二类通知（含受限通知随机延迟脱敏派发）、封锁与公开故事 / 私人明信片举报、`ADMIN` 后台。
- **未实现**：日记 / 共途 / 记忆举报与申诉、用户级 `RESTRICT` 与通用安全处置、善意接力、通知偏好与邮件、地图渲染技术、书页修订历史表、生产病毒扫描 / 对象存储 / 生产凭据。`CURATOR` 已于 2026-11-05 移除，`MODERATOR` 已于 2026-12-02 移除。
- **发布状态**：世界来信 **NOT READY**（`content/literature/` 只有虚构示例与空 `review/`，没有 `approvals.json`、`approved/`、`rights/` 或人类批准记录）。工程验收 DONE 不等于产品可发布；产品判定 **NO-GO**，阻塞项见 `tasks/release-gate/`。
- **最近门禁**：`RELEASE-01`（2026-11-18）`VERIFY_TASK=RELEASE-01 E2E_TASK=RELEASE-01 pnpm verify` **11/11 PASS、每步 exit 0**（`artifacts/verification/RELEASE-01/verify/2026-11-18T00-13-58-154Z/`）。历史实测见 `tasks/archive/MEM2-*.md` 与 `RELEASE-01.md`。
- **当前边界**：单实例 Worker（无 Redis / 队列 / 分布式锁）；公开 API 未接 CDN；文学故事窗只消费公开 Story API，不复制可见性规则；媒体上传默认关闭（`MEDIA_UPLOAD_ENABLED`）。

## 1. 架构目标与优先级

1. 支撑可验证完整链路：注册 / 登录 → 发现已审核故事 → 写明信片 → 按距离到达 → 共途 → 私有记忆。
2. 统一身份、审核、投递、关系与权限边界，避免各功能重复造轮子。
3. 同一仓库可在本机、CI、演示环境重复启动；不提前微服务化。
4. 业务逻辑与动画表现冲突时，业务权限和送达规则优先。

## 2. 技术选型（已固定）

| 层 | 实现 |
|---|---|
| Web | Vue 3 + TypeScript strict + Vite + Vue Router + Pinia；组合式 API，组件不计算业务权限 |
| 状态 | Pinia 只保存会话 / UI 状态；服务端数据由 API 获取 |
| API | NestJS 11 + REST `/api/v1` + `@nestjs/swagger`；DTO + `class-validator` 统一校验 |
| 数据 | PostgreSQL 17 + Prisma 6，显式 SQL 迁移；业务写入经 Repository / Service 边界 |
| 异步 | 同仓库独立 Worker 进程（`apps/api/src/worker/main.ts`），数据库持久化到期投递 |
| 测试 | Vitest（单元 / 集成）、Playwright（黑盒 E2E）、Node smoke |
| 客户端契约 | `apps/api/openapi.json` → `packages/api-client/src/generated.ts`，`pnpm test:contract` 逐字节比对 |
| 日志 | JSON 结构化日志（含 requestId），禁止记录信件正文、密码、完整 Cookie |

运行时：Node ≥ 22.12、pnpm 12.15.0（`packageManager` 锁定）、lockfile 已提交。不引入消息队列、微服务、推荐模型或付费地图服务。媒体处理依赖系统 `ffmpeg` / `ffprobe`。

## 3. 单仓目录（实际）

```text
apps/api/          Nest 应用：src/modules/ 领域模块、src/common/ 守卫与异常、
                   src/worker/ 投递进程、src/tools/ 与 scripts/ CLI、prisma/ schema+迁移+seed
apps/web/          Vue：src/app/ 路由与导航、src/features/<域>/{views,components}/ 页面、
                   src/shared/{ui,styles,stores,api}/ 共享层、tests/ 组件单测
packages/api-client/ 从 OpenAPI 生成的类型 + fetch 客户端
tests/             e2e/（Playwright）、contract/、architecture/、smoke/
scripts/           verify.mjs、check-web-bundle.mjs、check-web-css.mjs、check-test-focus.mjs、
                   generate-api-client.mjs、report-web-bundle.mjs、mem212-migration-drill.mjs
infra/postgres/    本地数据库初始化
content/literature/ 世界来信本地材料（incoming / review；approved、rights、approvals.json 尚不存在）
docs/ specs/ tasks/ 架构与规范、功能规范、当前任务与归档；docs/adr/ 决策记录
artifacts/verification/ 忽略 Git 的检查证据
```

依赖方向：`HTTP Controller → Application Service → Domain Policy → Repository / DB`；前端 `app → features → shared`。`tests/architecture/check-boundaries.mjs` 强制：Prisma 只出现在 `src/prisma` 或 `*.repository.ts`、无跨模块深层导入、Web 不导入服务端、前端功能互不引用、Web 不使用 `localStorage` / `sessionStorage`。跨模块只能依赖对方导出的 `Reader / Policy / Service`，**禁止**直接导入他人 Prisma 表访问实现或 Repository。领域策略只接受输入数据，不依赖 NestJS、Vue 或数据库。

## 4. 后端模块与依赖边界

`apps/api/src/app.module.ts` 是模块清单；`modules/<name>/` 各自持有 controller / service / domain / repository / dto。

| 模块 | 唯一职责 | 对外导出 |
|---|---|---|
| `auth` | C 端注册、登录、会话、身份；密码哈希与限流经公开 API 供 `admin` 复用 | `UserAuthGuard`、`OptionalUserAuthGuard`、`SessionService`、`AccountService`、`PasswordService`、`AuthRateLimitGuard` |
| `admin` | 管理台独立认证域（`admin_token` / `ADMIN_JWT_SECRET`）、管理员账号池（仅 `SUPER_ADMIN` 维护，变更同事务写 `admin_account_audit_logs`）、前台用户脱敏检索 | `AdminAuthGuard`、`AdminRolesGuard`、`AdminAuthService`、`AdminAuditReader`；只经 `AuthModule` 公开 API 复用，不直读他人表 |
| `admin-audit` | A-05 六类只追加只读审计检索中心（`/api/v1/admin/audit/*`）；单向导入四个属主模块 Reader，不持有表；词表审计为 P1 预留只读空降级 | 无导出 |
| `profile` | 城市目录、昵称 / 城市 / 接信状态、头像组合、相遇偏好字段 | `CityService`、`ProfileReader` |
| `encounter` | 每日相遇推荐、展示记录、相遇邀请入口；两阶段匹配排序引擎已随 `OL-01` 落地；原 `OL-03` 受控主动探索路线已废弃，排序按 `docs/roles_dev_spec.md` `U-07` 改造为统一 `pgvector` 日级快照（见 `docs/adr/0016`） | 无导出；只读 `ProfileReader` / `BlockPolicy` / `PassageReader` / `PostcardReader`（回复健康度匿名指标），调用 `PassageInvitationService` |
| `open-letter` | **已废弃，不再落地**：公开信池路线（原 `OL-02` / `OL-03`）由 `docs/roles_dev_spec.md` `U-07`（`pgvector` 日级快照）与 `G-02` 取代（`docs/adr/0014` 已废弃，见 `docs/adr/0016`）；模块未建立，不建 `OpenLetterSafetyModule` | — |
| `delivery` | 距离与延迟纯策略 + G-03 公开只读慢邮试算（`GET /api/v1/delivery/preview`，经 `CityService` 只读城市质心，不写库） | `DeliveryPolicy` |
| `postcard` | 草稿、发送、在途 / 收信、通信档案、回信引用、投递后共途完成对账；规划于 `PASS3-02` 拆分叶子模块 `postcard/escrow/PostcardEscrowModule` 承担托管首信锁定、释放与接受投递 | `PostcardService`、`PostcardDeliveryService`、`PostcardReader`；`PostcardSafetyModule` 单独导出 `PostcardSafetyReader`；`PostcardEscrowModule`（待 `PASS3-02` 落地）导出 `PostcardEscrowService` |
| `story` | 城市故事、审核状态与审计、故事级邀请开关 | `ApprovedStoryReader`、`StoryReviewReader`、`StoryAuditReader`、`StoryService` |
| `discovery` | 世界记忆地图城市聚合（只读组合） | 组合 `ApprovedStoryReader` + `CityService`；不持有表 |
| `literature` | 世界来信领域契约、不可变版本、公开资格、UTC 期刊轮换、声明式公有领域种子库导入（`scripts/seed-world-letters.mts`）与后台极简上下架审计（A-04） | `LiteraturePublicRepository`、`LiteratureModerationRepository`、`LiteratureRotationService`、`LiteratureModerationService`、`LiteratureAuditReader` 等 |
| `passage` | 共途状态、参与者、停泊 / 恢复、邀请（STORY / CONTINUE / ENCOUNTER）、续程、自动完成 | `PassagePolicy`、`PassageReader`、`PassageCompletionService`、`PassageInvitationService` |
| `journey` | 只读旅程：双邮戳、时间轴、续程序列、完成票根、批量卡片摘要 | `JourneyService`；不持有表、不缓存 |
| `penpal` | 双向信友授权、信友发起新共途入口 | `PenpalPolicy`、`PenpalReader` |
| `memory` | 私人手记 CRUD（含结构化正文）、双城日记生成 / 读取 | `MemoryService`（Worker 生成）、`MemoryReader`（日记可读性） |
| `notebook` | 双人书房与对象级 ACL；年册 / 章节 / 书架；原创书页草稿、发布、稳定序与 ECHO；明信片珍藏引用（只存 `postcardId`，读取时重新问邮局并要求「本册双方之间 + 当前可读」，否则安全占位）；`LOCKED` / `SEALED` 写关闭与双人同版本合册；`ENDED` 结束书房与 `withdrawnAt` 作者撤回；隐藏附页（受控 `surpriseRef` + 独立载荷、服务端时间锁、到期冻结、逻辑撤销、秘密版本参与 manifest）。锁序统一 `shared_spaces → annual_volumes` | `SharedSpaceReader`、`NotebookSurpriseReader`、`NOTEBOOK_CLOCK`；书房 ACL / 年册写守卫是模块内服务，不跨模块导出 |
| `notification` | 站内通知、未读数、标记已处理 | `NotificationService`；`notification/writer/NotificationWriterModule` 为跨模块幂等写入口，只依赖 Prisma 与全局配置 |
| `safety` | 封锁、公开故事与私人明信片举报、证据审计 | `BlockPolicy`、`ReportEvidenceAuditReader`（脱敏留痕只读）；举报仓储内部使用 |
| `media` | 私有媒体资产：二进制流上传（`MEDIA_UPLOAD_ENABLED` 缺省关闭，403 `MEDIA_UPLOAD_DISABLED`；超限 413；在途超限 429）、本地替身探测 / 缩放 / 转码、`READY` 门控、字节读取授权、短时票据、并发配额、Worker 清理；**媒体上下文只由服务端书页流程写入** | `MediaCleanupService`；`MediaReaderModule` 为独立叶子模块导出 `MediaReaderService`，供 notebook / memory 单向导入 |
| `health` | API + 数据库连通性 | — |

关键单向约束：`PostcardModule` 为发送许可依赖 `PassageModule` 与 `PenpalModule`，Journey / Penpal 不得反向注入形成循环；`PassageModule` 不依赖 `PenpalModule` 或 `PostcardModule`（共途 3.0 托管首信经无反向依赖的叶子模块 `PostcardEscrowModule`，`ONGOING` 完成与信友资格经 `passages.bilateral_delivered_at` 投影，见 `docs/adr/0013`），故共途 DTO 不携带信友状态；`MediaModule` 依赖 `NotebookModule` 校验媒体上下文，反向只能经 `MediaReaderModule`。公开故事可见性谓词单点定义在 `story/domain/story-visibility.ts`，地图与世界来信都不复制它；文学可见性谓词独立在 `literature/domain/literature-visibility.ts`。新增模块必须登记进 `tests/architecture/check-boundaries.mjs` 白名单（见 `docs/adr/0003`、`docs/adr/0013`）。

## 5. 数据模型

权威定义：`apps/api/prisma/schema.prisma`（51 个 model）；**59 条显式业务迁移**在 `apps/api/prisma/migrations/`。按域分组：

| 域 | 表 |
|---|---|
| 身份 | `users`、`sessions`、`role_changes`、`cities`、`profiles` |
| 相遇 | `encounter_preferences`、`encounter_views` |
| 邮局 | `postcard_drafts`、`postcards` |
| 故事 / 发现 | `stories`、`story_review_actions` |
| 共途 | `passages`、`passage_participants`、`passage_events`、`passage_invitations` |
| 关系 / 记忆 | `penpal_consents`、`diary_pages`、`personal_memories`、`user_blocks`、`shared_spaces`、`shared_space_memberships`、`shared_space_invitations`、`annual_volumes`、`volume_chapters`、`notebook_entries`、`notebook_surprises`、`postcard_references`、`volume_seal_confirmations` |
| 媒体 | `media_assets`、`media_usage`、`media_reservations`、`media_contexts` |
| 安全 | `reports`、`report_evidence`、`evidence_access_log` |
| 通知 | `notifications` |
| 世界来信 | `literary_works`、`literary_versions`、`literary_approvals`、`literary_public_grants`、`literary_daily_issues`、`literary_daily_issue_revisions`、`literature_sync_records`、`literature_audit_records` |

关键约束：

- 昵称以 `users.nickname` 为唯一来源；`role` 为 `USER | ADMIN`（当前代码事实；roles-p0 目标基线为 `users` / `admins` 物理分表并移除 `users.role`，见 §13 与 `docs/adr/0015`，代码迁移自 `roles-p0/02` 起分步落地）；`profiles.avatar` 是白名单部件组合 JSON，`gender` / `age_band` 只进不出。
- `postcard_drafts` 与 `postcards` 都带可空 `passage_id` / `reply_to_postcard_id`（回信目标唯一）；`stories.invite_opt_in` 是故事级邀请开关；`passage_participants` 两人分别控制许可；`notifications` 以 `(user_id, kind, event_key)` 幂等。时间字段统一 UTC、由服务端产生。
- 索引：`postcards(receiver_id,status,deliver_at)`、`postcards(status,deliver_at)`、`stories(review_status,city_id,published_at)`；通信档案另有 `[receiver_id,status,delivered_at DESC,id DESC]` 与 `[sender_id,status,sent_at DESC,id DESC]` 支撑 keyset 分页。
- `personal_memories.content_json` 是可空结构化正文（第 31 条迁移）；`body` 由服务端派生，旧行不改写。
- 书房 / 年册 / 书页：第 32 / 33 / 34 条迁移只建表。年册阶段不落库，由注入时钟 + 可配置整理期派生；`@@unique([space_id, year])` 保证每书房每年一本；书页 `placedAt` / `placementKey` 由发布事务写入，草稿仅作者可见。
- 媒体：第 35 / 36 条迁移只建表；私有存储坐标只出现在 repository / service，绝不进入 DTO、内容 JSON、日志或推送。
- 珍藏引用：第 37 条迁移，`UNIQUE(volume_id, postcard_id)`；`postcard_id` 故意不建外键（跨模块边界，源信不可用时保留占位）。
- 合册：第 38 条迁移给 `annual_volumes` 加可空 `sealed_at` / `sealed_manifest_hash` 并新增 `volume_seal_confirmations`；`stage` 仍是 `OPEN / GRACE / LOCKED`，`SEALED` 由双确认记录派生，写关闭由 `NotebookVolumeAccess` 单点执行。
- 撤回：第 39 条迁移给 `notebook_entries` 加可空 `withdrawn_at`，属访问覆盖层；行与 `state` 保留，合册前从 manifest 排除、合册后不回写哈希。`ENDED` 由 `shared_spaces.state` + `ended_at` 表达。
- 隐藏附页：第 40 条迁移新建 `notebook_surprises`；`unlock_at` 为服务端 UTC，`timezone` 为创建时 IANA 快照，`payload_version` 参与 manifest，`revoked_at` 为逻辑撤销。**两条手写 partial unique index**（`shared_space_invitations_one_pending_per_space`、`notebook_surprises_one_active_per_entry`）Prisma schema 不表达，`prisma migrate dev` 时须人工核对。
- V17 设计稿中的 `shared_notebooks`、`moderation_actions`、`relay_notes`、修订历史表仍未落库，不要当作现有实体。

## 6. 明信片投递与事务

输入只有寄件人 / 收件人城市 ID 与服务器当前时间；客户端不能自报距离或指定 `deliverAt`。

1. 由城市目录取中心点，Haversine 计算 `D_km ≥ 0`（`modules/delivery/domain/distance.ts`）。
2. `delay_minutes = min(7200, 720 + ceil(D_km * 60 / 150))`：同城至少 12 小时、最远 120 小时、越远越慢。这是产品模拟速度，不是物流承诺。
3. 发送事务内复查身份、封锁、接信许可、每日上限与共途 `canSend`。
4. 同一事务写 `postcards(status=IN_TRANSIT, sent_at, deliver_at)`；此后正文与送达时刻不可由用户修改。
5. Worker 扫描 `status=IN_TRANSIT AND deliver_at<=NOW()`，用 `FOR UPDATE SKIP LOCKED` 行锁批处理，原子更新为 `DELIVERED` 并写 `delivered_at`；同时派生通知、双城日记与 `ONE_OFF` 共途完成对账。
6. 幂等由草稿 `sent_postcard_id`、`(sender_id, idempotency_key)` 唯一约束与通知事件键保证；Worker 停机 / 重启 / 重复扫描不丢信、不提前送达。
7. 正文访问由 `postcard/domain/visibility.ts` 判定：`IN_TRANSIT` 收件人详情 404（不是把正文置空）、`DELIVERED` 且到达时间后才可读、`RESTRICTED` 双方可打开详情但 `body=null`、寄件人始终可读自己写下的正文。
8. 停泊只阻止新的关系行为；已在途默认继续送达，安全拦截优先。

数据库是持久化事实源；读取端不缓存，撤回与安全处置即时生效。

## 7. API 通用契约

基准地址 `/api/v1`，JSON，时间字段为 ISO 8601 UTC。写请求需要会话 Cookie 与 Origin 防护、服务端校验；GET 不修改状态。**唯一契约源是 NestJS DTO + `apps/api/openapi.json`（127 条路径）与 `packages/api-client/src/generated.ts`**；端点清单不在文档里另抄一份。

错误统一为：

```json
{ "code": "RESOURCE_NOT_ACCESSIBLE", "message": "当前内容不可访问", "requestId": "req_example" }
```

最低错误约定：401 未登录、403 已登录但无权限 / Origin 不允许、404 对他人私有资源不暴露存在性、409 冲突 / 重复、413 超限、422 输入语义无效、429 限流、503 服务不可用。错误内容不暴露邮箱是否存在、审核备注或私信正文。

合同变更顺序：改 DTO 与 OpenAPI → `pnpm openapi:export` + `pnpm api-client:generate` → 更新契约检查 → 再改 Web；禁止「前端猜返回什么」。`GET /api/docs-json` 只在非生产暴露。

## 8. 身份、权限与隐私

- 邮箱 + 密码登录，Argon2id；C 端会话为 `USER_JWT_SECRET` 签名的 HS256 JWT，经 `HttpOnly / SameSite=Lax` Cookie `user_token` 下发（生产强制 `Secure`），`sessions` 表只存 `jti` 与过期时间并每请求校验吊销。登录创建新会话并撤销该账号其他活动会话；写请求由全局 `OriginGuard` 校验。管理台为独立 `ADMIN_JWT_SECRET` / `admin_token` 无状态 JWT，每请求回查 `admins.isActive` 与实时角色。
- 注册 / 登录响应不返回 email；只有 `/auth/me` 返回本人 email。限流为进程内固定窗口（注册按 IP、登录按 IP 与 IP+邮箱），水平扩展或置于反向代理后需替换共享存储并配置可信代理。
- **角色基线（roles-p0 口径，核心底座已随 `roles-p0/02` 于 2026-12-04 落地）**：C 端 `users` 与后台 `admins` 物理分表，管理员细分 `SUPER_ADMIN | CONTENT_MODERATOR`；独立 JWT Secret（`USER_JWT_SECRET` / `ADMIN_JWT_SECRET`）、独立 HttpOnly Cookie（`user_token` / `admin_token`）、互斥守卫（`UserAuthGuard` / `AdminAuthGuard` + `AdminRolesGuard`）。管理员禁止参与前台社交（无个人名片、无寄收信 / 共途 / 纪念册能力，仅可按访客态只读公共广场）；前台用户治理走脱敏检索与能力限制单，后台账号池仅 `SUPER_ADMIN` 可维护，禁止停用 / 降级自身与最后一名活跃 `SUPER_ADMIN`；角色 / 权限变更必须写只追加审计。旧单表遗留（`User.role`、`SessionGuard` / `RolesGuard`、`PATCH /admin/users/:id/role`、`role_changes`、`role:grant`）已清理，管理员初始化改为 `admin:init` 脚本；能力限制单（ROLES-P0-03）与六类审计检索中心（ROLES-P0-12）均已落地（词表审计为 P1 预留只读空降级）。详见 `specs/15-roles-and-permissions.md`、`docs/roles_dev_spec.md` 与 `docs/adr/0015`。
- **任何后台角色都不获得私人内容直通权限**：不能查看他人邮箱，不能无条件读取私人明信片、共同日记、书册、私人手记或隐藏附页；举报证据读取是独立、最小、受审计（300 字 / 30 天 / 只追加日志）的流程。详见 `specs/15-roles-and-permissions.md`。
- 地理信息停留在城市级；不收集精确定位。公开内容被撤回 / 下架时，故事站与地图两个入口同时消失。
- 资源访问策略检查：身份、所属者、成员资格、授权、封锁、安全状态、送达 / 审核状态。数据权限不依赖前端 `v-if` 或按钮禁用。
- 开发日志与自动化截图禁止含真实用户数据；测试只用虚构数据。

## 9. 前端信息架构

路由表权威在 `apps/web/src/app/router.ts`，四个主导航在 `app/navigation.ts`。

| 导航 | 路由 |
|---|---|
| 邮局 | `/post-office`、`/post-office/archive`、`/post-office/compose/:id?`、`/postcards/:id` |
| 发现 | `/discover`、`/discover/stories/:id`、`/discover/write/:id?`、`/discover/mine`、`/discover/map`、`/discover/map/:cityId`、`/discover/literature[/archive /:workId]`、`/discover/encounters` |
| 共途 | `/passages`、`/passages/:id[/continue]`、`/passages/invite/:storyId`、`/penpals`、`/penpals/:counterpartId/passage` |
| 纪念册 | `/memories`、`/memories/diaries`、`/memories/diaries/:id`、`/memories/notes`、`/memories/notebooks/:id` |
| 非主导航 | `/auth/*`、`/settings[/avatar]`、`/notifications`、`/forbidden`、`/admin/moderation[/reports]`、`/admin/users`、`/admin/audit`、`/:pathMatch(.*)*` |

年册章节与书页以稳定 ID 通过书房页的 `?chapter=<uuid>` / `?entry=<uuid>` 定位，不新增路由；带锚点的导航不强制回顶。书册阅读器按容器可用宽度并排双页或单页，章节内容仍由后端每次读取重新鉴权。

守卫：`requiresAuth` 引导登录；`requiresAdmin` 落到 `/forbidden`；`guestOnly` 对已登录用户安全跳转。世界来信档案静态路由先于 `:workId` 注册，避免作品 ID 误匹配。发现中的城市故事站与世界记忆地图共享同一 Story ID，不新增「地图故事」实体；本文**不规定地图渲染维度、引擎或组件**。

前端必须包含加载 / 空态 / 错误态、键盘可用、表单标签、屏幕阅读器说明、移动与桌面响应式；四档验收宽度 1440 / 1280 / 768 / 390。

**失败可恢复**：`app.config.errorHandler` 捕获渲染异常，界面切全页错误态并可重载，只显示通用文案；发版后旧 chunk 404 由 `router.onError` 整页重载一次，一次性标记放 URL 参数 `sw-chunk-retry`，**不使用浏览器存储**；未处理 Promise rejection 只记日志。

**样式分层**（`apps/web/src/shared/styles/`）：`index.css` 是唯一入口，只允许 `@import`；分片为 `tokens.css`、`layout.css`、`components/`、`features/`、`responsive.css`，单片 ≤300 行；全局层只放被两个以上组件使用的选择器，单组件样式写进 SFC `<style scoped>`；禁止 `#id`，`!important` 只允许 `responsive.css` 的 reduced-motion 块。护栏由 `pnpm check:web-css`、`pnpm check:web-bundle`（CSS ≤120 KB，单一来源为 `scripts/check-web-bundle.mjs`）执行。视觉规范见 `docs/design.md` 与 `docs/design-post-office.md`。

## 10. 版本范围

- **P0 毕设核心**（已完成）：基础工程、认证、设置、邮局、距离投递、城市故事与审核、地图业务入口、共途、信友、双城日记、私人手记、安全与通知。
- **P1 增强**（已提前落地）：世界来信、相遇推荐、定制头像、共途 2.0 旅程视图、`ADMIN` 后台，以及共同手帐的书房、年度书册、原创书页、阅读器、媒体治理层、媒体卡（本地可审计替身）、单方珍藏、年度冻结 / 合册、结束书房 / 作者撤回、隐藏附页。**仍未实现**：善意接力、通知偏好、生产病毒扫描 / 对象存储接入、书页修订历史。
- **P2 未来**：多媒体手帐、音乐、时间胶囊、沉浸式地图视觉等。

P1 / P2 应有 Spec 供未来阅读，但当前任务未授权时不得实现。

## 11. 架构变更程序与 ADR 索引

触发：新增跨模块依赖、表结构大改、身份模型改变、异步基础设施调整、公开内容规则变化。顺序：写「原因、选项、取舍、受影响 Spec、迁移 / 回滚、验证」→ 更新本文件与 Spec → 取得用户认可 → 实施 → 测试及回归。不要让 AI 自动决定破坏性变更；技术决策记录放 `docs/adr/`。ADR 是当时的决策快照，其中的路径数量、测试计数属于历史事实，**当前实现以代码为准**。

| ADR | 决策 | 状态 |
|---|---|---|
| `0001` | 相遇推荐每日 3 张、确定性随机、无排名 | 已实施（规划由 `0014` 取代） |
| `0002` | 定制头像用程序化 SVG 部件，无上传 | 已实施 |
| `0003` | 共途旅程只读聚合层，不落表 | 已实施 |
| `0004` | 书房是独立于共途 / 信友的第三类授权 | 已实施 |
| `0005` | 书册内容一律私人，本次不引入举报类型 | 已实施 |
| `0006` | 允许私有上传，但先补四项媒体前置策略 | 已实施（前置条件满足） |
| `0007` | 媒体就绪治理：扫描 / 版权 / 清理 / 元数据、短时票据、私有 key | 已实施（本地替身） |
| `0008` | 媒体上传实施：二进制流、探测转码、`READY` 门控、配额 | 已实施（本地替身） |
| `0009` | 明信片单方珍藏：只存引用、动态授权、失权占位 | 已实施 |
| `0010` | 年度冻结与双人同版本合册（manifest 哈希 + 双确认） | 已实施 |
| `0011` | 结束书房与作者撤回（`ENDED`、`withdrawn_at` 覆盖层） | 已实施 |
| `0012` | 隐藏附页：服务端时间锁与独立载荷 | 已实施 |
| `0013` | 共途 3.0：首信托管叶子模块、双向送达投影与生命周期拆分 | 已批准待实施（PASS3-01～04） |
| `0014` | 发现页双轨破冰：公开信、受控主动探索与两阶段匹配排序（取代 `0001`） | **已废弃**（公开信与主动探索路线由 `docs/roles_dev_spec.md` `U-07` / `G-02` 取代，见 `0016`；名片冷启动与两阶段匹配已随 OL-01 落地） |
| `0015` | 单仓双壳与前后台认证域四重物理隔离（`users` / `admins` 分表、双 Secret、双 Cookie、互斥守卫） | 已批准待实施（roles-p0，代码迁移自 `roles-p0/02` 起） |
| `0016` | 统一 `pgvector` 向量引擎与公私域隔离底线（取代 `0014` 公开信路线） | 已批准待实施（roles-p0） |

**本地可审计替身不是生产级病毒扫描 / 对象存储能力**；O-04 / O-05 / O-08 / O-10 保持 OPEN。

## 12. 架构就绪标准

各领域只通过明确服务接口协作，独立依赖检查无跨层违规；生成客户端与 OpenAPI 一致；本地 / CI 可在固定种子数据下复现核心业务；数据权限不依赖前端；Worker 失败可重试、异常可定位，不能因未收到请求而把信判定送达。

## 13. 角色与权限补充

完整规范见 `specs/15-roles-and-permissions.md`；业务口径基准为 `docs/proposal_roles_final.md`，技术落地对照为 `docs/roles_dev_spec.md`（第三章 §1–§2）；架构决策见 `docs/adr/0015`（四重物理隔离）与 `docs/adr/0016`（统一 `pgvector` 与公私域隔离）。**核心底座（分表 / 双认证域 / 双壳双 Store / 账号池）已随 `roles-p0/02` 落地；能力限制单与多维度审计检索中心已分别随 ROLES-P0-03、ROLES-P0-12 落地。**要点：

- 单仓双壳：同一 Vue 3 工程内 `ClientShell`（`/*`）与 `AdminShell`（`/admin/*`，路由懒加载分包）物理隔离；状态层拆分为 `useUserAuthStore` 与 `useAdminAuthStore`；管理台经独立登录页 `/admin/login` 认证，跳过 C 端 `/onboarding`。
- 四重物理隔离：`users` / `admins` 物理分表（管理员细分 `SUPER_ADMIN | CONTENT_MODERATOR`）；独立 JWT Secret（`USER_JWT_SECRET` / `ADMIN_JWT_SECRET`）；独立 HttpOnly Cookie（`user_token` / `admin_token`）；互斥守卫 `UserAuthGuard`（及可选 `OptionalUserAuthGuard`）与 `AdminAuthGuard` + `AdminRolesGuard`。所有 `/api/v1/admin/*` 端点强制 `AdminAuthGuard`，C 端社交写接口一律拒绝 `admin_token`，从前后台账号池源头杜绝角色互转与自审自处。
- 管理员不具备前台社交与创作权限（无个人名片、无寄收信 / 共途 / 信友 / 纪念册能力，仅可按访客态只读公共广场）；不能查看其他用户邮箱，不能无条件读取私人明信片、共同日记、私人手记、共同手帐或隐藏附页。
- 后台账号池仅 `SUPER_ADMIN` 可创建、启停与调整细分角色；禁止停用 / 降级自身与最后一名活跃 `SUPER_ADMIN`。前台用户治理采用能力限制单（`POSTING_RESTRICTED / INVITE_RESTRICTED / LOGIN_SUSPENDED`），期满自动恢复、留痕提前解除。
- 角色 / 权限变更与全部后台写操作必须写只追加审计（六类审计检索见 `docs/roles_dev_spec.md` `A-05`，检索端点已随 ROLES-P0-12 落地于 `/api/v1/admin/audit/*`，词表审计为 P1 预留只读空降级）；旧 `RoleService` / `RoleRepository` / `RoleChange` / `role:grant` 脚本已随 `roles-p0/02` 清理，`AdminModule` 只经 `AuthModule` 公开 API 复用密码哈希 / 限流 / 脱敏检索，不直读他人表。
- 角色扩展不得与信友、纪念册、举报功能混在同一任务中。

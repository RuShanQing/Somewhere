# Somewhere · 慢社交 Web

Somewhere 是一个 Web 优先的慢社交产品：用按距离延迟抵达的明信片、城市故事、善意接力与「共途」，和远方的人交换生活片段。

当前仓库完成 **TASK-001～TASK-027、邮局重建与通信档案、世界来信 V1.0、定制头像、相遇推荐与共途 2.0**：可运行的基础工程、账号注册/登录/会话/退出（含单活动会话）、49 条城市目录、最小个人资料与 `/settings`、定制头像、邮局三栏与距离延迟投递、通信档案、城市故事草稿/提交/审核/公开故事站、世界记忆地图的业务入口（城市聚合与单城市故事页）、共途的列表/详情与停泊/续程/归档、共途通信许可接入邮局、共途内的回信与引用、最小封锁、双向信友授权、只归本人可见的个人记忆、由两次已送达交换自动形成的双城日记、故事来源的共途邀请/接受/拒绝/取消与故事级邀请开关、`ONE_OFF` 共途在双方各一封送达后由 Worker 自动完成、从已完成/已归档共途发起续程并创建新的 Passage ID，从有效信友发起新共途（复用最近一段已结束共途），公开城市故事举报与驳回/下架，明信片送达的站内通知、通知中心与页头未读红点，`MODERATOR` 角色与权限蕴含，`ADMIN` 用户与角色管理、`role_changes` 审计与后台页面，审核结论通知、账号安全通知，私人明信片举报（收件人举报、300 字证据快照 + 30 天时效 + 读取审计、`RESTRICT_POSTCARD` 受限处置与被举报人通知），世界来信（人工审批、UTC 每日轮换、档案与故事窗），相遇推荐与相遇偏好，以及共途 2.0 的只读旅程视图（双邮戳、关键事件时间轴、完成票根、续程序列）。共同手帐、日记/共途举报、用户级 `RESTRICT`、完整安全处置、密码修改与找回密码、通知偏好、善意接力等功能尚未实现；后台角色固定为 `USER | MODERATOR | ADMIN`，原规划的 `CURATOR` 与精选专题已于 2026-11-05 取消；地图仍不包含任何渲染技术。世界来信的真实内容库尚无人工批准作品，发布状态为 **NOT READY**。

## 当前进度

| 任务 | 状态 | 内容 |
|---|---|---|
| TASK-001 | DONE | pnpm workspace、NestJS + Vue 基础工程、认证闭环、四导航空态、质量门禁 |
| TASK-002 | DONE | AUTH 响应收敛、单活动会话、认证回归与证据 |
| TASK-003 | DONE | 城市目录（49 条）、最小资料、`/settings`、集成/契约/E2E/Smoke |
| TASK-004 | DONE | 邮局三栏、明信片草稿/发送、距离延迟、Worker、在途保密、每日上限 |
| TASK-005 | DONE | 城市故事草稿/提交/撤回、`ADMIN` 审核、公开故事站与详情、城市容量与提交配额 |
| TASK-006 | DONE | 世界记忆地图业务入口：城市聚合接口、`/discover/map` 城市入口、单城市故事页、公开谓词单点化 |
| TASK-007 | DONE | 共途三表与 6 个接口、列表/详情、停泊/续程/完成/归档、`canSend`、非生产 seed、并发与幂等 |
| TASK-008 | DONE | 草稿/明信片 `passage_id`、共途收件人、发送时强制 `canSend`、共途写信入口与上下文 |
| TASK-009 | DONE | 最小封锁：`user_blocks`、封锁列表/创建/解除、邮局与共途拦截、解除后恢复 |
| TASK-010 | DONE | 双向信友：两条单方同意、三组列表、封锁优先、邮局收件人接入 |
| TASK-011 | DONE | 个人记忆：`personal_memories`、仅本人 CRUD、非本人/`ADMIN` 统一 404 |
| TASK-012 | DONE | 共途回信与 `replyToPostcardId`、`canReply`、重复回信 409、并发唯一性、契约、E2E 与 Smoke |
| TASK-013 | DONE | `diary_pages` 幂等生成、列表无正文、只读双页、第三人 404、受限隐藏、Worker 接入 |
| TASK-014 | DONE | `passage_invitations`、故事级邀请开关、邀请/接受/拒绝/取消、并发接受唯一、契约、E2E 与 Smoke |
| TASK-015 | DONE | 投递后自动完成判定、仅 `ONE_OFF`、并发幂等、手动完成端点移除、契约、E2E 与 Smoke |
| TASK-016 | DONE | 已完成/已归档共途续程、新 Passage ID、旧共途只读保留、来源约束、详情/邀请区域、契约、E2E 与 Smoke |
| TASK-017 | DONE | PAS-06 信友发起新共途：ACTIVE 信友入口、最近一段已结束共途、复用续程邀请/接受、零迁移、契约、E2E 与 Smoke |
| TASK-018 | DONE | SEC-01 公开故事举报：`reports`、举报/队列/驳回/下架、ADMIN 权限、审计、契约、E2E 与 Smoke |
| TASK-019 | DONE | NOTICE 送达通知：`notifications`、投递后派生同步、列表/未读数/标记已处理、通知中心与未读红点、契约、E2E 与 Smoke |
| TASK-020 | DONE | ROLE-R1：`MODERATOR` 角色、权限蕴含、故事审核与举报处理开放、`role:grant` 脚本、Web 审核台可见性、契约、E2E 与 Smoke |
| TASK-021 | DONE | ROLE-R2：`ADMIN` 用户查找、角色变更、`role_changes` 审计（`API`/`SCRIPT`）、最后管理员保护、自改 403、`/admin/users` 与 `/admin/role-changes` 页面、契约、E2E 与 Smoke |
| TASK-022 | DONE | NOTICE-02：`STORY_REVIEW_DECIDED` 即时写入、独立 Writer 模块、7 天补发、`/notifications` 文案与 `/discover/mine` 跳转、契约、E2E 与 Smoke |
| TASK-023 | DONE | NOTICE-07：`ACCOUNT_SECURITY` 账号安全通知、登录顶替旧会话触发、事件键幂等、`/settings` 跳转、契约、E2E 与 Smoke |
| TASK-024 | DONE | WEB-01：全局错误态、旧 chunk 一次性重载恢复（URL 参数、不用浏览器存储）、`check:web-bundle` 体积门禁接入 `pnpm verify` |
| TASK-025 | DONE | SAFETY-11：收件人举报私人明信片、300 字证据快照（30 天、读取审计）、`RESTRICT_POSTCARD` 受限处置、发件人匿名通知、契约 55 条路径 |
| TASK-026 | DONE | CSS-01：`main.css` 拆为 12 个分片 + 只 import 的入口（逐字节等价）、`check:web-css` 棘轮护栏、8 张视觉基线 |
| TASK-027 | DONE | CSS-02：91 个单组件 class 迁入 SFC `<style scoped>`，allowlist 归零，全局 class 154→63、全局 CSS 1,519→约 680 行 |
| PO-UX-01～12 | DONE | 邮局视觉层与页面重建：邮局 token、信封/邮票/邮戳/邮路组件、首页、写信页、信纸阅读页、在途视角、多档响应式与验收 |
| PO-ARCH-01/02 | DONE | 通信档案：`GET /postcards/archive`（收到/寄出、月份、keyset 游标）、两条索引、`/post-office/archive` 页面 |
| TASK-LIT-00～08 | DONE（发布 NOT READY） | 世界来信：领域契约、候选整理、人工审批/撤回、公开查询、半小时同步、UTC 每日轮换、前端与故事窗 |
| TASK-AVATAR | DONE | 定制头像：白名单部件组合、`profiles.avatar` JSONB、`/settings/avatar`、全局展示点传播 |
| TASK-ENCOUNTER | DONE | 相遇推荐与偏好：每日确定性推荐、邀请来源 `ENCOUNTER`、`/discover/encounters` |
| PASS2-01～08 | DONE | 共途 2.0：只读 `JourneyModule`、旅程首页、双邮戳、时间轴、完成票根、续程序列与综合验收 |
| 下一任务 | 未开始 | 建议从共同手帐、日记/共途举报、用户级 `RESTRICT` 或善意接力中选择，等待批准 |

详细验收记录见 `tasks/current.md` 与 `tasks/archive/`；最近一次全量证据见 `artifacts/verification/PASS2-08/verify/2026-11-13T04-26-36-187Z/`。

## 技术栈

| 层 | 实现 |
|---|---|
| Web | Vue 3 + TypeScript（strict）+ Vite + Vue Router + Pinia |
| API | NestJS 11 + REST `/api/v1` + Swagger |
| 数据 | PostgreSQL 17 + Prisma 6（显式迁移） |
| 认证 | Argon2id 密码哈希 + HttpOnly 会话 Cookie（数据库只存 Token 哈希） |
| 测试 | Vitest（单元/集成）、Playwright（黑盒 E2E）、Node smoke |

## 本地前置依赖

- Node.js ≥ 22.12（本仓库在 Node 24 上验证）
- pnpm 12.x（`packageManager` 已锁定）
- PostgreSQL 17（本仓库在 17.11 上验证）
- Google Chrome（Playwright 使用 `channel: chrome`，无需额外下载 Chromium）

macOS 安装 PostgreSQL 示例：

```bash
brew install postgresql@17
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
pg_ctl -D "$(brew --prefix)/var/postgresql@17" -l /tmp/somewhere-pg.log start
```

## 启动步骤

```bash
# 1. 依赖
pnpm install --frozen-lockfile

# 2. 环境变量（示例文件均为虚构值）
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# 3. 创建隔离的开发 / 测试数据库（幂等，需要 psql）
pnpm db:setup

# 4. 应用迁移（提交在 apps/api/prisma/migrations）
pnpm db:deploy

# 5. 写入 49 条城市目录与演示账号（seed 只使用 .env 中的虚构配置）
pnpm db:seed

# 6. 同时启动 API 与 Web
pnpm dev

# 7. 另开终端启动投递 Worker（需要先 build）
pnpm --filter @somewhere/api build
pnpm --filter @somewhere/api worker
```

- Web：http://localhost:5273
- API：http://localhost:4301/api/v1
- 健康检查：http://localhost:4301/api/v1/health
- Swagger（非生产）：http://localhost:4301/api/docs

收件人来自「`POSTCARD_DEMO_RECIPIENT_EMAILS` 白名单 ∪ 当前有效信友」，两者都不构成公开用户搜索。请在 `apps/api/.env` 中填入你本机演示账号的邮箱；这些账号需要先注册、设置城市并保持 `OPEN`。共途内写信时，收件人由服务端解析为共途对方。

### 端口说明

| 端口 | 用途 | 环境变量 |
|---|---|---|
| 4301 | API | `PORT` |
| 5273 | Vite 开发服务器（`/api` 代理到 API） | `VITE_API_PROXY_TARGET` |
| 4273 | `vite preview` | `apps/web/vite.config.ts` |
| 4302 / 4273 | smoke 自检临时进程 | `tests/smoke/smoke.mjs` |

## 质量门禁

```bash
pnpm lint              # ESLint（TS + Vue）
pnpm typecheck         # 前端、后端、api-client 严格类型检查
pnpm build             # Nest 编译 + Vite 构建
pnpm check:web-bundle  # Web 产物体积预算（入口 JS/JS 总量/CSS，忽略 sourcemap）
pnpm check:web-css     # 全局样式分层护栏（入口只 import、分片 ≤300 行、单组件 class 棘轮）
pnpm test:visual       # 视觉基线 8 张（手动运行，不进 verify）
pnpm test:unit         # 认证策略、距离/延迟、明信片与回信资格、故事状态、共途与旅程、封锁、信友、个人记忆、双城日记配对、送达通知、档案、相遇推荐/头像、Web 路由/客户端/失败恢复
pnpm test:integration  # NestJS HTTP + 真实 PostgreSQL（含故事审核、邮局/Worker、通信档案、共途与回信、旅程、封锁、信友、记忆/双城日记、送达通知）
pnpm test:contract     # OpenAPI 与 packages/api-client 生成产物一致性（69 条路径）
pnpm test:architecture # 层次依赖、跨模块导入、浏览器存储禁令
pnpm test:e2e          # Playwright：认证、四导航、设置、故事/地图、世界来信、相遇、邮局与档案、共途旅程、封锁、信友、纪念册、通知
pnpm test:smoke        # 构建产物 + 真实 HTTP 冒烟（含故事/邮局/共途/回信/封锁/信友/纪念册/通知闭环）
pnpm verify            # 串行执行以上全部；任一失败返回非 0
```

`pnpm verify` 会把每一步的标准输出与结果写入
`artifacts/verification/<当前 TASK-ID>/verify/<时间戳>/`（任务编号读取 `tasks/current.md`，该目录不提交 Git）。

测试环境要求：

- `TEST_DATABASE_URL` 必须指向库名包含 `test` 的本机数据库；脚本会拒绝生产或非测试库。
- 集成测试与 E2E 在开始前执行 `prisma migrate deploy`，E2E 还会清空测试库中的业务数据（包括 `role_changes`、`notifications`、`reports`、`diary_pages`、`passage_invitations`、`personal_memories`、`penpal_consents`、`user_blocks`、`passage_events`、`passage_participants`、`passages`、`story_review_actions`、`stories`、`postcard_drafts`、`postcards`、`profiles`、`users`、`sessions`），保留城市目录。
- E2E 需要本机 Chrome；如需改用 Playwright 自带浏览器，运行
  `pnpm exec playwright install chromium` 并移除 `tests/e2e/playwright.config.ts` 中的 `channel: 'chrome'`。

## API 一览（截至 PASS2-08，69 条路径）

| Method | Path | 说明 |
|---|---|---|
| POST | `/api/v1/auth/register` | 注册并建立会话；邮箱正规化后唯一；响应不含 email |
| POST | `/api/v1/auth/login` | 登录并轮换会话，撤销该账号其他活动会话；响应不含 email |
| POST | `/api/v1/auth/logout` | 撤销当前会话并清理 Cookie |
| GET | `/api/v1/auth/me` | 当前用户资料与本人角色；唯一返回本人 email 的认证接口 |
| GET | `/api/v1/cities?query=` | 公开城市目录；只返回 `id/name/countryCode`，不返回经纬度 |
| GET | `/api/v1/profile/me` | 登录本人昵称、城市与接信状态 |
| PATCH | `/api/v1/profile/me` | 修改本人昵称、城市与接信状态、头像组合与相遇偏好字段 |
| GET | `/api/v1/avatar/catalog` | 公开头像部件目录；保存仍走 `PATCH /profile/me` |
| GET | `/api/v1/encounters/daily` | 登录；当日确定性相遇推荐（默认 3 张），不含排名或在线状态 |
| POST | `/api/v1/encounters/invitations` | 登录；从推荐卡发起共途邀请（来源 `ENCOUNTER`），仍需对方接受 |
| GET | `/api/v1/postcards/recipients?passageId=` | 缺省为演示白名单；带 `passageId` 时只返回共途对方，不含 email/坐标 |
| GET | `/api/v1/post-office/summary` | 邮局三栏摘要；不返回正文 |
| GET/POST | `/api/v1/postcards/drafts` | 列出/创建本人草稿；创建时可选 `passageId` 或 `replyToPostcardId`，收件人由服务端解析 |
| GET/PATCH/DELETE | `/api/v1/postcards/drafts/:id` | 仅作者、仅未发送 |
| POST | `/api/v1/postcards/drafts/:id/send` | 原子发送；支持 `Idempotency-Key` |
| GET | `/api/v1/postcards/transit` | 本人寄出的在途信；不含正文 |
| GET | `/api/v1/postcards/archive?direction=&from=&to=&cursor=&limit=` | 通信档案；只收 `DELIVERED`，方向 `received`/`sent`，半开区间 ≤32 天，列表不含正文 |
| GET | `/api/v1/postcards/inbox` | 本人已送达来信 |
| GET | `/api/v1/postcards/:id` | 寄件人可读；收件人仅送达后可读；返回 `passageId` 与服务端计算的 `canReply` |
| GET | `/api/v1/stories` | 公开故事列表；仅审核通过、已发布、未归档；支持城市/主题/游标 |
| GET | `/api/v1/stories/:id` | 公开故事详情；非公开统一 404 |
| POST | `/api/v1/stories` | 登录；创建故事草稿 |
| GET | `/api/v1/stories/mine` | 登录；我的全部状态故事 |
| GET | `/api/v1/stories/mine/:id` | 登录；我的单条故事详情 |
| PATCH | `/api/v1/stories/:id` | 登录；仅作者、仅草稿/未通过 |
| POST | `/api/v1/stories/:id/submit` | 登录；提交审核；7 天最多 3 次 |
| POST | `/api/v1/stories/:id/withdraw` | 登录；撤回公开授权 |
| DELETE | `/api/v1/stories/:id` | 登录；仅删除草稿 |
| GET | `/api/v1/discovery/cities` | 公开；世界记忆地图城市入口，只返回有活跃公开故事的城市与数量；支持主题筛选 |
| GET | `/api/v1/literature`、`/api/v1/literature/{workId}` | 公开；世界来信列表与正文，仅有效公开资格；未批准、撤回、过期统一不可读 |
| GET | `/api/v1/literature/issues/current\|recent\|calendar\|{date}` | 公开；UTC 每日期刊、最近期刊与月历；未来日期 404 / `FUTURE` |
| GET | `/api/v1/passages?status=` | 登录；本人参与的共途，支持 ALL/ACTIVE/COMPLETED/ARCHIVED |
| GET | `/api/v1/passages/:id` | 登录；仅参与者，非参与者统一 404 |
| POST | `/api/v1/passages/:id/pause` | 登录；只停泊本人许可，幂等 |
| POST | `/api/v1/passages/:id/resume` | 登录；只续程本人许可，不能替代对方 |
| POST | `/api/v1/passages/:id/archive` | 登录；经历级归档，历史与详情仍可读 |
| POST | `/api/v1/passages/:id/continue` | 登录；从已完成/已归档共途发起续程邀请，接受后创建新 Passage ID |
| GET | `/api/v1/passages/:id/journey` | 登录；只读旅程：双邮戳、`canSend`、`diaryAvailability`、完成票根 |
| GET | `/api/v1/passages/:id/timeline` | 登录；关键事件时间轴，游标分页；本人停泊/恢复仅本人可见 |
| GET | `/api/v1/passages/:id/lineage` | 登录；真实续程序列，逐段鉴权，无权段落截断 |
| GET | `/api/v1/journeys?passageIds=` | 登录；旅程首页批量读取双邮戳摘要 |
| GET | `/api/v1/safety/blocks` | 登录；本人主动封锁列表；不返回“谁封锁了我” |
| POST | `/api/v1/safety/blocks` | 登录；封锁某用户；自我封锁 422 |
| DELETE | `/api/v1/safety/blocks/:userId` | 登录；解除封锁，幂等 |
| GET | `/api/v1/penpals` | 登录；`active` / `incoming` / `outgoing` 三组信友关系 |
| POST | `/api/v1/penpals/consent` | 登录；记录本人同意；需曾完成共途 |
| DELETE | `/api/v1/penpals/:counterpartId/consent` | 登录；撤销或拒绝；幂等 |
| POST | `/api/v1/penpals/:counterpartId/passage-invitations` | 登录；有效信友发起新共途，复用续程邀请与接受流程 |
| GET/POST | `/api/v1/invitations?state=PENDING\|CLOSED` | 登录；邀请列表（`CLOSED` 回看最近 30 天终态）与故事来源邀请创建 |
| POST | `/api/v1/invitations/:id/accept\|decline\|cancel` | 登录；接收者由服务端解析；接受事务内创建唯一共途 |
| GET/POST | `/api/v1/memories/personal` | 登录；本人个人记忆列表/创建；只含本人 |
| PATCH/DELETE | `/api/v1/memories/personal/:id` | 登录；本人编辑/删除；非本人或不存在统一 404 |
| GET | `/api/v1/memories/diaries` | 登录；我有权阅读的双城日记列表；只返回元数据，不含正文 |
| GET | `/api/v1/memories/diaries/:id` | 登录；只读双页；仅该页两封的收发者，第三人统一 404 |
| GET | `/api/v1/notifications?cursor=&limit=` | 登录；本人站内通知，倒序；含 `unreadCount`，不含正文/昵称/寄件人 |
| GET | `/api/v1/notifications/unread-count` | 登录；页头未读红点的未读条数 |
| POST | `/api/v1/notifications/:id/dismiss` | 登录；标记已处理，幂等；他人通知 404 |
| GET | `/api/v1/moderation/queue` | `MODERATOR`/`ADMIN`；待审核故事队列 |
| POST | `/api/v1/moderation/stories/:id/decision` | `MODERATOR`/`ADMIN`；通过/驳回/下架，不能自审 |
| POST | `/api/v1/safety/reports` | 登录；举报公开故事或（收件人）已送达的私人明信片；不向被举报者披露举报人 |
| GET | `/api/v1/moderation/reports` | `MODERATOR`/`ADMIN`；故事与私人明信片举报队列 |
| GET | `/api/v1/moderation/reports/:id/evidence` | `MODERATOR`/`ADMIN`；读取 300 字证据快照，30 天时效并写读取审计 |
| POST | `/api/v1/moderation/reports/:id/decision` | `MODERATOR`/`ADMIN`；驳回、下架故事或 `RESTRICT_POSTCARD`；不能处理自己参与的内容 |
| GET | `/api/v1/admin/users?query=&cursor=&limit=` | `ADMIN`；按 ID 或昵称查找用户，只返回 `id/nickname/role/createdAt`，不含 email |
| PATCH | `/api/v1/admin/users/:id/role` | `ADMIN`；修改角色；自改 403、最后管理员 409、同角色幂等 |
| GET | `/api/v1/admin/role-changes?cursor=&limit=` | `ADMIN`；角色变更审计，倒序游标分页；含 `source=API\|SCRIPT` 与当前昵称 |
| GET | `/api/v1/health` | API + 数据库连通性 |

注册/登录成功响应：

```json
{ "id": "uuid", "nickname": "海边写信的人", "emailVerified": false, "cityId": null, "role": "USER" }
```

`GET /auth/me` 在上述字段基础上额外返回本人 `email`。`MODERATOR` 与 `ADMIN` 可访问审核与举报处理接口（`ADMIN` 通过权限蕴含自动满足）；`ADMIN` 还可以在 `/admin/users` 查找用户、修改角色并查看 `/admin/role-changes` 审计。角色也可以通过非生产脚本授予：`pnpm --filter @somewhere/api role:grant --email=<虚构账号> --role=MODERATOR`（缺省 `ADMIN`），脚本变更同样写入 `source=SCRIPT` 的审计。

错误响应统一为：

```json
{ "code": "AUTH_INVALID_CREDENTIALS", "message": "邮箱或密码不正确", "requestId": "..." }
```

错误码：`VALIDATION_ERROR(422)`、`REGISTRATION_CONFLICT(409)`、`AUTH_INVALID_CREDENTIALS(401)`、
`AUTH_REQUIRED(401)`、`FORBIDDEN(403)`、`ORIGIN_NOT_ALLOWED(403)`、`RATE_LIMITED(429)`、`NOT_FOUND(404)`、
`RESOURCE_NOT_ACCESSIBLE(404)`、`STORY_STATE_CONFLICT(409)`、`PASSAGE_STATE_CONFLICT(409)`、`REPORT_ALREADY_OPEN(409)`、`REPORT_STATE_CONFLICT(409)`、`ROLE_CHANGE_CONFLICT(409)`、`POSTCARD_ALREADY_REPLIED(409)`、`CONTACT_BLOCKED(403)`、`SERVICE_UNAVAILABLE(503)`、`INTERNAL_ERROR(500)`。

## 安全基线

- 密码使用 Argon2id（19 MiB / 2 次迭代 / 并行度 1），数据库只存哈希。
- 会话 Token 为 32 字节随机值，只通过 `HttpOnly + SameSite=Lax` Cookie 下发；数据库只存 SHA-256 哈希；生产环境强制 `Secure`。
- 单活动会话：登录成功后创建新会话并撤销该账号其他活动会话；旧设备再访问受保护接口返回 401。
- 注册/登录响应不返回 email、密码哈希或会话 Token；只有 `/auth/me` 返回本人 email。
- 城市只保存城市中心坐标，公开城市接口不返回经纬度；不收集住址、实时定位或通讯录。
- 前端不使用 `localStorage` / `sessionStorage` 保存任何会话信息（架构检查会强制）。
- 写请求执行 Origin 白名单校验；读取接口不需要 Origin。
- 登录失败文案统一，账号不存在时也执行等价开销的密码校验，避免时序泄露。
- 结构化 JSON 日志不记录请求体、Cookie、邮箱或密码；`sanitizeForLog` 有单元测试覆盖。
- 注册 / 登录按 IP（登录还叠加 IP+邮箱）限流，返回 429 `RATE_LIMITED`；当前为单实例内存实现，置于反向代理后需先配置可信代理。
- 明信片在途时，摘要、在途列表、收件箱与详情都不返回正文；收件人只有在服务端确认 `DELIVERED` 且到达时间后才可读。
- 收件人只来自服务端环境变量白名单；不开放用户搜索。每账号滚动 24 小时最多成功寄出 10 张（可配置），第 11 张返回 429。
- 发送时间、城市快照与 `deliverAt` 全部由服务端生成；请求体中的时间、状态、发件人字段会被 DTO 白名单拒绝。
- 举报只接受公开城市故事；举报不自动隐藏故事，只有 `MODERATOR`/`ADMIN` 的 `REMOVE_STORY` 才下架。工作人员不能处理针对自己故事的举报，也不能通过举报接口读取私人明信片、共途、日记或个人记忆。
- 同一举报人对同一故事最多一个 OPEN 举报；每账号滚动 24 小时最多 5 次；举报人昵称只在举报队列中向 `MODERATOR`/`ADMIN` 返回，不返回 email 或作者 ID。
- 后台角色采用单枚举 + 权限蕴含：`USER`、`MODERATOR`、`ADMIN`；`MODERATOR` 与 `ADMIN` 可审核公开故事与举报，均不能读取他人私人内容，也不能通过后台接口查看他人邮箱。
- 站内通知只指向明信片 ID，不包含正文、昵称、城市或寄件人 ID；通知不构成第二条内容通道，点击后仍走 `GET /postcards/:id` 的原有权限。
- 他人通知、非法 UUID 与不存在的通知统一 404；未读数只统计本人 `dismissed_at IS NULL` 的通知；已处理通知不可再次标记。

## 目录

```text
apps/api/            NestJS API、Prisma schema / 迁移 / seed、投递 Worker、故事审核、发现与旅程只读聚合
apps/web/            Vue 3 Web（四导航、认证页、邮局与档案、故事站、世界来信、地图入口、相遇、共途旅程、纪念册与审核台）
packages/api-client/ OpenAPI 自动生成的类型 + 轻量 fetch 客户端
tests/e2e/           Playwright 黑盒路径
tests/contract/      OpenAPI 契约检查
tests/architecture/  依赖边界检查
tests/smoke/         构建产物冒烟
infra/postgres/      本地数据库初始化脚本
docs/ specs/ tasks/  架构、测试规范、功能规范与当前任务
```

## 当前阶段明确不做（截至 PASS2-08）

不实现账号安全的其他触发源（登录失败提醒、设备/异地识别）、通知偏好、邮件发送、批量已读与实时推送；不实现审核详情、审核员身份或审核原因展示；不实现邀请附言、用户搜索、按邮箱/昵称邀请；不实现独立 `source=PENPAL` 数据模型；不实现共同手帐、日记公开 / 分享 / 导出与来源引用；不实现双城日记/共途/个人记忆举报、举报申诉/附件/自动审核、证据导出、通用安全处置与用户级 `RESTRICT` 写入口（私人明信片举报与 `RESTRICT_POSTCARD` 已由 TASK-025 实现）；后台角色不含 `CURATOR`，也不做精选故事 / 城市专题；不实现按邮箱查找用户、用户导出、用户删除与平台配置管理；不实现善意接力（P1）；不实现任何地图渲染技术（地图引擎、瓦片、地理图层、二维/三维方案）与显示城市/上地图开关、匿名作者、30 天轮换；不实现完整 Profile（bio、可见性、公开资料页）、邮箱验证、找回密码与账号删除。**仍然没有 `POST /passages`**：共途只能通过“故事邀请 → 接收者接受”、“已完成/已归档共途 → 续程邀请 → 接收者接受”或“有效信友 → 最近一段已结束共途 → 续程邀请 → 接收者接受”创建；**也没有 `POST /passages/:id/complete`**：`ONE_OFF` 共途在双方各一封送达后由 Worker 自动完成，`ONGOING/SEASONAL` 保持 ACTIVE 直到归档。续程与信友新共途不自动归档旧共途、不复制旧内容、不新增旧共途反向链接。测试夹具可用非生产脚本 `apps/api/scripts/seed-passage.mjs` 准备历史数据（`--completed` 仅用于测试已完成状态）。TASK-012 的回信、TASK-013 的双城日记、TASK-014 的邀请、TASK-015 的自动完成、TASK-016 的续程、TASK-017 的信友新共途、TASK-018 的公开故事举报、TASK-019 的送达通知、TASK-020 的 `MODERATOR` 最小切片、TASK-021 的 `ADMIN` 用户与角色管理、TASK-022 的审核结论通知、TASK-023 的账号安全通知、TASK-024 的 Web 失败恢复、TASK-025 的私人明信片举报、PO-UX 的邮局重建、PO-ARCH 的通信档案、TASK-LIT 的世界来信、TASK-AVATAR 的定制头像、TASK-ENCOUNTER 的相遇推荐与 PASS2 的共途 2.0 已实现并验收。世界来信的真实内容库尚无人工批准作品，发布状态为 **NOT READY**；不做图片票根导出、公开旅程票根或社交分享。`RESTRICTED` 已可由举报裁决写入（双方都读不到正文），但仍没有用户级处置；`CLOSED` 只有只读判定。故事审核台只处理城市故事，举报台同时处理公开故事与私人明信片举报（证据 300 字、30 天、读取审计），并禁止工作人员处理自己参与的内容。世界记忆地图只复用已审核公开故事，不新增“地图故事”实体。无 `passageId` 的邮局草稿使用「演示白名单 ∪ 有效信友」，不开放用户搜索。

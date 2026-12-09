# Somewhere · 全仓架构与业务流程全景（architecture-flow）

> 梳理基线：基于仓库当前源码只读分析生成（未修改业务代码）。
>
> **状态说明**：
> - 工作区已包含纪念册 2.0（`MEM2-01`～`12`）、年册装帧定制（`O-06` 迁移与 `PATCH .../binding` 接口）以及 Tailwind v4 + `shadcn-vue` 基础层（`UI-TW-01`～`03`），当前 OpenAPI 含 **92 条路径 / 108 个操作**，Prisma 含 **44 个模型 / 41 条迁移**。
> - **共途模块正处于 3.0 升级过渡态**：需求事实源（`specs/05,09,10,11,13,19`）、决策记录（`docs/adr/0013-passage-escrow-and-lifecycle-split.md`）与 4 张实施票据（`tasks/passages-3/01~04`）已落盘，而后端与前端业务代码仍为共途 1.0/2.0 实现。下文涉及共途、信友、首信托管、双城日记错身配对与站内通知处，均明确区分**当前源码实现**与**共途 3.0 升级目标（按实施计划 `PASS3-01`～`PASS3-04`）**。

---

## 1. 项目整体目录结构与技术栈总览

### 1.1 Monorepo 目录结构

```text
Somewhere/
├── apps/
│   ├── api/                        # NestJS 11 后端服务 + 独立 Worker + CLI 工具
│   │   ├── prisma/
│   │   │   ├── schema.prisma       # 44 个数据模型（PostgreSQL 17）
│   │   │   ├── migrations/         # 41 条显式 SQL 迁移（含 2 条手写 partial unique index）
│   │   │   └── seed.ts             # 城市目录与本地种子数据
│   │   ├── scripts/                # 测试库准备/重置、角色授权、媒体审计与 E2E 辅助脚本
│   │   ├── src/
│   │   │   ├── main.ts             # HTTP API 入口（默认 :4301，前缀 /api/v1）
│   │   │   ├── app.factory.ts      # 生产与测试共用装配（ValidationPipe / Cookie / 中间件 / Filter）
│   │   │   ├── app.module.ts       # 根模块装配与全局 OriginGuard
│   │   │   ├── config/             # 环境变量加载与校验（app-config.ts）
│   │   │   ├── common/             # 统一错误、守卫、角色蕴含、结构化日志、富文本与媒体纯逻辑
│   │   │   ├── prisma/             # PrismaModule / PrismaService（静态门禁限制仅 Repository 可导入）
│   │   │   ├── modules/            # 17 个顶层领域模块 + 3 个叶子子模块（3.0 将增 PostcardEscrowModule）
│   │   │   ├── worker/main.ts      # 同仓独立 Worker 进程（到期投递、通知/日记派生、媒体清理、世界来信轮换）
│   │   │   └── tools/              # OpenAPI 导出、世界来信策展/审批/同步、单次投递 CLI
│   │   ├── openapi.json            # DTO 生成的唯一 HTTP 契约源（92 条路径 / 108 个操作）
│   │   └── test/                   # Vitest 单元测试与 Supertest HTTP 集成测试
│   └── web/                        # Vue 3 SPA 前端应用（默认 :5273，Vite 代理 /api → :4301）
│       ├── components.json         # shadcn-vue (new-york-v4) 配置
│       ├── src/
│       │   ├── main.ts             # Vue + Pinia + Router 挂载、全局 errorHandler、chunk 重试清理
│       │   ├── App.vue             # 壳层切换（vintage 主题 / 后台 / 认证 / 致命错误兜底）
│       │   ├── app/                # 路由表与守卫（router.ts）、四导航定义、AppHeader、chunk 恢复
│       │   ├── features/           # 11 个隔离业务域（静态门禁禁止跨 feature 互相导入）
│       │   └── shared/             # API 客户端实例、Pinia stores、共享 UI 原语、全局样式分层、格式化工具
│       └── tests/                  # Vitest + @vue/test-utils 组件与视图单测
├── packages/
│   └── api-client/                 # 从 openapi.json 生成的 TS 类型（generated.ts）与强类型 fetch 封装（index.ts）
├── tests/
│   ├── architecture/               # check-boundaries.mjs（6 项静态依赖边界门禁）
│   ├── contract/                   # OpenAPI 与 api-client 逐字节契约校验
│   ├── e2e/                        # Playwright 黑盒 E2E 与 visual 基线测试
│   └── smoke/                      # 进程级烟雾测试
├── scripts/                        # verify.mjs（11 步全量门禁）、CSS/Bundle 体积检查、迁移演练与客户端生成
├── infra/postgres/                 # 本地 PostgreSQL 初始化脚本
├── content/literature/             # 世界来信本地内容目录（当前仅虚构示例，无人工批准记录）
├── docs/                           # architecture.md、testing.md、design*.md、adr/0001~0013
├── specs/                          # 00-index.md 与 01~20 功能规范（需求事实源）
└── tasks/                          # current.md、passages-3/（PASS3-01~04）、release-gate/、archive/
```

### 1.2 技术栈总览

| 分层 | 技术选型与版本 | 关键机制与约束 |
|---|---|---|
| **运行时与包管理** | Node `>= 22.12.0`、`pnpm@12.15.0`、TypeScript `5.9.3`（strict） | Monorepo workspace，lockfile 锁定；ESLint 9 + Prettier 3 |
| **前端框架与路由** | Vue `3.5.22`（Composition API / `<script setup>`）、Vite `7.1.9`、Vue Router `4.5.1` | 全量视图路由懒加载；`router.onError` 基于 URL 参数 `sw-chunk-retry` 恢复发版后旧 chunk 404，不使用浏览器存储 |
| **前端状态管理** | Pinia `3.0.3` + 域内 Composables（`use*`） | 仅 2 个全局 store：`useAuthStore`（内存态会话）与 `useNotificationStore`（未读数）；服务端业务数据均由视图/composable 按需拉取；静态门禁禁止 `localStorage` / `sessionStorage` |
| **UI 库与样式系统** | 自有 CSS Token + Tailwind CSS `4.3.5`（`@tailwindcss/vite`）+ `shadcn-vue` / `reka-ui` `2.11.0` + `cva` + `tailwind-merge` + `@lucide/vue` `1.77.0` + 自绘 SVG | `tailwind.css` 仅引入 `theme` + `utilities`（无 preflight），以 `@theme inline` 桥接 `tokens.css` 六色体系；`shared/styles/index.css` 控制全局层叠；构建体积门禁 `entry ≤ 160 KB` / `JS ≤ 820 KB` / `CSS ≤ 120 KB`（当前实测 `133.9 / 811.0 / 116.4 KB`） |
| **富文本与媒体前端** | Tiptap `2.27.3`（`@tiptap/vue-3` + 12 个受控扩展）+ 浏览器 `MediaRecorder` | 落在 `/memories` 懒加载分片内（ProseMirror/Tiptap 约 290–311 KB）；输出受控 JSON 文档协议（`common/memory-content.ts` 前后端同构校验） |
| **契约与请求层** | `@nestjs/swagger` `11.2.0` → `openapi-typescript` `7.10.1` → `@somewhere/api-client` | 同源 `fetch`（`credentials: 'include'`），开发态 Vite 代理 `/api`；`pnpm test:contract` 校验生成产物一致性 |
| **后端 API 框架** | NestJS `11.1.6`（Express 适配器，模块化单体） | REST `/api/v1`；全局 `ValidationPipe(whitelist, forbidNonWhitelisted, transform)`、`OriginGuard`、`AllExceptionsFilter`、`JsonLogger`；密码采用 `argon2` `0.44.0`；会话为 `HttpOnly / SameSite=Lax` 随机令牌（DB 仅存 SHA-256 哈希） |
| **数据库与 ORM** | PostgreSQL 17 + Prisma `6.16.2` | 44 个 Model、41 条显式 SQL 迁移；Prisma 仅允许在 `src/prisma/` 与 `*.repository.ts` 使用；单库事务 + `FOR UPDATE` / `FOR UPDATE SKIP LOCKED` 并发控制 |
| **异步与媒体处理** | 同仓独立 Worker 进程（`apps/api/src/worker/main.ts`）+ 本机 `ffmpeg` / `ffprobe` | 无 Redis / 消息队列 / 对象存储；Worker 以 `setInterval`（默认 60s）驱动到期投递与派生扫描，另含 UTC 00/30 文学同步轮换调度器；媒体上传默认 fail-closed（`MEDIA_UPLOAD_ENABLED=false`） |
| **测试与工程门禁** | Vitest `3.2.4`、Supertest `7.1.4`、Playwright `1.56.1`、Node smoke | `pnpm verify` 11 步门禁；`tests/architecture/check-boundaries.mjs` 强制 6 项前后端模块依赖边界 |

---

## 2. 模块清单与依赖关系

### 2.1 后端模块依赖关系图（含共途 3.0 架构演进）

系统通过 `tests/architecture/check-boundaries.mjs` 强制执行无环单向依赖：跨模块禁止导入对方 Repository / DTO / Controller，只能引用白名单内导出的 `Module / Guard / Reader / Policy / Service`。当存在潜在双向依赖时（如 `Postcard ⇄ Safety`、`Notebook ⇄ Media`、`Notification ⇄ 业务模块`，以及共途 3.0 的 `Passage ⇄ Postcard`），仓库统一通过**无业务反向依赖的叶子子模块**解耦。

```mermaid
flowchart LR
  subgraph Leaf["叶子基础模块（无业务反向依赖）"]
    Prisma["PrismaModule"]
    Delivery["DeliveryModule"]
    NotifW["NotificationWriterModule"]
    MediaR["MediaReaderModule"]
    PostSafety["PostcardSafetyModule"]
    Escrow["PostcardEscrowModule (PASS3-02 新增)"]
  end

  subgraph Identity["身份与资料"]
    Auth["AuthModule"]
    Profile["ProfileModule"]
    Safety["SafetyModule"]
  end

  subgraph Content["发现与公共内容"]
    Story["StoryModule"]
    Discovery["DiscoveryModule (只读)"]
    Encounter["EncounterModule"]
    Literature["LiteratureModule"]
  end

  subgraph Social["通信、共途与关系"]
    Passage["PassageModule"]
    Penpal["PenpalModule"]
    Postcard["PostcardModule"]
    Journey["JourneyModule (只读)"]
  end

  subgraph Memories["记忆、手帐与支撑"]
    Memory["MemoryModule"]
    Notebook["NotebookModule"]
    Media["MediaModule"]
    Notification["NotificationModule"]
    Health["HealthModule"]
  end

  Auth --> NotifW
  Profile --> Auth
  Story --> Auth
  Story --> Profile
  Story --> NotifW
  Discovery --> Profile
  Discovery --> Story
  Safety --> Auth
  Safety --> Story
  Safety --> PostSafety
  Safety --> NotifW

  Passage --> Auth
  Passage --> Profile
  Passage --> Safety
  Passage --> Story
  Passage -. "PASS3-02 托管首信" .-> Escrow
  Passage -. "PASS3-04 正向通知" .-> NotifW

  Encounter --> Auth
  Encounter --> Profile
  Encounter --> Safety
  Encounter --> Passage

  Penpal --> Auth
  Penpal --> Profile
  Penpal --> Safety
  Penpal --> Passage
  Penpal -. "PASS3-03 直开首信" .-> Escrow
  Penpal -. "PASS3-04 正向通知" .-> NotifW

  Escrow -. "PASS3-02" .-> Delivery
  Escrow -. "PASS3-02" .-> Profile
  Escrow -. "PASS3-02" .-> Prisma

  Postcard --> Auth
  Postcard --> Profile
  Postcard --> Delivery
  Postcard --> Passage
  Postcard --> Penpal
  Postcard --> Safety

  Memory --> Auth
  Memory --> Postcard
  Memory --> Passage
  Memory --> MediaR

  Journey --> Auth
  Journey --> Passage
  Journey --> Postcard
  Journey --> Profile
  Journey --> Memory

  Notebook --> Auth
  Notebook --> Profile
  Notebook --> Safety
  Notebook --> MediaR
  Notebook --> Postcard

  Media --> Prisma
  Media --> Auth
  Media --> Safety
  Media --> Notebook

  Notification --> Auth
  Notification --> Postcard
  Notification --> Story
  Notification --> NotifW
```

> 虚线表示共途 3.0 实施计划（`ADR-0013` / `PASS3-01`～`04`）新增的跨模块依赖：`PassageModule` 与 `PenpalModule` 通过 `PostcardEscrowModule` 托管/投递首封明信片，而不反向导入 `PostcardModule`；`ONGOING` 手动完成与信友申请资格通过 `passages.bilateral_delivered_at` 投影列在 `PassageModule` 内判定，避免 `Passage → Postcard` 或 `Passage → Penpal` 循环。

### 2.2 后端业务模块清单

| 模块 | 代码路径（`apps/api/src/modules/`） | 核心职责 | 持有数据表 | 上游依赖（Imports） | 对外导出 / 下游调用方 |
|---|---|---|---|---|---|
| `auth` | `auth/` | 邮箱+Argon2id 注册登录、单活动会话轮换、`HttpOnly` Cookie、`SessionGuard`、`RolesGuard`、进程内登录注册限流、`ADMIN` 用户搜索与角色变更审计 | `users`、`sessions`、`role_changes` | `NotificationWriterModule` | 导出 `SessionGuard`、`SessionService`、`AccountService`（几乎全模块依赖） |
| `profile` | `profile/` | 城市目录查询、个人昵称/城市/接信状态维护、程序化 SVG 头像目录与组合、相遇偏好（参与开关/排除城市/性别与年龄段只进不出） | `cities`、`profiles`、`encounter_preferences` | `AuthModule` | 导出 `CityService`、`ProfileReader`（被 `postcard` / `story` / `discovery` / `encounter` / `passage` / `penpal` / `journey` / `notebook` 调用） |
| `delivery` | `delivery/` | 纯函数城市中心点 Haversine 距离与慢邮延迟计算（`min(7200, 720 + ceil(D_km * 60 / 150))` 分钟，12h–120h） | 无 | 无 | 导出 `DeliveryPolicy`（被 `postcard` 调用；3.0 新增被 `PostcardEscrowModule` 调用） |
| `postcard` | `postcard/` | 明信片草稿 CRUD、收件人白名单校验、幂等发送（草稿 `sent_postcard_id` + `idempotency_key` + 24h 限额）、在途/收件箱/通信档案（keyset 分页）、详情可见性（在途收件人 404 / `RESTRICTED` 置空正文）、Worker 到期批投递与共途完成对账 | `postcard_drafts`、`postcards` | `Auth`、`Profile`、`Delivery`、`Passage`、`Penpal`、`Safety` | 导出 `PostcardService`、`PostcardDeliveryService`、`PostcardReader`（被 `journey` / `memory` / `notebook` / `notification` / `worker` 调用） |
| `postcard/safety`（叶子） | `postcard/safety/` | 仅服务于私人明信片举报的窄读取与 `RESTRICTED` 处置 | 读取/更新 `postcards` | `PrismaModule` | 导出 `PostcardSafetyReader`（仅 `safety` 调用） |
| `postcard/escrow`（3.0 规划叶子） | `postcard/escrow/`（待 `PASS3-02` 落地） | 托管首封明信片草稿锁定（`escrowed_invitation_id`，防编辑/删/手发 409 `DRAFT_ESCROWED`）、拒绝/撤回/过期退回草稿箱、接受邀请或信友直开瞬间按当时刻计算 ETA 立即投递（豁免发起人当日额度） | 读写 `postcard_drafts`、`postcards` | `Prisma`、`Delivery`、`Profile` | 导出 `PostcardEscrowService`（供 `passage`、`penpal`、`worker` 调用） |
| `story` | `story/` | 城市故事草稿 CRUD、提交审核（7 日 3 篇配额）、撤回、故事级共途邀请开关、公开故事列表与详情、`ADMIN` 队列与审核动作（含城市上限与审计） | `stories`、`story_review_actions` | `Auth`、`Profile`、`NotificationWriterModule` | 导出 `StoryService`、`ApprovedStoryReader`、`StoryReviewReader`（被 `discovery` / `passage` / `safety` / `notification` 调用） |
| `discovery` | `discovery/` | 世界记忆地图城市聚合（只读组合层，复用单点公开故事可见性谓词） | 无（不持有表） | `Profile`、`Story` | 仅对外提供 `GET /discovery/cities` |
| `encounter` | `encounter/` | 当日候选池快照相遇推荐（U-07：pgvector 余弦 + 回复健康度 + 活跃衰减融合排序，无向量降级 Jaccard；cursor/limit 分页，默认 12 上限 50）、30 天冷却与双向偏好过滤、防枚举当日完整快照校验并委托建邀请 | `encounter_views` | `Auth`、`Profile`、`Safety`、`Passage` | 仅对外提供 `/encounters/*`（3.0 扩展邀请传 `kind` + `firstLetterBody`） |
| `embedding` | `embedding/` | 全仓唯一 Embedding 抽象（ADR 0016）：公开匹配文本规范构建 + SHA-256 哈希、mock 确定性 1536 维向量（零外网）或兼容 OpenAI 接口、pgvector 字面量格式化；严禁私人内容与 email/gender/ageBand | 无（不持有表） | `ConfigModule` | 导出 `EmbeddingService`（被 `profile` 调用；U-08/U-10 后续票据复用） |
| `literature` | `literature/` | 世界来信不可变版本管理、公开资格判定、UTC 每日期刊轮换与防重冷却、声明式公有领域种子库幂等导入（`scripts/seed-world-letters.mts`，离线静态向量）与后台极简上下架只追加审计（A-04） | `literary_works`、`literary_versions`、`literary_approvals`、`literary_public_grants`、`literary_daily_issues`、`literary_daily_issue_revisions`、`literature_sync_records`（历史遗留表，保留）、`literature_audit_records` | `Admin`（守卫） | 导出仓储与 `LiteratureRotationService`（被 `worker` 调用）；`LiteratureModerationController` 走 `admin/literature` |
| `passage` | `passage/` | 共途生命周期（当前：`ACTIVE / COMPLETED / ARCHIVED`；停泊/恢复/归档；故事/续程/相遇三来源邀请；`ONE_OFF` 双向送达自动完成）。**3.0 升级**：收敛 `ONE_OFF / ONGOING`、新增 `bilateral_delivered_at`、`ONGOING` 手动完成、`ACTIVE → ENDED` 提前结束与 `passage_participants.archived_at` 个人收纳分离、30 天定向拒绝冷却、仅计 `ACTIVE` 并发上限、首信托管及有效信友直开窄创建方法 | `passages`、`passage_participants`、`passage_events`、`passage_invitations` | `Auth`、`Profile`、`Safety`、`Story`（3.0 增 `PostcardEscrowModule`、`NotificationWriterModule`） | 导出 `PassagePolicy`、`PassageReader`、`PassageCompletionService`、`PassageInvitationService`（3.0 增窄直开创建方法供 `penpal`） |
| `journey` | `journey/` | 只读旅程聚合：单段/批量双邮戳进度、事件时间轴（keyset 分页）、双向续程序列、完成票根（含日记可读性）。**3.0 升级**：兼容 `ENDED` 时间轴事件，单段详情新增不含正文的 `exchanges` 往来清单与 `ONGOING` 抵达计数 | 无（不持有表、不缓存） | `Auth`、`Passage`、`Postcard`、`Profile`、`Memory` | 导出 `JourneyService` |
| `penpal` | `penpal/` | 双向信友同意与撤销、信友列表、信友发起新共途。**3.0 升级**：申请门槛扩至含 `ONGOING` 已双向送达；移除二次邀请端点，升级为 `POST /penpals/:counterpartId/passages` 免邀请直开（上限 3 段并行 `ACTIVE` + 可选首信） | `penpal_consents` | `Auth`、`Profile`、`Passage`、`Safety`（3.0 增 `PostcardEscrowModule`、`NotificationWriterModule`） | 导出 `PenpalPolicy`、`PenpalReader`（被 `postcard` 调用） |
| `memory` | `memory/` | 私人手记 CRUD（结构化 JSON 正文同步派生纯文本 `body` + 媒体就绪校验）、双城日记列表/详情与 Worker 自动配对生成。**3.0 升级**：显式回信优先 + 同程未引用错身双向送达兜底配对，并增加左右单列唯一约束 | `personal_memories`、`diary_pages` | `Auth`、`Postcard`、`Passage`、`MediaReaderModule` | 导出 `MemoryService`、`MemoryReader`（被 `journey`、`worker` 调用） |
| `notebook` | `notebook/` | 双人书房邀请与对象级 ACL、结束书房（`ENDED`）、年册书架与季度章节（`OPEN / GRACE / LOCKED` 时钟派生）、`O-06` 装帧定制（乐观锁 `bindingRevision`）、原创书页（`DIARY / NOTE / ECHO` 草稿隔离、发布入序、作者撤回覆盖层）、邮局明信片单方动态引用、双人同版本 manifestHash 合册、隐藏附页服务端 UTC 时间锁；锁序统一 `shared_spaces → annual_volumes` | `shared_spaces`、`shared_space_memberships`、`shared_space_invitations`、`annual_volumes`、`volume_chapters`、`notebook_entries`、`notebook_surprises`、`postcard_references`、`volume_seal_confirmations` | `Auth`、`Profile`、`Safety`、`MediaReaderModule`、`Postcard` | 导出 `SharedSpaceReader`、`NotebookSurpriseReader`、`NOTEBOOK_CLOCK`（被 `media` 调用） |
| `media` / `media-reader`（叶子） | `media/` | 私有媒体二进制流上传（全局开关 + 并发闸门 + 配额预留账本 + 图片元数据剥离 + 本机 `ffmpeg`/`ffprobe` 缩放/转码/探测）、短时票据评估、按上下文（`entryId` / `surpriseId`）实时鉴权吐字节、Worker 超时预留清理 | `media_assets`、`media_usage`、`media_reservations`、`media_contexts` | `MediaModule` 依赖 `Prisma` / `Auth` / `Safety` / `Notebook`；叶子 `MediaReaderModule` 仅依赖 `Prisma` | `MediaModule` 导出 `MediaCleanupService`；`MediaReaderModule` 导出 `MediaReaderService`（供 `memory`、`notebook` 单向导入） |
| `notification` / `writer`（叶子） | `notification/` | 站内通知列表（keyset 分页）、未读数统计、单条标记已处理（`dismissed_at`）、Worker 补扫送达与故事审核通知。**3.0 升级**：`NotificationWriter` 追加 4 类正向中性事件（邀请/开程/完成/信友申请），严禁负面动作发通知 | `notifications` | `NotificationModule` 依赖 `Auth` / `Postcard` / `Story` / `NotificationWriterModule`；叶子 `NotificationWriterModule` 仅依赖 `Prisma` | `NotificationService` 供 `worker`；`NotificationWriter` 供 `auth` / `story` / `safety`（3.0 增 `passage` / `penpal`） |
| `safety` | `safety/` | 双向用户封锁、公开故事与私人明信片举报（明信片举报冻结 300 字 / 30 天证据并记录只追加访问日志）、`ADMIN` 举报队列与裁决（下架故事 / 受限明信片 / 驳回） | `user_blocks`、`reports`、`report_evidence`、`evidence_access_log` | `Auth`、`Story`、`PostcardSafetyModule`、`NotificationWriterModule` | 导出 `BlockPolicy`（被 `postcard` / `encounter` / `passage` / `penpal` / `notebook` / `media` 调用） |
| `health` | `health/` | API 进程与 PostgreSQL 连通性探活 | 无 | `PrismaModule` | `GET /api/v1/health` |

### 2.3 前端功能模块清单

前端通过 `tests/architecture/check-boundaries.mjs` 强制执行 `app → features → shared` 单向层级，**`features/*` 之间禁止互相导入**，`shared/ui/*` 禁止调用 `shared/api`。

| 前端域 | 代码路径（`apps/web/src/`） | 核心职责 | 关键状态 / Composables | 交互后端模块 |
|---|---|---|---|---|
| `app` | `app/` | 路由表与 4 类导航守卫、四导航高亮映射、`AppHeader`（未读通知轮询刷新）、chunk 404 自动恢复、安全跳转校验 | `useAuthStore`、`useNotificationStore` | `auth`、`notification` |
| `shared` | `shared/` | 强类型 `api` 单例、错误码文案映射、2 个 Pinia store、通用展示原语（`PageHeader` / `SectionCard` / `EmptyState` / `EnvelopeCard` / `DeliveryRoute` / `UserAvatar` / `Button` / `Badge`）、头像 SVG 渲染器、全局样式分层 | `useAuthStore`、`useNotificationStore`、`app-health` | 全量契约类型代理 |
| `features/auth` | `features/auth/` | 登录与注册表单、成年确认、来源 `redirect` 安全回跳 | `useAuthStore` | `auth` |
| `features/post-office` | `features/post-office/` | 邮局三栏概览（新来信/在途邮路/草稿）、明信片撰写与自动保存、幂等发送确认、按月收寄通信档案、明信片详情（含回复入口、举报、封锁） | `useDraftAutosave` | `postcard`、`passage`、`profile`、`safety` |
| `features/discover` | `features/discover/` | 城市故事广场（城市/标签筛选+游标分页）、故事详情与举报、写故事/编辑草稿/提交审核、我的故事管理（撤回/删草稿/邀请开关）、记忆地图城市列表与单城故事、每日相遇推荐与发邀请 | `usePublicFeed` | `story`、`discovery`、`profile`、`encounter`、`safety` |
| `features/literature` | `features/literature/` | 世界来信今日期刊、近期回顾、月历切换、文学档案筛选、Markdown 正文阅读、按心境联动公开故事的「故事窗」抽屉 | 组件本地 `ref` + URL query 同步（`StoryWindow`） | `literature`、`story` |
| `features/passages` | `features/passages/` | 共途首页分组与批量双邮戳、邀请抽屉（待处理 + 近 30 天终态）、故事/续程邀请表单、共途详情（状态动作、双邮戳、时间轴、续程链、完成票根、信友与封锁操作）。**3.0 升级**：两档类型选择、首信托管输入与中性徽标、`ONGOING` 手动完成、提前结束二次确认、个人收纳折叠区、详情「本程往来」只读清单 | `usePassages`、`useInvitations` | `passage`、`journey`、`penpal`、`profile`、`story`、`safety` |
| `features/penpals` | `features/penpals/` | 信友总览（已建立/待回应/等待对方）、同意与撤销许可、向有效信友发起新共途（**3.0 升级**：免邀请直开新程 + 可选首信 + 纪念册共建手帐轻入口） | `usePenpals` | `penpal`（3.0 含直开共途） |
| `features/memories` | `features/memories/` | 纪念册三书入口（双城日记/私人手记/共同手帐）、双城日记对开阅读、私人手记 Tiptap 富文本与媒体卡管理、双人书房与年册书架、3D 章节书封与装帧工坊（`O-06`）、书页编辑/发布/撤回/隐藏附页/珍藏明信片/双人合册/本地打印排版（`O-07`） | `useSharedSpaces`、`useNotebookShelf`、`useNotebookEntries`、`usePersonalMemories` | `memory`、`notebook`、`media`、`postcard` |
| `features/notifications` | `features/notifications/` | 站内通知分页列表、点击跳转业务目标、标记已处理并同步页头未读数（**3.0 升级**：补齐 4 类共途/信友通知文案与跳转） | `useNotificationStore` | `notification` |
| `features/settings` | `features/settings/` | 昵称/城市/接信状态设置、封锁名单管理、相遇偏好独立表单、程序化 SVG 头像定制工坊 | `useAuthStore` + 组件本地表单态 | `profile`、`safety` |
| `features/moderation` | `features/moderation/` | `ADMIN` 故事待审队列与裁决（通过/退回）、举报列表、受审计明信片证据展开（300 字/30 天）与裁决（下架/受限/驳回） | 组件本地状态 | `story`、`safety` |
| `features/admin` | `features/admin/` | `ADMIN` 用户检索与角色调整（不含他人邮箱、禁自改、保底最后一名管理员）、角色变更只追加审计流水 | 组件本地状态 | `auth`（`AdminUsersController`） |

---

## 3. 端到端业务流程图

### 3.1 认证、单活动会话与全局导航守卫链路

```mermaid
sequenceDiagram
  autonumber
  participant U as 用户 / 浏览器
  participant V as LoginView / RegisterView
  participant R as Vue Router & AppHeader
  participant S as Pinia (auth / notifications)
  participant API as AuthController / AuthService
  participant DB as PostgreSQL (users / sessions / notifications)

  U->>V: 提交邮箱与密码（注册含昵称与成年确认）
  V->>S: auth.login() / auth.register()
  S->>API: POST /api/v1/auth/login 或 /register（经 OriginGuard + AuthRateLimitGuard）
  API->>DB: 查 users.email_normalized 并 Argon2id 校验（不存在时执行 dummy verify 防时序侧漏）
  API->>DB: 事务旋转会话：撤销该账号旧 active sessions，写入新 session_hash
  opt 顶替了旧活动会话
    API->>DB: NotificationWriter 幂等写入 ACCOUNT_SECURITY 通知（best-effort）
  end
  API-->>S: Set-Cookie sw_session（HttpOnly, SameSite=Lax）+ AuthSessionUser（不含 email）
  V->>R: router.replace(safeRedirectTarget)
  R->>S: router.beforeEach → auth.ensureLoaded()（首刷调 GET /auth/me 取含 email 资料）
  R->>R: 校验 requiresAuth / requiresModerator / requiresAdmin / guestOnly
  R->>S: AppHeader 监听 auth.user & route.fullPath → GET /notifications/unread-count
  S-->>U: 渲染目标页面与页头未读标记
```

### 3.2 明信片起草、距离延迟发送与 Worker 异步投递全链路

```mermaid
flowchart TB
  subgraph FE["前端：邮局与写信（apps/web）"]
    CV["ComposeView + useDraftAutosave"]
    PO["PostOfficeView / PostcardDetailView / ArchiveView"]
  end

  subgraph API["后端 API：PostcardModule（apps/api）"]
    DraftCtrl["POST/PATCH /api/v1/postcards/drafts"]
    SendCtrl["POST /api/v1/postcards/drafts/:id/send (Idempotency-Key)"]
    SendSvc["PostcardService.sendDraft()：复核封锁 / 共途 canSend / 信友授权 / 双方城市 / OPEN"]
    DelivPol["DeliveryPolicy.plan()：Haversine 距离 → delay = clamp(720 + ceil(D*60/150), 720..7200) 分钟"]
    SendTx["PostcardRepository.sendFromDraft() 事务：校验 24h 额度 → 写 postcards(IN_TRANSIT) → 绑定 draft.sent_postcard_id"]
    ReadSvc["PostcardService.getPostcard()：visibility.ts 校验（在途收件人 404，RESTRICTED body=null）"]
  end

  subgraph DB["PostgreSQL"]
    T_Draft[("postcard_drafts")]
    T_Card[("postcards")]
    T_Pass[("passages / passage_events")]
    T_Notif[("notifications")]
    T_Diary[("diary_pages")]
  end

  subgraph WK["独立 Worker 进程（apps/api/src/worker/main.ts，默认 60s 轮询）"]
    W_Deliv["PostcardDeliveryService.deliverDue()：UPDATE ... FOR UPDATE SKIP LOCKED → DELIVERED"]
    W_Comp["PassageCompletionService.completeIfEligible()：双向送达对账（1.0/2.0 ONE_OFF 自动完成；3.0 另写 bilateral_delivered_at）"]
    W_Notif["NotificationService.syncDeliveredPostcards()：按 (user_id, kind, event_key) 幂等写送达通知"]
    W_Diary["MemoryService.generateDueDiaries()：显式回信配对（3.0 增加同程未引用错身双向兜底配对）"]
  end

  CV -- "防抖自动保存" --> DraftCtrl --> T_Draft
  CV -- "二次确认寄出" --> SendCtrl --> SendSvc --> DelivPol --> SendTx
  SendTx --> T_Card
  SendTx --> T_Draft

  T_Card -- "deliver_at <= NOW() AND IN_TRANSIT" --> W_Deliv
  W_Deliv -- "原子置 DELIVERED + delivered_at" --> T_Card
  W_Deliv --> W_Comp --> T_Pass
  W_Deliv --> W_Notif --> T_Notif
  W_Deliv --> W_Diary --> T_Diary

  PO -- "GET /post-office/summary /postcards/:id /archive" --> ReadSvc
  T_Card --> ReadSvc
```

### 3.3 共途全生命周期流程（按共途 3.0 实施计划目标架构）

下图严格按照共途 3.0 实施计划（`ADR-0013`、`PASS3-01`～`PASS3-04`）描绘升级后的完整端到端闭环，并标注与当前 1.0/2.0 实现的关键差异：

```mermaid
flowchart TB
  subgraph Entry["发起入口（前端视图 → 后端接口）"]
    E1["故事详情 → InviteView：POST /api/v1/invitations (STORY, kind, 可选 firstLetterBody)"]
    E2["每日相遇 → EncountersView：POST /api/v1/encounters/invitations (ENCOUNTER, kind, 可选首信)"]
    E3["已完成/已结束共途 → ContinuePassageView：POST /api/v1/passages/:id/continue (CONTINUE, kind, 可选首信)"]
    E4["有效信友 → StartPassageView (PASS3-03)：POST /api/v1/penpals/:counterpartId/passages (免邀请直开, ACTIVE<=3)"]
  end

  subgraph InvCheck["邀请创建与首信托管（PassageInvitationService + PostcardEscrowModule）"]
    C1["校验：封锁 / 接信 OPEN / 每日限额 / 非信友仅计 ACTIVE<=1 / 30天定向拒绝冷却 (PASS3-03)"]
    DB_Inv[("passage_invitations (PENDING)")]
    EscrowCreate["PostcardEscrowService.createEscrowedDraft()：写 postcard_drafts(escrowed_invitation_id) 锁定防编辑 409 (PASS3-02)"]
    N_Inv["NotificationWriter：写 PASSAGE_INVITATION_RECEIVED (PASS3-04)"]
  end

  subgraph InvAct["受邀方响应 / 过期释放（InvitationDrawer / Worker）"]
    Accept["POST /invitations/:id/accept：事务建 passages(ACTIVE) + 双参与者 ALLOW"]
    EscrowSend["PostcardEscrowService.dispatchOnPassageStart()：以接受时刻 now 算距离 ETA 投递 IN_TRANSIT（豁免额度）"]
    DeclineCancel["POST /decline 或 /cancel 或 Worker 过期扫描：releaseEscrowedDraft() 退回草稿箱（严禁发通知）"]
  end

  subgraph DirectStart["有效信友直开建程（PenpalService → PassageService.createDirectForPair）"]
    DirectTx["校验 ACTIVE 信友 & OPEN & 未封锁 & ACTIVE<3 → 直建 passages(ACTIVE) + 可选首信直投"]
  end

  subgraph Lifecycle["共途运行期与终态流转（PassageDetailView → PassageService）"]
    P_Active["ACTIVE 运行中：停泊 POST /pause、恢复 POST /resume（仅改本人 consentState）"]
    P_Write["去写信 ComposeView (PASS3-02)：自动识别同程待回复原信并默认绑定 replyToPostcardId"]
    P_Worker["Worker 投递对账：双向送达写 passages.bilateral_delivered_at；ONE_OFF 自动 COMPLETED"]
    P_Manual["ONGOING 手动完成 (PASS3-01)：bilateral_delivered_at 非空 → POST /passages/:id/complete → COMPLETED"]
    P_End["提前结束 (PASS3-01)：ACTIVE 二次确认 → POST /passages/:id/end → ENDED（不可逆，无票根，保留在途信）"]
    P_Archive["个人收纳 (PASS3-01)：任意阶段 POST/DELETE /passages/:id/archive → 仅改本人 passage_participants.archived_at"]
    N_StartComp["NotificationWriter (PASS3-04)：PASSAGE_STARTED / PASSAGE_COMPLETED / PENPAL_REQUEST_RECEIVED"]
  end

  subgraph ReadOnly["只读旅程聚合与下游衔接（JourneyModule / PenpalModule / Memories）"]
    J_View["PassageDetailView：GET /passages/:id/journey（双邮戳 + ONGOING 计数 + 票根 + PASS3-04 exchanges 无正文清单）"]
    PenpalUp["信友资格 (PASS3-03)：COMPLETED 或 ONGOING 已双向送达 → POST /penpals/consent"]
    MemLink["轻入口跳转 /memories（保持书房独立邀请授权 ADR-0004）"]
  end

  E1 --> C1
  E2 --> C1
  E3 --> C1
  C1 --> DB_Inv
  C1 -. "若附带首信" .-> EscrowCreate
  DB_Inv --> N_Inv
  DB_Inv --> Accept --> EscrowSend --> P_Active
  DB_Inv --> DeclineCancel
  E4 --> DirectTx --> P_Active
  DirectTx -. "若附带首信" .-> EscrowSend

  P_Active --> P_Write --> P_Worker
  P_Worker --> P_Manual
  P_Active --> P_End
  P_Active --> P_Archive
  P_Manual --> P_Archive
  P_End --> P_Archive
  Accept --> N_StartComp
  DirectTx --> N_StartComp
  P_Worker --> N_StartComp
  P_Manual --> N_StartComp

  P_Active --> J_View
  P_Manual --> J_View
  P_End --> J_View
  P_Worker --> PenpalUp
  P_Manual --> PenpalUp
  PenpalUp --> MemLink
```

> **当前源码（1.0/2.0）与 3.0 差异速览**：
> 1. 当前 `passage_invitations` 无 `kind` 与首信托管，接受后固定写死 `ONE_OFF`；`PassageKind` 含未使用的 `SEASONAL`。
> 2. 当前 `POST /passages/:id/archive` 为**经历级不可逆归档**（`passages.progress_status = 'ARCHIVED'`），无 `/end`、无 `/complete`、无 `DELETE /archive` 个人收纳。
> 3. 当前 `POST /penpals/:counterpartId/passage-invitations` 仍需二次邀请，且非信友邀请被未归档 `COMPLETED` 共途阻断；无 30 天定向拒绝冷却。
> 4. 当前 `GET /passages/:id/journey` 不返回 `exchanges` 往来清单，`NotificationKind` 尚无 4 类共途/信友通知。

### 3.4 共同手帐（双人书房、年册装帧、书页/媒体/附页与双人合册）链路

```mermaid
flowchart TB
  subgraph Space["1. 双人书房建立（独立授权 ADR-0004）"]
    MV["MemoriesView + useSharedSpaces"]
    S_API["POST /memories/notebooks/spaces → 写 shared_spaces(PENDING_PARTNER) + invitation"]
    S_Acc["对方 POST /invitations/:id/accept → 书房 ACTIVE + 双方 memberships"]
  end

  subgraph Shelf["2. 年册书架与装帧定制（O-06 / O-07）"]
    NSV["NotebookSpaceView + useNotebookShelf + NotebookBindingDeck"]
    V_Load["GET /spaces/:id/volumes（空则 POST 创建当年年册 + 4 季度章节）→ GET /volumes/:volumeId"]
    V_Bind["PATCH /volumes/:volumeId/binding（expectedBindingRevision 乐观锁 + 卷行锁更新封面/书名/题词/章名）"]
    V_Print["NotebookPrintSheet：仅本人前端本地打印排版"]
  end

  subgraph Write["3. 书页、私有媒体与隐藏附页写入（行锁序：shared_spaces → annual_volumes）"]
    Comp["NotebookEntryComposer + MemoryEditor (Tiptap) + MediaRecorderControls"]
    M_Up["POST /media/uploads/stream：开关/并发闸门 → 预留配额 → 剥离 EXIF + ffmpeg/ffprobe → READY"]
    E_API["POST/PATCH /entries（草稿仅作者可见，revision 409）→ POST /entries/:id/publish（写 placedAt/placementKey/chapterId + 开放媒体上下文）"]
    Surp["POST/PATCH .../surprises：独立存 payload_json + UTC unlock_at + payload_version，正文仅嵌 surpriseRef"]
    Ref["POST .../postcard-references：单方珍藏仅存 postcardId，读取时实时向 PostcardReader 鉴权（失权安全占位）"]
  end

  subgraph SealEnd["4. 年度冻结、双人合册、撤回与结束书房"]
    Seal["GRACE/LOCKED 期：POST .../seal-confirmations(manifestHash) → 卷行锁复算哈希 → 双人同版确认写 sealed_at"]
    Withdraw["POST .../entries/:id/withdraw：访问覆盖层写 withdrawn_at + 事务撤销媒体与附页媒体上下文（不受 LOCKED/SEALED/ENDED 限制）"]
    EndSp["POST /spaces/:id/end：任一方置 ENDED（不可逆），写接口全部 409，历史按原 ACL 只读"]
  end

  MV --> S_API --> S_Acc --> NSV
  NSV --> V_Load --> V_Bind
  NSV --> V_Print
  NSV --> Comp
  Comp -- "插图 / 录音" --> M_Up --> E_API
  Comp -- "时间锁附页" --> Surp --> E_API
  NSV -- "珍藏来信" --> Ref
  NSV --> Seal
  NSV --> Withdraw
  NSV --> EndSp
```

### 3.5 公开内容发现、世界来信与安全审核链路

```mermaid
flowchart LR
  subgraph StoryFlow["城市故事与记忆地图（共享数据源）"]
    SW["StoryWriteView / MyStoriesView"] --> S_Sub["POST /stories + /submit (7日3篇限额)"]
    S_Sub --> DB_S[("stories (PENDING)")]
    MOD["ModerationView (ADMIN)"] --> S_Dec["POST /moderation/stories/:id/decision"]
    S_Dec --> DB_S2[("stories (APPROVED/REJECTED/REMOVED) + story_review_actions")]
    S_Dec -. "即时写 + Worker 7天补扫" .-> DB_N[("notifications (STORY_REVIEW_DECIDED)")]
    DB_S2 --> PubR["ApprovedStoryReader（单点公开可见性谓词）"]
    PubR --> Disc["DiscoverView (/discover) & StoryDetailView"]
    PubR --> Map["MapView / MapCityView (/discover/map)"]
  end

  subgraph LitFlow["世界来信（UTC 每日轮换）"]
    FS["prisma/seeds/world-letters/ 声明式种子库"] --> CliWk["pnpm seed:world-letters 幂等导入 + Worker UTC 00/30 RotationService"]
    CliWk --> DB_L[("literary_versions / approvals / public_grants / daily_issues")]
    DB_L --> LitV["LiteratureHomeView / ArchiveView / DetailView"]
    LitV --> SWin["StoryWindow（仅消费公开 GET /stories 与 /stories/:id）"]
  end

  subgraph SafetyFlow["举报、最小证据与封锁"]
    RepBtn["StoryDetailView / PostcardDetailView"] --> RepAPI["POST /safety/reports（明信片举报冻结 300字/30天 report_evidence）"]
    RepAPI --> DB_R[("reports + report_evidence")]
    RepV["ReportsView (ADMIN)"] --> EvAPI["GET /moderation/reports/:id/evidence（只追加 evidence_access_log）"]
    RepV --> DecAPI["POST /moderation/reports/:id/decision（REMOVE_STORY / RESTRICT_POSTCARD / DISMISS）"]
    DecAPI -. "RESTRICT_POSTCARD 通知发件人" .-> DB_N
    Blk["SettingsView / PostcardDetailView / PassageDetailView"] --> BlkAPI["POST/DELETE /safety/blocks → user_blocks（双向阻断新交互，不删历史）"]
  end
```

---

## 4. 前端页面与路由映射表

全站路由唯一事实源位于 [router.ts](../apps/web/src/app/router.ts)，共注册 **35 条路由记录**（1 条根重定向 + 33 个懒加载业务/异常页 + 1 条 404 兜底）。所有带 `mainNav: true` 或 `shell: true` 的页面均渲染 `AppHeader`（已登录非后台页启用 `data-theme="vintage"`）。

### 4.1 邮局导航（`post-office`）

| 路由路径（`name`） | 守卫 / Meta | 视图文件（`apps/web/src/`） | 核心子组件与 Composables | 调用的 API 方法 | 状态流转与交互说明 |
|---|---|---|---|---|---|
| `/` | 无 | Redirect → `/post-office` | — | — | 未登录时经 `/post-office` 守卫跳 `/auth/login?redirect=/post-office` |
| `/post-office`（`post-office`） | `requiresAuth`, `mainNav` | `features/post-office/views/PostOfficeView.vue` | `PageHeader`, `EnvelopeCard`, `DeliveryRoute`, `EmptyState`, `Button` | `postOfficeSummary`, `profileMe`, `postcardDetail`（查当前选中在途信邮路） | 挂载并发拉概览与接信状态；切换在途信触发 `watch` 拉详情城市与起止时间；提供新来信/在途/草稿入口 |
| `/post-office/compose/:id?`（`compose`） | `requiresAuth`, `mainNav` | `features/post-office/views/ComposeView.vue` | `PageHeader`, `ComposePreview`, `useDraftAutosave`, `useAuthStore` | `postcardDraft`, `postcardDetail`（回信目标）, `passageDetail`, `postcardRecipients`, `createPostcardDraft`, `updatePostcardDraft`, `sendPostcardDraft` | 支持新建/续写草稿、绑定 `?passageId` 或 `?replyToPostcardId`；输入防抖自动保存并 `router.replace` 补齐 `:id`；发送前先 `flushSave` 再带 `Idempotency-Key` 提交，成功跳详情页；离开未保存草稿触发 `window.confirm`。<br>**3.0 变更（`PASS3-02`）**：携 `passageId` 无显式回信目标时自动识别同程待回复原信并默认绑定回信；托管锁定草稿只读提示 |
| `/post-office/archive`（`archive`） | `requiresAuth`, `mainNav` | `features/post-office/views/ArchiveView.vue` | `PageHeader`, `ArchiveCard`, `EmptyState` | `postcardArchive` | 按 URL query 维护收寄方向（`received`/`sent`）与月份区间（半开 UTC），游标分页追加加载 |
| `/postcards/:id`（`postcard-detail`） | `requiresAuth`, `shell` | `features/post-office/views/PostcardDetailView.vue` | `PageHeader`, `UserAvatar`, `DeliveryRoute`, `PostalMark`, `PostageStamp`, `useAuthStore` | `postcardDetail`, `blockedUsers`, `blockUser`, `createReport` | 展示在途/已送达/受限三态与邮戳邮路；收件人且 `canReply` 时跳 `/post-office/compose?replyToPostcardId=:id`；支持内联二次确认封锁与举报私人明信片 |

### 4.2 发现导航（`discover`）

| 路由路径（`name`） | 守卫 / Meta | 视图文件（`apps/web/src/`） | 核心子组件与 Composables | 调用的 API 方法 | 状态流转与交互说明 |
|---|---|---|---|---|---|
| `/discover`（`discover`） | 公开, `mainNav` | `features/discover/views/DiscoverView.vue` | `PageHeader`, `DiscoverNav`, `SectionCard`, `StoryCard`, `EmptyState`, `usePublicFeed`, `useAuthStore` | `cities`, `stories` | 游客可浏览已审核城市故事；按城市与标签筛选，游标分页加载；已登录显示写故事与我的故事入口 |
| `/discover/stories/:id`（`story-detail`） | 公开, `mainNav` | `features/discover/views/StoryDetailView.vue` | `PageHeader`, `SectionCard`, `UserAvatar`, `EmptyState`, `useAuthStore` | `storyDetail`, `createReport` | 展示公开故事全文与作者头像；`acceptsPassageInvites` 时显示「邀请共途」跳 `/passages/invite/:storyId`；支持公开故事举报 |
| `/discover/write/:id?`（`story-write`） | `requiresAuth`, `mainNav` | `features/discover/views/StoryWriteView.vue` | `PageHeader`, `SectionCard` | `cities`, `myStory`, `createStory`, `updateStory`, `submitStory` | 新建或编辑草稿/被退回故事（选城市、标签、邀请开关），可存草稿或直接提交审核，提交后跳 `/discover/mine` |
| `/discover/mine`（`my-stories`） | `requiresAuth`, `mainNav` | `features/discover/views/MyStoriesView.vue` | `PageHeader`, `SectionCard`, `EmptyState`, `Badge` | `myStories`, `submitStory`, `withdrawStory`, `deleteStory`, `setStoryInviteOptIn` | 管理本人全部状态故事（草稿提交/删除、已通过撤回与切换邀请开关）；敏感动作经 `window.confirm` 后刷新列表 |
| `/discover/map`（`map`） | 公开, `mainNav` | `features/discover/views/MapView.vue` | `PageHeader`, `DiscoverNav`, `SectionCard`, `EmptyState` | `cityMemories` | 按标签筛选已审核公开故事的城市聚合卡片，点击进入单城故事页（不含二维/三维地图渲染引擎） |
| `/discover/map/:cityId`（`map-city`） | 公开, `mainNav` | `features/discover/views/MapCityView.vue` | `PageHeader`, `DiscoverNav`, `SectionCard`, `StoryCard`, `EmptyState`, `usePublicFeed` | `cities`, `stories({ cityId })` | 读取城市目录解析标题，通过 `usePublicFeed` 分页展示该城市公开故事 |
| `/discover/literature`（`literature`） | 公开, `mainNav` | `features/literature/views/LiteratureHomeView.vue` | `PageHeader`, `DiscoverNav`, `LiteratureCover`, `LiteratureDateStrip`, `LiteratureCalendar`, `LiteratureCard`, `EmptyState` | `literatureCurrentIssue`, `literatureRecentIssues`, `literatureCalendar`, `literatureIssue` | 展示 UTC 今日期刊、近 3 期回顾与月历选期；切日期拉对应期刊，切月份拉月历 |
| `/discover/literature/archive`（`literature-archive`） | 公开, `mainNav` | `features/literature/views/LiteratureArchiveView.vue` | `PageHeader`, `DiscoverNav`, `LiteratureCard`, `EmptyState` | `literature` | 静态路径先于 `:workId` 注册；按体裁（`form`）与心境（`mood`）筛选并同步 URL query，游标分页 |
| `/discover/literature/:workId`（`literature-detail`） | 公开, `mainNav` | `features/literature/views/LiteratureDetailView.vue` | `LiteratureMarkdown`, `StoryWindow` | `literatureDetail`（`StoryWindow` 调 `stories`, `storyDetail`） | 渲染世界来信 Markdown 正文；底部挂载「故事窗」，按作品心境映射标签拉取公开故事并在 URL query 记录 `window`/`story`/`seen` |
| `/discover/encounters`（`encounters`） | `requiresAuth`, `mainNav` | `features/discover/views/EncountersView.vue` | `PageHeader`, `DiscoverNav`, `UserAvatar` | `encountersDaily`, `createEncounterInvitation` | 展示当日确定性相遇卡快照（U-07：默认每页 12 张、「加载更多」cursor 分页；未开启参与或休眠时给设置引导）；内联填写主题发邀请。<br>**3.0 变更（`PASS3-01/02`）**：新增 `ONE_OFF/ONGOING` 选择与可选首封明信片托管输入 |

### 4.3 共途与信友导航（`passages`）

| 路由路径（`name`） | 守卫 / Meta | 视图文件（`apps/web/src/`） | 核心子组件与 Composables | 调用的 API 方法 | 状态流转与交互说明 |
|---|---|---|---|---|---|
| `/passages`（`passages`） | `requiresAuth`, `mainNav` | `features/passages/views/PassagesView.vue` | `PageHeader`, `SectionCard`, `EmptyState`, `Button`, `PassageCard`（含 `JourneyStamps`）, `InvitationDrawer`, `usePassages`, `useInvitations` | `passages`, `invitations('PENDING'/'CLOSED')`, `passageJourneys`, `profileMe`, `acceptInvitation`, `declineInvitation`, `cancelInvitation` | 挂载先拉共途列表，再并行拉邀请与本人城市，并对进行中共途批量拉取双邮戳（上限 20）；打开邀请抽屉懒加载近 30 天已结束邀请；接受后关闭抽屉并刷新列表与邮戳。<br>**3.0 变更（`PASS3-01/02/04`）**：区分「进行中 / 已完成 / 已提前结束」与本人可展开「已收纳」区；抽屉展示 `kind` 徽标与首信中性标识，支持由通知 query 自动展开 |
| `/passages/:id`（`passage-detail`） | `requiresAuth`, `mainNav` | `features/passages/views/PassageDetailView.vue` | `PageHeader`, `UserAvatar`, `JourneyStamps`, `JourneyKeepsake`, `JourneyLineage`, `JourneyTimeline`（**3.0 新增 `JourneyExchanges`**） | `passageDetail`, `passageJourney`, `passageTimeline`, `passageLineage`, `pausePassage`, `resumePassage`, `archivePassage`, `blockedUsers`, `blockUser`, `penpals`, `consentPenpal`, `revokePenpalConsent` | 聚合展示共途详情、双邮戳、完成票根、续程链、时间轴、信友状态与封锁操作。<br>**3.0 变更（`PASS3-01/03/04`）**：`ONGOING` 且双向送达后出现「完成这一程」调 `POST /complete`；`ACTIVE`「提前结束」接入内联二次确认调 `POST /end`；个人「收纳/取消收纳」调 `POST/DELETE /archive`；有效信友续程直导向 `/penpals/:id/passage`；新增 `JourneyExchanges` 只读往来清单与已完成态「去纪念册共建手帐」入口 |
| `/passages/invite/:storyId`（`passage-invite`） | `requiresAuth`, `mainNav` | `features/passages/views/InviteView.vue` | `PageHeader`, `SectionCard`, `EmptyState` | `storyDetail`, `createInvitation` | 读取故事标题确认公开与可邀状态，填写主题发出 `STORY` 邀请。<br>**3.0 变更（`PASS3-01/02`）**：新增类型选择与可选托管首信输入 |
| `/passages/:id/continue`（`passage-continue`） | `requiresAuth`, `mainNav` | `features/passages/views/ContinuePassageView.vue` | `PageHeader`, `SectionCard`, `EmptyState` | `passageDetail`, `continuePassage` | 针对已完成/已归档（3.0 为已完成/已结束）共途发起续程邀请。<br>**3.0 变更（`PASS3-01/02`）**：新增类型选择与可选托管首信输入 |
| `/penpals`（`penpals`） | `requiresAuth`, `mainNav` | `features/penpals/views/PenpalsView.vue` | `PageHeader`, `SectionCard`, `EmptyState`, `UserAvatar`, `Badge`, `Button`, `usePenpals` | `penpals`, `consentPenpal`, `revokePenpalConsent` | 分区展示已建立信友、待我回应、等待对方；支持同意/撤销许可与「发起新共途」入口。<br>**3.0 变更（`PASS3-03`）**：已建立卡片新增「去纪念册共建共同手帐」轻入口 |
| `/penpals/:counterpartId/passage`（`penpal-start-passage`） | `requiresAuth`, `mainNav` | `features/penpals/views/StartPassageView.vue` | `PageHeader`, `SectionCard`, `EmptyState`, `usePenpals` | `penpals`, `createPenpalPassageInvitation`（**3.0 改为 `POST /penpals/:counterpartId/passages`**） | 当前为有效信友发起二次续程邀请。<br>**3.0 变更（`PASS3-03`）**：升级为免邀请直开新共途页（选 `ONE_OFF/ONGOING`、可选承接历史已结束共途、可选首封明信片），提交后直接跳转新建 `/passages/:id` |

### 4.4 纪念册导航（`memories`）

| 路由路径（`name`） | 守卫 / Meta | 视图文件（`apps/web/src/`） | 核心子组件与 Composables | 调用的 API 方法 | 状态流转与交互说明 |
|---|---|---|---|---|---|
| `/memories`（`memories`） | `requiresAuth`, `mainNav` | `features/memories/views/MemoriesView.vue` | `PageHeader`, `SectionCard`, `EmptyState`, `Badge`, `Button`, `useSharedSpaces` | `diaries`, `sharedSpaces`, `notebookInvitations`, `createSharedSpace`, `acceptNotebookInvitation`, `cancelNotebookInvitation` | 纪念册三书书架入口（双城日记/私人手记/共同手帐），同时展示活跃书房与历史只读 `ENDED` 书房及书房邀请管理 |
| `/memories/notes`（`personal-notes`） | `requiresAuth`, `mainNav` | `features/memories/views/PersonalNotesView.vue` | `EmptyState`, `MemoryEditor`, `MediaRecorderControls`, `NotebookContentNode`, `NotebookEntryBody`, `usePersonalMemories`, `useAuthStore` | `personalMemories`, `createPersonalMemory`, `updatePersonalMemory`, `deletePersonalMemory`, `uploadMedia` | 私人手记列表与 Tiptap 富文本编辑器（含图片/录音上传与预览），未保存离开经 `window.confirm` 拦截 |
| `/memories/diaries/:id`（`diary-detail`） | `requiresAuth`, `mainNav` | `features/memories/views/DiaryDetailView.vue` | `PageHeader`, `SectionCard`, `EmptyState` | `diary` | 对开展示配对的两封已送达明信片（城市、寄件人、发送/送达时间与正文） |
| `/memories/notebooks/:id`（`notebook-space`） | `requiresAuth`, `mainNav` | `features/memories/views/NotebookSpaceView.vue` | `Badge`, `NotebookBindingDeck`, `NotebookChapterShelf`, `NotebookReader`, `NotebookEntryComposer`, `NotebookEntryBody`, `NotebookContentNode`, `NotebookPostcardReferenceCard`, `NotebookPrintSheet`, `useNotebookShelf`, `useNotebookEntries`, `useAuthStore` | `sharedSpace`, `notebookShelf`, `createAnnualVolume`, `notebookVolume`, `updateVolumeBinding`, `notebookChapter`, `listNotebookEntries`, `createNotebookEntry`, `updateNotebookEntry`, `publishNotebookEntry`, `withdrawNotebookEntry`, `notebookEntry`, `createNotebookSurprise`, `updateNotebookSurprise`, `notebookSurprise`, `listPostcardCandidates`, `treasurePostcard`, `confirmVolumeSeal`, `endSharedSpace`, `uploadMedia` | 全站最复杂单页：以 `?chapter=` / `?entry=` 定位章节与书页（不强制回顶）；串行加载书房→书架/年册→书页与珍藏引用；承载 3D 装帧工坊（`O-06`）、四季书封、双页阅读、书页起草/发布/撤回、隐藏附页解锁预览、单方珍藏、双人合册确认、结束书房与本地打印视图（`O-07`） |

### 4.5 非主导航、设置、通知与后台管理

| 路由路径（`name`） | 守卫 / Meta | 视图文件（`apps/web/src/`） | 核心子组件与 Composables | 调用的 API 方法 | 状态流转与交互说明 |
|---|---|---|---|---|---|
| `/auth/login`（`login`） | `guestOnly` | `features/auth/views/LoginView.vue` | `AuthPageShell`, `useAuthStore` | `login`（经 store） | 登录成功按白名单校验 `query.redirect` 跳转 |
| `/auth/register`（`register`） | `guestOnly` | `features/auth/views/RegisterView.vue` | `AuthPageShell`, `useAuthStore` | `register`（经 store） | 邮箱/密码/昵称/成年确认提交后直接签发会话并跳转 |
| `/settings`（`settings`） | `requiresAuth`, `shell` | `features/settings/views/SettingsView.vue` | `PageHeader`, `UserAvatar`, `Button`, `EncounterPreferencesForm`, `useAuthStore` | `profileMe`, `cities`, `blockedUsers`, `updateProfile`, `unblockUser`（子表单另调 `profileMe`, `cities`, `updateProfile`） | 编辑昵称/城市/接信状态并回写 `auth.setNickname()`；管理封锁列表；下方嵌入相遇偏好独立保存表单 |
| `/settings/avatar`（`avatar-customizer`） | `requiresAuth`, `shell` | `features/settings/views/AvatarCustomizerView.vue` | `PageHeader`, `UserAvatar` | `avatarCatalog`, `profileMe`, `updateProfile` | 选择白名单 SVG 部件实时预览，支持保存或恢复默认头像（`avatar: null`） |
| `/notifications`（`notifications`） | `requiresAuth`, `shell` | `features/notifications/views/NotificationsView.vue` | `PageHeader`, `SectionCard`, `EmptyState`, `Badge`, `Button`, `useNotificationStore` | `notifications`, `dismissNotification` | 游标分页读取站内通知，单条标记已处理后同步扣减 `useNotificationStore.unreadCount`。<br>**3.0 变更（`PASS3-04`）**：新增 4 类共途/信友通知文案与跳转（邀请→`/passages`、共途→`/passages/:id`、信友→`/penpals`） |
| `/admin/moderation`（`moderation`） | `requiresAuth`, `requiresAdmin`, `shell` | `features/moderation/views/ModerationView.vue` | `PageHeader`, `SectionCard`, `EmptyState` | `moderationQueue`, `decideStory` | `ADMIN` 待审故事队列，选中审查并执行 `APPROVE` / `REJECT`（经 `window.confirm`） |
| `/admin/moderation/reports`（`moderation-reports`） | `requiresAuth`, `requiresAdmin`, `shell` | `features/moderation/views/ReportsView.vue` | `PageHeader`, `SectionCard`, `EmptyState` | `moderationReports`, `reportEvidence`, `decideReport` | 切换待处理/全部举报；私人明信片举报需显式点击展开受审计证据（300 字/30 天）；裁决下架/受限/驳回 |
| `/admin/users`（`admin-users`） | `requiresAuth`, `requiresAdmin`, `shell` | `features/admin/views/AdminUsersView.vue` | `PageHeader`, `SectionCard`, `EmptyState`, `Badge`, `Button` | `adminUsers`, `updateUserRole` | 仅 `ADMIN` 可见；按昵称/ID 检索（不含邮箱），变更角色经 `window.confirm` 并落审计 |
| `/admin/role-changes`（`admin-role-changes`） | `requiresAuth`, `requiresAdmin`, `shell` | `features/admin/views/RoleChangesView.vue` | `PageHeader`, `SectionCard`, `EmptyState` | `roleChanges` | 游标分页只读查看角色变更审计记录（区分 `API` 与 `SCRIPT` 来源） |
| `/forbidden`（`forbidden`） | `shell` | `shared/views/ForbiddenView.vue` | 无 | 无 | 角色不足（非 `ADMIN`）守卫拦截落点 |
| `/:pathMatch(.*)*`（`not-found`） | 无 | `shared/views/NotFoundView.vue` | 无 | 无 | 未知路径兜底页 |

---

## 5. 初步优化建议（按优先级排序）

以下建议均基于对当前源码的直接静态审计与调用链核对得出（未在生产高负载下压测），按影响面与紧急程度分为 **P0 / P1 / P2**。

### P0 · 正确性断层与主线程阻塞隐患

1. **Worker 双城日记扫描存在 50 条截断饥饿缺陷**
   - **代码位置**：[postcard.repository.ts](../apps/api/src/modules/postcard/repositories/postcard.repository.ts#L101-L107)、[postcard-reader.service.ts](../apps/api/src/modules/postcard/postcard-reader.service.ts#L132-L158)、[memory.service.ts](../apps/api/src/modules/memory/memory.service.ts#L222-L253)
   - **现状与风险**：`PostcardRepository.listDeliveredReplies(50)` 按 `deliveredAt ASC, id ASC` 固定取全库最早的 50 条已送达回信，未过滤已生成 `diary_pages` 的记录；`MemoryService.generateDueDiaries()` 拿到这 50 条后再在内存中剔除已存在的 `right.id`。一旦数据库累计超过 50 条已成页的回信，该查询每次都会返回同一批最早的 50 条旧记录，导致第 51 条及之后的双城日记永远不会被 Worker 生成。
   - **改进方向**：在 `PASS3-02` 重构双城日记配对逻辑时一并修复——改为由 `deliverDue()` 返回本批新送达的 `postcardId` / `passageId` 作为优先队列，辅以按 `deliveredAt DESC` 时间窗口或 `NOT EXISTS (diary_pages)` 的兜底补扫，消除硬上限饥饿。

2. **媒体上传与字节读取同步阻塞 Node.js 事件循环**
   - **代码位置**：[media-processing.ts](../apps/api/src/common/media-processing.ts#L35-L156)、[media.service.ts](../apps/api/src/modules/media/media.service.ts#L163-L234) & [L430-L435](../apps/api/src/modules/media/media.service.ts#L430-L435)
   - **现状与风险**：`persistUpload()` 在 HTTP 请求线程内同步调用 `writeFileSync` 与 `execFileSync`（包含每次上传重复探测 `ffmpeg -version` / `ffprobe -version`、生成缩略图、转码音频、探测时长），`readBytes()` 也同步调用 `readFileSync`。尽管有 `MediaUploadGate` 限制在途数为 4，但同步子进程与同步磁盘读写仍会在处理耗时期间卡死整个 API 进程的所有并发请求。
   - **改进方向**：将 `execFileSync` 改为异步 `promisify(execFile)`，启动时缓存 `resolveMediaTools()` 结果；文件读写改为 `fs/promises` 或流式响应（`createReadStream`）；上线对象存储前可进一步将重转码下沉至 Worker 异步状态机。

3. **进程内限流与单实例 Worker 轮询架构限制**
   - **代码位置**：[auth-rate-limiter.ts](../apps/api/src/modules/auth/rate-limit/auth-rate-limiter.ts)、[worker/main.ts](../apps/api/src/worker/main.ts#L29-L93)、[postcard.repository.ts](../apps/api/src/modules/postcard/repositories/postcard.repository.ts#L379-L403)
   - **现状与风险**：认证限流使用进程内 `Map`，无法跨副本共享；Worker 每 60s 无条件对全表 `postcards` 执行 `GROUP BY passage_id HAVING COUNT(DISTINCT sender_id) >= 2` 与多路窗口扫描，空闲期仍有持续全扫描开销，且 `tasks/current.md` §6.3 已记录 `notifications.spec.ts` 存在时钟/同步偶发竞态。
   - **改进方向**：将无新投递时的派生扫描拆分为低频补偿节拍（或仅在 `delivered > 0` 时即时触发）；按 `PASS3-01` 计划将本批新送达 `passageId` 并入对账集避免 `LIMIT 50` 饥饿；多副本部署时为限流接入共享存储并确保反向代理可信 IP 链。

---

### P1 · 后端查询放大（N+1 / 全表加载）与前端请求瀑布 / 体积压力

4. **多处后端读接口存在 N+1 查询或全量内存过滤**
   - **代码位置与实证**：
     - [memory.service.ts](../apps/api/src/modules/memory/memory.service.ts#L154-L169) & [L186-L207](../apps/api/src/modules/memory/memory.service.ts#L186-L207)：`listDiaries()` 在 `for` 循环中逐页串行调 `postcards.readDeliveredPair()`（每次 2 条信 + 账号 + 城市查询）；`getDiary()` / `canReadDiary()` 调用 `passages.listParticipantContexts(userId)` 拉取用户全部共途仅检查单条 `passageId`。
     - [annual-volume.service.ts](../apps/api/src/modules/notebook/annual-volume.service.ts#L57) & [L104-L113](../apps/api/src/modules/notebook/annual-volume.service.ts#L104-L113)：`shelf()` 逐本年册发 `countPublished()`；`detail()` 额外对 4 个章节 + 整本各发 1 次 COUNT（共 5 次）。
     - [report.service.ts](../apps/api/src/modules/safety/report.service.ts#L216-L218) & [L380-L400](../apps/api/src/modules/safety/report.service.ts#L380-L400)：举报列表对每条记录逐一查询对应故事或明信片状态。
     - [shared-space.service.ts](../apps/api/src/modules/notebook/shared-space.service.ts#L50-L59)：`list()` 串行逐间书房查成员与封锁。
     - [encounter.service.ts](../apps/api/src/modules/encounter/encounter.service.ts#L62) & [L101](../apps/api/src/modules/encounter/encounter.service.ts#L101)：`getDaily()` 全量拉取 `listEncounterCandidates()` 入内存过滤，`createInvitation()` 再次触发完整 `getDaily()`。
     - [notebook-entry.service.ts](../apps/api/src/modules/notebook/notebook-entry.service.ts#L114-L163)：`list()` 一次返回整本年册全部条目的完整 `contentJson` 与 `body`，无分页（条目增多后响应体和序列化开销线性放大）。
     - [postcard.service.ts](../apps/api/src/modules/postcard/postcard.service.ts#L534-L550)：`getPostcard()` 分两次查收发者 `accounts.findPublicByIds`，随后又调用 `profiles.findMailProfiles`（内部重复查同一对用户）。
   - **改进方向**：在对应 Reader/Repository 增加批量读取方法（如 `readDeliveredPairs(ids)`、`countPublishedByChapter(volumeId)`、`findParticipantContext(passageId, userId)`、批量查故事/明信片摘要）；相遇推荐将基础过滤条件（城市、性别/年龄范围、`OPEN`）下推至数据库查询；年册书页接口规划按章节或游标分段。

5. **前端多处存在串行请求瀑布流与重复无缓存请求**
   - **代码位置与实证**：
     - [NotebookSpaceView.vue](../apps/web/src/features/memories/views/NotebookSpaceView.vue#L412-L421)：挂载按 `sharedSpace → notebookShelf → (createAnnualVolume → notebookShelf) → notebookVolume → listNotebookEntries → notebookChapter` 串行 4–6 轮请求；至少 `sharedSpace` 与 `notebookShelf` 可并行，且 `notebookVolume` 已含 4 章摘要，非必要时可免除末步 `openChapter`。
     - [SettingsView.vue](../apps/web/src/features/settings/views/SettingsView.vue#L61-L65) + [EncounterPreferencesForm.vue](../apps/web/src/features/settings/components/EncounterPreferencesForm.vue#L131)：同一设置页挂载时重复发 2 次 `api.profileMe()` 和 2 次 `api.cities()`；且 `api.cities()` 静态目录在 5 个页面各自重复请求。
     - [PostOfficeView.vue](../apps/web/src/features/post-office/views/PostOfficeView.vue#L55-L73)：首屏 `postOfficeSummary()` 后额外请求 `api.postcardDetail(id)` 仅取起止城市与时间画邮路（丢弃正文却触发后端完整详情与回信检查），可在 `PostOfficeSummaryDto.inTransit` 直接补充起止城市与 `sentAt` 元数据（需同步契约）。
     - [AppHeader.vue](../apps/web/src/app/components/AppHeader.vue#L33-L38)：监听 `route.fullPath` 导致书册切 `?chapter=` / `?entry=`、`StoryWindow` 切 `?seen=` 等纯 query 变更也触发 `GET /notifications/unread-count`；可改为按 `route.path` 或增加短时节流（如 10–15s）。
     - [PassageDetailView.vue](../apps/web/src/features/passages/views/PassageDetailView.vue#L227-L232)（含子组件共 6 个并发请求）与 [PostcardDetailView.vue](../apps/web/src/features/post-office/views/PostcardDetailView.vue#L133)：为判断单个对方是否被封锁或是否为信友，每次全量拉取 `blockedUsers()` 与 `penpals()`。
     - [ComposeView.vue](../apps/web/src/features/post-office/views/ComposeView.vue#L131-L158)：`draft → replyTarget → passage → recipients` 4 步串行；`passageDetail` 与 `postcardRecipients(boundPassageId)` 可并行。
     - [StoryWindow.vue](../apps/web/src/features/literature/components/StoryWindow.vue#L92-L109) & [L241-L249](../apps/web/src/features/literature/components/StoryWindow.vue#L241-L249)：按多 topic 扇出请求后再逐条 `storyDetail` 验活，且每次浏览器 `focus` / `visibilitychange` 均触发重验（缺少冷却节流）。

6. **前端产物体积余量极紧，直接制约共途 3.0 交付空间**
   - **代码位置**：[check-web-bundle.mjs](../scripts/check-web-bundle.mjs#L32-L36)、[shared/styles/index.css](../apps/web/src/shared/styles/index.css)
   - **现状与风险**：当前预算 `entry 160 / JS 820 / CSS 120 KB`，工作区实测已达 `133.9 / 811.0 / 116.4 KB`（JS 余 **9.0 KB**、CSS 余 **3.6 KB**）。除 Tiptap 分片外，6 个业务域全局样式文件（`shared/styles/features/*.css`，共 410 行）均随主入口全量加载，且大量新老组件同时混用全局类与冗长 scoped CSS。
   - **改进方向**：在推进 `PASS3-01`～`04` 期间严格复用现有 Tailwind 工具类与全局类，避免新增大段 scoped CSS；评估将仅在单页或双页使用的 `features/*.css` 收敛或随 Tailwind 迁移消解，同时为 Tiptap 编辑器抽离独立动态分片（仅打开编辑器时加载，而非进入书房即加载）。

---

### P2 · 模块耦合治理、重复代码收敛与前端交互/组件升级

7. **巨型 SFC 视图与后端 Service 职责过重，可维护性下降**
   - **代码位置**：
     - 前端：`NotebookSpaceView.vue`（806 行，集成了书房状态、年册切换、装帧保存、珍藏、合册、撤回、结束书房与编排逻辑）、`NotebookBindingDeck.vue`（796 行）、`NotebookEntryComposer.vue`（726 行）、`PostcardDetailView.vue`（642 行）、`NotebookReader.vue`（627 行）、`PassageDetailView.vue`（619 行）、`ComposeView.vue`（557 行）、`StoryWindow.vue`（550 行）。
     - 后端：`PostcardService`（766 行，混杂草稿 CRUD、收件人筛选、寄送编排、通信档案、详情可见性与回信资格）、`PassageInvitationService`（486 行）。
   - **改进方向**：将 `NotebookSpaceView` 中的「珍藏明信片」「双人合册与结束书房」「装帧工坊保存」抽离为独立子组件或 composable（如 `useVolumeSealing`、`usePostcardTreasure`）；后端可按读/写职责将 `PostcardService` 拆为草稿服务、投递发送服务与通信档案/详情读服务（保持 `PostcardModule` 外部导出不变）。

8. **前端公共横切逻辑重复与 UI 原语迁移不完全**
   - **代码位置与实证**：
     - **401 会话过期处理分散**：`handleUnauthorized()` 在 [NotificationsView.vue](../apps/web/src/features/notifications/views/NotificationsView.vue#L30)、[ArchiveView.vue](../apps/web/src/features/post-office/views/ArchiveView.vue#L56)、[ComposeView.vue](../apps/web/src/features/post-office/views/ComposeView.vue#L97)、[SettingsView.vue](../apps/web/src/features/settings/views/SettingsView.vue#L49) 四处重复实现，其余页面缺少统一 401 清理与重定向，建议收敛为 `shared/api` 或 `useAuthStore` 级 401 响应钩子。
     - **确认交互形态割裂**：6 个视图（`AdminUsersView`、`MyStoriesView`、`PersonalNotesView`、`ModerationView`、`ReportsView`、`ComposeView`）使用浏览器原生阻塞式 `window.confirm()`，另有 3 个视图手写内联 `.send-confirm` 区块。项目已引入 `reka-ui`，建议沉淀统一的无障碍 `ConfirmDialog` 或可复用内联确认原语（同时满足共途 3.0「提前结束」与既有删改确认需求）。
     - **新旧样式体系并存**：Tailwind v4 + `shadcn-vue`（`Button` / `Badge`）目前仅接入 12 个文件，仍有 36+ 组件/视图使用旧 `.button` / `.section-card` / `.form-field` 类名，可按既定 `UI-TW` 节奏逐步补齐 `Input` / `Dialog` / `Drawer` 原语并下线冗余旧类。

9. **遗留未引用组件、原型目录与日志/文档漂移清理**
   - **代码位置与实证**：
     - **未被引用的邮局旧组件**：`apps/web/src/features/post-office/components/` 下的 `PostOfficeAside.vue`、`PostageCollection.vue`、`PostalSummary.vue`、`ReceptionStatus.vue`、`WritingPrompt.vue`、`PanelSection.vue` 已无任何生产视图引用（仅 `apps/web/tests/post-office-aside.spec.ts` 引用）；同目录的 `prototype/` 静态原型仍留在源码树内。
     - **日志格式双轨**：[auth.service.ts](../apps/api/src/modules/auth/auth.service.ts#L23)、[report.service.ts](../apps/api/src/modules/safety/report.service.ts#L51)、[story.service.ts](../apps/api/src/modules/story/story.service.ts#L46) 使用 NestJS 默认 `new Logger(...)` 而非全局 `JsonLogger`，应统一走结构化 `JsonLogger` 便于日志脱敏与 `requestId` 检索。
     - **文档数值微漂移**：工作区已落地 41 条迁移（新增 `20261130010000_add_volume_binding_customization`）、92 条 OpenAPI 路径（108 个操作）及 120 KB CSS 预算，后续在正式提交时应同步更新 `docs/architecture.md` 与 `AGENTS.md` 中的静态数字摘要。

# Somewhere · 工程架构（当前架构）

状态：**当前架构 + TASK-001～TASK-027、邮局重建与通信档案、世界来信 V1.0、定制头像、相遇推荐与共途 2.0 已落地并综合验收的功能切片**。`apps/web`、`apps/api`、`packages/api-client`、`users`/`sessions`/`cities`/`profiles`/`postcard_drafts`/`postcards`/`stories`/`story_review_actions`/`passages`/`passage_participants`/`passage_events`/`passage_invitations`/`user_blocks`/`penpal_consents`/`personal_memories`/`diary_pages`/`reports`/`report_evidence`/`evidence_access_log`/`notifications`/`role_changes`/`encounter_preferences`/`encounter_views`/`literary_*`、认证 API、城市目录、最小资料、邮局三栏、明信片草稿/发送/Worker 投递、城市故事草稿/提交/管理员审核/公开故事站、世界记忆地图业务入口、共途状态与邮局通信许可接入、最小封锁、双向信友、个人记忆、双城日记、故事来源共途邀请与接受、双方送达后的自动完成判定、从上一程续程并创建新 Passage ID、从有效信友发起新共途、公开故事举报与 ADMIN 驳回/下架、明信片送达站内通知与未读红点、`ADMIN` 用户与角色管理、`role_changes` 审计与后台页面、审核结论通知与 7 天补发、登录顶替旧会话后的账号安全通知、收件人举报私人明信片与 300 字证据快照（30 天、读取审计）及 `RESTRICT_POSTCARD` 处置已完成；共同手帐、日记/共途举报、用户级 `RESTRICT` 与完整安全处置仍是设计，仓库中不存在对应业务实现；原规划的 `CURATOR` 已于 2026-11-05 从角色模型移除。TASK-012（共途回信）、TASK-013（双城日记）、TASK-014（共途邀请）、TASK-015（自动完成）、TASK-016（续程）、TASK-017（信友发起新共途）、TASK-018（公开故事举报）、TASK-019（送达通知）、TASK-020（`MODERATOR` 最小切片）、TASK-021（`ADMIN` 用户与角色管理）、TASK-022（审核结论通知）、TASK-023（账号安全通知）、TASK-024（Web 失败恢复与体积门禁）、TASK-025（私人明信片举报与受限处置）、TASK-026（样式分层与护栏）与 TASK-027（单组件样式 scoped 化）均已实现并验收。技术栈以本科毕设、Web 优先、单人可持续维护为原则。此后按任务时序追加：邮局体验重建与通信档案（PO-UX-01～12、PO-ARCH-01～02）、世界来信 V1.0（TASK-LIT-00～08）、定制头像（TASK-AVATAR）、相遇推荐（TASK-ENCOUNTER）与共途 2.0 只读旅程（PASS2-01～08）；新增 `JourneyModule`，未新增数据表。本文是架构约束，不是地图视觉实现说明。

## 0. 当前实现与发布状态（2026-11-13）

- 既有核心链路：认证、资料、邮局、故事、地图、共途、信友、记忆、通知、审核与安全处置的已实现切片维持原约束；本文后续章节按任务时序保留历史说明。
- 邮局重建与通信档案：PO-UX-01～12 把邮局首页、写作页、阅读页、在途视角与视觉层重做，PO-ARCH-01/02 增加只读 `GET /postcards/archive`、两条 keyset 索引与 `/post-office/archive` 页面。详见 §13.29。
- 世界来信：`TASK-LIT-00`、`TASK-LIT-SRC`、`TASK-LIT-01～08` 的代码与自动化验收已完成，包含领域契约、候选整理、人工审批/撤回、公开查询、半小时同步、每日轮换、文学前端与故事窗。
- 共途 2.0：PASS2-01～08 新增只读 `JourneyModule`（`/passages/:id/journey|timeline|lineage` 与批量 `/journeys`）、旅程首页、双邮戳、时间轴、完成票根与续程序列；邀请读取新增 `state=PENDING|CLOSED` 与 `InvitationDto.passageId`。未新增数据表。详见 §13.30。
- 最终门禁：PASS2-08（2026-11-13）`pnpm verify` 11/11、E2E 62/62、契约 69 条路径、集成 32 文件 / 334 用例、Prisma 30 条业务迁移且无漂移；`pnpm test:visual` 本轮未执行（视觉基线不含共途）。详见 `docs/testing.md` §63 与 `tasks/current.md` §31。
- 文档位置：文学专题说明已从 `docs/literature-*.md` 归档到 `tasks/archive/literature-*.md`；当前权威状态以 `specs/17-world-literature.md`、`specs/19-passages-2.md`、`docs/architecture.md`、`docs/testing.md` 与 `tasks/current.md` 为准。
- 发布状态：世界来信 **NOT READY**。`content/literature/` 只有虚构示例与空 `review/`，没有真实 `approvals.json`、`approved/`、`rights/` 或人类正式批准记录；功能验收通过不等于真实文学内容已获授权。
- 当前边界：单实例 Worker；CSS 预算 80 KB（PASS2-08 实测 72.8 KB）；公开 API 未接 CDN；故事窗只消费公开 Story API，不复制故事可见性规则。
- 定制头像：`TASK-AVATAR` 已实现 specs/18-encounters.md 任务 A（程序化 SVG 部件拼装、`profiles.avatar` 组合存储、`GET /avatar/catalog`、共享 `UserAvatar` 组件、定制器 `/settings/avatar`、故事/共途/信友/明信片/档案展示点传播）。详见 §13.27。
- 相遇推荐：`TASK-ENCOUNTER` 已实现 specs/18-encounters.md 任务 B（Profile 偏好扩展、`encounter_preferences`/`encounter_views`、EncounterModule 每日确定性推荐、邀请第四来源 ENCOUNTER、发现「相遇」子栏目与设置偏好区块）。详见 §13.28。

## 1. 架构目标与优先级

1. 首先支持可验证的完整链路：注册 / 登录 → 发现已审核故事 → 写明信片 → 按距离到达 → 共途 → 私有记忆。
2. 防止 AI 在不同功能中重复造轮子，统一身份、审核、投递、关系和权限边界。
3. 同一代码仓库可在本机、CI 和演示环境重复启动；允许以后升级，不提前微服务化。
4. 当业务逻辑与动画表现冲突时，业务权限和送达规则优先。

## 2. 技术选型（实施前固定具体版本）

| 层 | 建议 | 约束 |
|---|---|---|
| Web | Vue 3 + TypeScript strict + Vite | 组合式 API；组件不计算业务权限 |
| 路由和状态 | Vue Router + Pinia | Pinia 只保存会话 / UI 状态；服务端数据由 API 获取 |
| API | NestJS + REST + OpenAPI | DTO 统一校验，带版本前缀 `/api/v1` |
| 数据访问 | Prisma + PostgreSQL | 迁移可追溯；业务写入通过仓储或服务边界 |
| Worker | NestJS 同仓库独立进程 | 复用领域服务，数据库持久化，到期投递 |
| 单元测试 | Vitest | 业务规则纯函数优先 |
| API 集成 | NestJS 测试应用 + HTTP 客户端 + 专用 PostgreSQL | 不用内存假 DB 代替关键事务 |
| 端到端 | Playwright | 独立进程、真实 HTTP / 浏览器 |
| CI | GitHub Actions 或等价流水线（后续实现） | 先可本地运行，再迁移 CI |
| 日志 | JSON 结构化日志（含 requestId） | 禁止记录信件正文、密码、完整 Cookie |

不引入额外消息队列、微服务、复杂推荐 AI 或付费地图服务作为 P0 依赖。实际创建 `package.json` 时写入固定版本并提交 lockfile，不在文档中猜测库的具体最新版本。

## 3. 单仓目录

```text
somewhere/
├── AGENTS.md
├── docs/
│   ├── architecture.md
│   └── testing.md
├── specs/
│   └── *.md
├── tasks/
│   └── current.md
├── apps/
│   ├── web/
│   │   ├── src/app/               # 路由、入口、全局依赖
│   │   ├── src/features/          # 按邮局/发现/共途/纪念册划分
│   │   ├── src/shared/            # 通用 UI、API client、工具
│   │   └── tests/                 # 组件测试
│   └── api/
│       ├── src/modules/           # 领域模块（详见第 4 节）
│       ├── src/common/            # 守卫、过滤器、日志、异常
│       ├── src/worker/            # 送达处理入口
│       ├── prisma/                # schema、迁移、seed
│       └── test/                  # HTTP / DB 集成测试
├── packages/
│   └── api-client/                # 从 OpenAPI 自动生成的客户端类型
├── tests/
│   ├── e2e/                       # 黑盒浏览器测试
│   ├── contract/                  # 契约检查
│   └── architecture/              # 依赖边界检查
├── infra/                         # 开发 / 测试环境配置
└── artifacts/verification/        # 忽略 Git 的实际检查证据
```

**目录是未来目标**；TASK-001 已创建 `apps/web`、`apps/api`、`packages/api-client`、`tests/{e2e,contract,architecture,smoke}`、`infra/postgres` 与 `scripts/verify.mjs`；TASK-003 新增 `modules/profile`；TASK-004 新增 `modules/postcard`、`modules/delivery`、`src/worker` 与 `src/tools/run-delivery-once.ts`；TASK-005 新增 `modules/story` 与 Web `features/moderation`；TASK-006 新增 `modules/discovery`；TASK-007 新增 `modules/passage`；TASK-009 新增 `modules/safety`；TASK-010 新增 `modules/penpal` 与 Web `features/penpals`；TASK-011 新增 `modules/memory` 并启用 Web `features/memories` 的个人记忆区域；TASK-014 在既有 `modules/passage` 内新增邀请表、邀请 Controller / Repository / Service，并在 Web `features/passages` 增加邀请页与共途邀请区域，未新建模块。TASK-019 新增 `modules/notification`（送达通知）与 Web `features/notifications`。`src/modules` 中除 `auth`/`health`/`profile`/`encounter`/`postcard`/`delivery`/`story`/`discovery`/`literature`/`passage`/`journey`/`safety`/`penpal`/`memory`/`notification` 之外的领域模块仍不存在，不得把目录图当成已实现功能。TASK-LIT-01 新增 `modules/literature`（仅领域契约与数据模型，无 Controller / Worker）；TASK-LIT-SRC 在 `modules/literature/source` 新增本地候选整理器与 `src/tools/curate-literature.ts`（只写 `content/literature/review/`，不接数据库）；TASK-LIT-02 在 `modules/literature/approval` 新增人工审批/撤回编排，并由 `src/tools/literature-admin.ts` 提供 `check / approve / withdraw`；TASK-LIT-03 新增公开只读 `LiteraturePublicController`、服务与仓储（`/api/v1/literature`），不提供写接口；TASK-LIT-04 新增 `modules/literature/sync` 与 `src/tools/sync-literature.ts`，由 Worker 每半小时触发；TASK-LIT-05 新增 `LiteratureRotationService` 与 `GET /literature/issues/*`，由 Worker 在同步后确保当日期刊；TASK-LIT-06 新增 Web `features/literature` 与 `/discover/literature` 系列路由，Discover 分栏移到 `shared/ui/DiscoverNav.vue`；TASK-LIT-07 在阅读页新增 `StoryWindow`，只通过公开 Story API 读取相关城市故事，无后端改动。

PASS2 的实际安排：邀请读取新增 `state=PENDING|CLOSED`（`CLOSED` 返回最近 30 天已结束的邀请）与 `InvitationDto.passageId`；新增只读 `modules/journey`，提供 `GET /passages/:id/journey`、`GET /passages/:id/timeline`、`GET /passages/:id/lineage` 与批量 `GET /journeys?passageIds=`，不新增数据表、不写任何状态。该模块只依赖 `PassageReader`、`PostcardReader` 与 `MemoryReader`（日记可读性），投递四态判定放在 `journey/domain/delivery-progress.ts`；因为 Journey 只读别家、尚无别家读它，跨模块白名单新增 `memory-reader.service`：旅程只通过它询问「这一页双城日记对当前用户是否可读」，拿不到正文，避免把「尚未生成」和「无权」混成一个 404。PASS2-08 最终只读呈现为：`GET /passages/:id/journey`（双邮戳、`canSend`、`diaryAvailability`、票根）、`GET /passages/:id/timeline`、`GET /passages/:id/lineage`，以及为首页批量查询新增的 `GET /journeys?passageIds=`；`diaryAvailability` 取 `READY / PENDING / NO_ACCESS`，服务端给出 `asOf`，客户端不用本机时间推断进度。

## 4. 后端模块与依赖边界

| 模块 | 唯一职责 | 公开给其他模块的服务 |
|---|---|---|
| AuthModule | 注册、登录、会话、身份和角色 | `SessionGuard`, `SessionService`, `AccountService`；`RoleService`（TASK-021）负责用户查找、角色变更与 `role_changes` 审计 |
| ProfileModule | 昵称、城市、接信状态、定制头像组合与部件目录、相遇偏好 | `CityService`, `ProfileReader`（含 `findResolvedAvatars`、`listEncounterCandidates`、`findEncounterProfile`） |
| EncounterModule | 相遇推荐（发现域）：候选池硬过滤 + 每日确定性选择 + 展示记录；相遇邀请入口 | 只读 `ProfileReader`/`BlockPolicy`/`PassageReader`；调用 `PassageInvitationService.createEncounter`；不反向被 Passage 依赖 |
| PostcardModule | 草稿、发送、在途、收信、通信档案、投递状态；回信引用；投递后触发共途完成对账 | `PostcardService`, `PostcardDeliveryService`, `PostcardReader`（只读窄接口，供 Memory/Journey 读取已送达内容，不暴露正文给非参与者） |
| DeliveryModule | 距离与延迟纯策略 | `DeliveryPolicy` |
| StoryModule | 城市故事、审核状态与故事级邀请开关 | `ApprovedStoryReader`（公开故事与邀请目标窄读取）、`StoryReviewReader`（审核结论所需的最小字段） |
| DiscoveryModule | 发现入口、主题筛选、世界记忆地图城市聚合 | 组合 `ApprovedStoryReader` + `CityService`；只读；不复制故事表、不新增可见性条件 |
| LiteratureModule | 世界来信领域契约、不可变版本、人工审批、公开资格与 UTC 期刊模型；本地候选整理（TXT/HTML/EPUB → review/ 候选稿）；人类触发的批准/撤回；公开档案、详情、期刊与日历读取；每半小时增量同步；确定性每日轮换 | TASK-LIT-01 导出 `LiteraryWorkRepository`（只创建版本、切换当前指针）；TASK-LIT-SRC 的 `literature/source` 只读写本地文件；TASK-LIT-02 导出 `LiteratureAdminRepository`（版本/审批/公开资格/审计事务），CLI 只在人类 `--by + --confirm` 下调用；TASK-LIT-03 导出 `LiteraturePublicRepository` 并只挂 `GET /literature` 与 `GET /literature/{workId}`；TASK-LIT-04 导出 `LiteratureSyncService`（文件 → 不可变版本的增量事务）；TASK-LIT-05 导出 `LiteratureRotationService`（Worker 唯一写入口）与期刊只读 API |
| PassageModule | 共途经历状态、参与者、停泊 / 恢复、故事来源邀请、续程与新 Passage ID、投递后自动完成 | `PassagePolicy`, `PassageReader`, `PassageCompletionService`, `PassageInvitationService`（供信友入口创建邀请）；邀请与续程 HTTP 由同模块 `InvitationsController` / `PassagesController` 提供 |
| JourneyModule | 共途的只读旅程呈现：双邮戳投递进度、关键事件时间轴、续程 lineage 与完成票根（PASS2-01～08） | `JourneyService` 只依赖 `PassageReader` / `PostcardReader` / `MemoryReader`；不持有表、不写状态；HTTP 仅 `GET /passages/:id/{journey,timeline,lineage}` 与 `GET /journeys` |
| PenpalModule | 双向信友授权；信友发起新共途入口 | `PenpalPolicy`, `PenpalReader`；PAS-06 HTTP 入口由同模块 `PenpalsController` 提供 |
| MemoryModule | 个人记忆 CRUD；双城日记生成 / 读取（已实现）；共同手帐 P1 | 导出 `MemoryService`（Worker 生成用）；单向依赖 `PostcardModule.PostcardReader` 与 `PassageModule.PassageReader`；`MemoryReader` / `MemoryPolicy` 仍规划 |
| RelayModule | 善意接力（P1） | 接力匿名聚合查询 |
| SafetyModule | 封锁、公开故事举报、私人明信片举报与证据审计（日记/共途举报、用户级 `RESTRICT`、通用处置仍规划） | `BlockPolicy`；举报仓储/服务内部使用；单向依赖 `StoryModule.ApprovedStoryReader`、`StoryModule.StoryService`、`PostcardModule.PostcardSafetyReader` 与 `NotificationWriter` |
| NotificationModule | 送达与审核结论站内通知、未读数与标记已处理（通知偏好仍规划） | `NotificationService`；单向依赖 `PostcardModule.PostcardReader`、`StoryModule.StoryReviewReader` 与独立 Writer，不反向依赖 |
| NotificationWriterModule | 跨模块幂等写入站内通知 | `NotificationWriter`；只依赖 Prisma，不依赖 Story/Postcard/Passage，避免 `Story ⇄ Notification` 循环 |

依赖方向：`HTTP Controller → Application Service → Domain Policy → Repository / DB`。跨模块只能依赖对方导出的 `Reader/Policy/Service` 接口；**禁止**在另一模块中直接导入其 Prisma 表访问实现。领域策略只接受输入数据，不依赖 NestJS、Vue 或数据库。

TASK-005 的实际安排：城市故事的状态、审核决定与审核审计同属 `StoryModule`，由该模块提供最小审核接口；这样状态更新和审计写入保持同一事务。通用 `SafetyModule` 的举报、封锁与跨内容处置仍待后续任务，不在 TASK-005 中提前实现。

TASK-006 的实际安排：世界记忆地图的城市聚合放在新的 `DiscoveryModule`，它单向依赖 `ProfileModule.CityService` 与 `StoryModule.ApprovedStoryReader`，只做组合与映射，不持有任何表。**没有**在 `ProfileModule` 的 `/cities` 上增加 `hasPublicStories`，也没有新增 `/cities/:id/stories` 别名，因为前者会形成 `ProfileModule ⇄ StoryModule` 循环依赖，后者会制造第二套公开查询。公开谓词统一由 `story/domain/story-visibility.ts` 定义。

TASK-LIT-01 的实际安排：世界来信是独立领域，不依赖 Story / Postcard / Passage / Memory 的任何表。四类事实分开建模——人工审批（`literary_approvals`）、文件同步（`literary_versions` + `literature_sync_records`）、公开资格（`literary_public_grants`）、当日期刊（`literary_daily_issues` + `literary_daily_issue_revisions`）。版本正文不可更新由数据库触发器兜底；审批哈希、公开资格作品与期刊当前修订的关系同样由触发器校验。本任务不提供公开接口，`ApprovedStoryReader` 仍是故事可见性的唯一入口。

TASK-LIT-SRC 的实际安排：本地候选整理器放在 `modules/literature/source/`，通过 `src/tools/curate-literature.ts` 以命令行运行。它只读取 `incoming/`（或 `--root` 内任意相对路径），只写 `review/`；不导入 `PrismaService`，不读取 `approvals.json`、`rights/`、`approved/`，也不调用审批命令。候选 Markdown 生成后立即用 `parseLiteratureDocument` 自校验，正文与提取结果再做段落对照；任何不一致都拒绝写出。

TASK-LIT-02 的实际安排：人工审批/撤回编排在 `modules/literature/approval/`，CLI 为 `src/tools/literature-admin.ts`。批准顺序是“暂存文件 → 数据库事务 → 原子发布 `approved/` → 原子写 `approvals.json`”；撤回顺序是“数据库撤销公开资格 → 归档本地文件 → 追加审批清单”。数据库事务同时写 `literature_audit_records`（只追加触发器兜底），并把当期期刊引用改为 `WITHDRAW` 修订。工具要求人类 `--by` 与 `--confirm`，拒绝 AI 署名；数据库失败时不报告撤回成功，也不移动本地文件。

TASK-LIT-03 的实际安排：公开读取放在同一 `LiteratureModule`，Controller 只提供 `GET /api/v1/literature` 与 `GET /api/v1/literature/{workId}`。公开唯一谓词集中在 `domain/literature-visibility.ts`（未见撤销且未过期）；仓储按 `grantedAt DESC, versionId DESC` 做游标分页，列表 select 不含正文。详情只按 `workId` 查找当前有效公开版本，不提供版本参数；未批准、未发布、撤回、过期与不存在统一 404。两个端点都输出 `Cache-Control: no-store`，服务端不缓存，撤回事务提交后下一次请求立即 404。

TASK-LIT-04 的实际安排：同步服务在 `modules/literature/sync/`，Worker 用独立定时链（启动立即一次 + UTC 00/30），与明信片 `setInterval` 互不影响；同一进程用 `running` 防重叠，不引入 Redis/队列/分布式锁。同步只读 `approved/*.md` 与 `approvals.json`，写入前重新校验审批清单，事务内创建不可变版本并对齐审批/公开资格/当前指针；已存在版本只补全状态。目录、清单或文件异常只写同步记录，不触发撤回；同步不修改 `literary_daily_issues`。

TASK-LIT-05 的实际安排：`LiteratureRotationService` 是期刊唯一写入口，Worker 在每次同步后调用 `ensureCurrentIssue`。当前日期没有期刊时按确定性规则选一个版本并创建 `SELECT` 修订；已有有效期刊则原样返回。当前版本失权/撤回时尝试合法替补并追加 `REPLACE`，无替补则追加一次 `WITHDRAW`。公开 Controller 只读 `literary_daily_issues` 与当前修订，未来日期 404，日历对未来日期返回 `FUTURE`；所有期刊 DTO 不含正文。冷却天数由 `LITERATURE_ROTATION_COOLDOWN_DAYS` 配置，默认 30。

TASK-LIT-07 的实际安排：故事窗是纯 Web 组合，放在 `features/literature/story-window` 与 `StoryWindow.vue`，不导入 StoryModule 或 Prisma。心境到 `topicTags` 的映射固定在 `mood-topics.ts`，通过现有 `GET /api/v1/stories?topic=` 逐个主题取公开列表，再去重、排序、按会话已看 ID 选择。预览前再调 `GET /api/v1/stories/{id}` 复核当前公开资格；失效则清除预览。异步请求用递增序号丢弃旧响应；窗口状态与已选故事放在阅读页 URL 查询参数中，返回时重新校验。未新增 API、表或可见性规则，共途邀请仍只存在于原故事详情页。

TASK-007 的实际安排：`PassageModule` 拥有 `passages`、`passage_participants`、`passage_events`，单向依赖 `AuthModule.SessionGuard` 与 `ProfileModule.ProfileReader`（只取对方昵称与城市名）；领域状态机与 `canSend` 是 `domain/` 下的纯函数，`PassagePolicy` 只是可注入包装，尚未被其他模块消费。**没有**提供 `POST /passages`：在邀请 / 接受流程实现前，公开创建接口会让一方替另一方表达同意。邮局尚未绑定 `passage_id`，因此停泊规则目前通过响应中的 `permissions.canSend` 对外可验证，TASK-008 再接入发送事务。

TASK-009 的实际安排：新增 `SafetyModule`，拥有 `user_blocks` 与 `BlockRepository`，导出 `BlockPolicy`；`PostcardModule` 与 `PassageModule` 单向依赖 `SafetyModule`，不访问封锁表。`BlockPolicy` 只返回“是否可联系”，不暴露封锁方向或原因。`PassageService` 在 `canSend` 上叠加封锁，`PostcardService` 在收件人、草稿与发送前检查封锁；`PassageSummaryDto.counterpart` 增加 `id` 供 Web 封锁入口使用。举报、完整处置与 `RESTRICT` 仍不在本任务。

TASK-010 的实际安排：新增 `PenpalModule`，拥有 `penpal_consents`、`PenpalRepository`、`PenpalService`，导出 `PenpalPolicy` 与 `PenpalReader`。`PenpalModule` 单向依赖 `AuthModule`、`ProfileModule`、`PassageModule`（新增 `PassageReader.hasCompletedPassageWith`）与 `SafetyModule`；`PostcardModule` 依赖 `PenpalReader`，把有效信友合并进既有收件人解析层。**规则：`PassageModule` 不得反向依赖 `PenpalModule`**，因此共途 DTO 不携带信友状态；TASK-017 的 PAS-06“信友发起新共途”入口按此规则放在 `PenpalModule`，调用 `PassageModule` 导出的邀请服务，避免循环依赖。

TASK-004 的实际安排：`DeliveryModule` 只导出纯 `DeliveryPolicy`；`PostcardModule` 拥有明信片表并通过 `PostcardDeliveryService` 提供到期领取；`src/worker/main.ts` 是组合根，循环调用该服务。这样避免 Postcard 与 Delivery 循环依赖，Worker 不暴露 HTTP。

前端：`pages → features → shared`，功能之间通过 URL 和公开 API 契约衔接，不互相引入私有 store。前端校验负责体验；**权限和投递限制一定由后端重复校验**。

## 5. 核心数据模型（建议实体）

| 实体 / 表 | 关键字段 | 约束 |
|---|---|---|
| `users` | id, email_normalized, password_hash, nickname, role, adult_confirmed_at, email_verified_at, created_at | 邮箱唯一、密码不可逆哈希；`role` 为 `USER / MODERATOR / ADMIN` |
| `sessions` | id, user_id, session_hash, expires_at, revoked_at | 不存明文 Cookie |
| `cities` | id, name, country_code, centroid_lat, centroid_lon | 静态城市目录，仅用于城市级信息 |
| `profiles` | user_id, nickname, city_id, reception_mode, avatar, languages, topic_tags, gender, age_band | 公开资料不含邮箱 / 详细地址；gender/age_band 只进不出 |
| `encounter_preferences` | user_id, participate, excluded_city_ids, gender_range, age_band_range | TASK-ENCOUNTER；与 profiles 一对一；参与开关默认 false |
| `encounter_views` | id, viewer_id, counterpart_id, shown_on | TASK-ENCOUNTER；每日推荐展示记录；`(viewer_id,counterpart_id,shown_on)` 唯一；不含正文 |
| `postcards` | id, sender_id, receiver_id, passage_id?, reply_to_postcard_id?, origin_city_id, destination_city_id, body, status, sent_at, deliver_at, delivered_at | 在途不可读；发送后内容与时间不可变 |
| `postcard_drafts` | id, owner_id, recipient_id?, body, updated_at | 仅作者读写；草稿不等于已寄出 |
| `stories` | id, author_id, city_id, title, body, topic_tags, review_status, invite_opt_in, public_consent_at?, submitted_at?, reviewed_at?, published_at?, archived_at? | 故事站与地图使用同一表；仅 APPROVED 且已发布未归档对外；邀请开关默认 false |
| `story_review_actions` | id, story_id, moderator_id, action, reason_code?, created_at | 故事审核审计；只追加，不向公众展示 |
| `passages` | id, topic, kind, progress_status, previous_passage_id?, created_at, updated_at, completed_at?, archived_at? | 记录一段经历，不等于联系人；归档为经历级终态；续程创建新 ID，旧共途不被改写 |
| `passage_invitations` | id, initiator_id, receiver_id, story_id?, previous_passage_id?, source, topic, state, created_at, expires_at, responded_at?, passage_id?, pending_pair_key? | 来源 STORY/CONTINUE/ENCOUNTER 与 story_id/previous_passage_id 一致性约束；同一对用户最多一个 PENDING；接受事务内创建唯一共途；不存信件正文 |
| `passage_participants` | passage_id, user_id, consent_state, paused_at?, last_confirmed_at? | 两人分别控制自己的许可；主键 `(passage_id,user_id)`；不建 `resume_after` |
| `passage_events` | id, passage_id, actor_id, event_type, metadata_redacted?, created_at | 只记录状态迁移，不保存任何信件或用户文本 |
| `penpal_consents` | owner_id, counterpart_id, consent_state, consented_at?, revoked_at? | 两条单方记录；`ALLOW/REVOKED`；复合主键；长期联系必须双方同意 |
| `diary_pages` | id, passage_id, postcard_left_id, postcard_right_id, created_at | 仅由已送达且有权可见的内容形成 |
| `personal_memories` | id, owner_id, title, body, created_at, updated_at | 私人默认；TASK-011 不落 `source_type/source_id`，不提供 visibility/is_public |
| `shared_notebooks` | id, passage_id, title, status | P1，独立共享授权 |
| `user_blocks` | blocker_id, blocked_id, created_at | 最高优先级拒绝新的关系行为 |
| `reports` | id, reporter_id, target_type, target_id, reason, details?, status, open_key?, resolved_at?, resolved_by_id?, resolution_action? | TASK-018 `STORY`；TASK-025 增加 `POSTCARD`、`RESTRICT_POSTCARD`；`MODERATOR/ADMIN` 可查；不复制正文/私人内容 |
| `moderation_actions` | id, moderator_id, target_type, target_id, action, created_at | 规划；TASK-018 复用 `story_review_actions` 与举报行，不建此表 |
| `notifications` | id, user_id, kind, target_type, target_id, event_key, created_at, dismissed_at | 不携带信件正文；`(user_id, kind, event_key)` 唯一；事件键分别为 `postcard_delivered:<postcardId>`、`story_review_decided:<reviewActionId>`、`account_security:session_replaced:<newSessionId>`、`postcard_restricted:<postcardId>` |
| `role_changes` | id, actor_id?, target_user_id, from_role, to_role, source, created_at | TASK-021；只追加；`source=API` 记操作者，`source=SCRIPT` 的 `actor_id` 为空；不含 email |
| `report_evidence` | id, report_id（唯一）, excerpt(≤300), metadata, created_at, expires_at, first_viewed_at?, view_count | TASK-025；举报时冻结，30 天后不可读；只含 300 字与白名单元数据 |
| `evidence_access_log` | id, evidence_id, actor_id, action, created_at | TASK-025；只追加的读取审计，不可改删 |
| `relay_notes` | id, chain_id, sender_id, recipient_id?, body, review_status | P1；不推导“欠谁回信” |
| `literary_works` | id, work_id, title, original_title?, author_name, original_language, display_language, form, mood, summary?, current_version_id? | TASK-LIT-01；`work_id` 唯一且与文件名一致；当前版本必须属于同一作品 |
| `literary_versions` | id, work_id, content_hash, schema_version, content_body, source_path, source_edition?, 元数据快照 | `(work_id, content_hash)` 唯一；正文/来源不可更新、版本不可删除（触发器）；哈希为原始文件字节 SHA-256 |
| `literary_approvals` | id, version_id, work_id, scope, content_hash, rights_type, evidence_key, approved_by, approved_at, expires_at?, withdrawn_at? | `(version_id, scope)` 唯一；哈希与作品必须与版本一致；`evidence_key` 为私有相对路径，不进公开 DTO |
| `literary_public_grants` | id, version_id（唯一）, work_id, granted_at, expires_at?, revoked_at? | 与审批、同步分离；过期或撤销立即失去公开资格 |
| `literary_daily_issues` | id, issue_date（唯一）, current_revision_id? | UTC 日期唯一；当前修订必须属于本期刊 |
| `literary_daily_issue_revisions` | id, issue_id, revision_number, action, version_id?, reason? | `(issue_id, revision_number)` 唯一；只追加；`WITHDRAW` 不带版本 |
| `literature_sync_records` | id, work_id?, content_hash?, source_path, status, detail?, scanned_at | 只追加；不保存正文片段 |
| `literature_audit_records` | id, work_id, version_id?, version_sha256, action, actor, reason?, detail?, created_at | TASK-LIT-02；只追加；`WITHDRAW` 必须带原因；不可更新或删除 |

当前实际落库与上表略有差异：昵称仍在 `users.nickname`；`profiles` 存 `city_id`、`reception_mode`、可空 `avatar`（TASK-AVATAR）与 `languages`/`topic_tags`/`gender`/`age_band`（TASK-ENCOUNTER）；`bio`、`profileVisibility` 尚未实现。完整 Profile 任务再评估是否迁移，避免双写。

TASK-004 的 `postcard_drafts` 存 `owner_id`、可空 `recipient_id`、`body`、`sent_postcard_id`（发送后标记已使用）；`postcards` 存双方 ID、正文、`status`、双方城市快照、`sent_at/deliver_at/delivered_at` 与可空 `idempotency_key`。没有 `passage_id`、`reply_to_postcard_id` 或模板字段，留给后续显式迁移。

TASK-005 的 `stories` 存作者/城市、标题/正文/标签、五个审核状态、公开授权与提交/审核/发布/归档时间、`removed_by`；`story_review_actions` 存固定原因码审计。没有 `show_city`、`show_on_map`、`accept_passage_invites` 字段，暂缓项见 `specs/14-story-deferred-scope.md`。

索引建议：`postcards(receiver_id,status,deliver_at)`、`postcards(status,deliver_at)`、`stories(review_status,city_id,published_at)`、`reports(status,created_at)`、`story_review_actions(created_at)`；按实际 EXPLAIN 再优化。通信档案（PO-ARCH-01）另由迁移 `20261109130000_add_postcard_archive_indexes` 建立 `[receiver_id, status, delivered_at DESC, id DESC]` 与 `[sender_id, status, sent_at DESC, id DESC]`，支撑 `GET /postcards/archive` 的 keyset 分页；共途 2.0 未新增索引，`postcards(passage_id)` 与 `passage_events(passage_id, created_at)` 已足够，数据量证明不足时再单独申请。

约束建议：
- `receiver_id != sender_id`（邮寄给未来自己的产品扩展除外，当前不在 P0）。
- 同一公开故事只有一个审核状态来源。
- `delivered_at >= deliver_at`，`deliver_at >= sent_at`。
- 归档或封锁不能把未授权的共同记忆自动开放给第三方。
- 时间字段统一存储 UTC，由服务端产生。

## 6. 明信片投递与事务

输入：寄件人的城市 ID、收件人的城市 ID、服务器当前时间；不能上传客户端自报距离或自行指定的 `deliver_at`。

1. 由城市目录取中心点，使用 Haversine 计算球面距离 `D_km >= 0`。
2. 首版延迟：`delay_minutes = min(7200, 720 + ceil(D_km * 60 / 150))`。
   - 即同城至少 12 小时、最远不超过 120 小时、距离越远不得越快。
   - 这是**产品模拟送达速度**，不是现实物流承诺。
3. 发送事务内重新检查身份、封锁、接信许可、发送限额以及邮寄相关授权。
4. 在同一事务中写 `postcards(status=IN_TRANSIT, sent_at, deliver_at)`；此后正文及送达时刻不可由用户修改。
5. Worker 按 `status=IN_TRANSIT AND deliver_at<=NOW()` 扫描，数据库行锁（如 `FOR UPDATE SKIP LOCKED`）批处理，原子地更新为 `DELIVERED` 并写入 `delivered_at`。
6. 幂等：重试不会生成第二张信；本阶段不生成通知，通知去重由后续任务接入。当前通过草稿 `sent_postcard_id` 与 `(sender_id, idempotency_key)` 唯一约束保证。
7. 正文访问：`DELIVERED` 且接收者有权查看时才提供；`IN_TRANSIT` 的任何列表、搜索、通知及详情接口均不得回传正文。
8. 停泊只阻止新的关系行为；已在途默认继续送达。安全封锁、违规与账号处理以安全策略优先，并记录决定。

Worker 停机、重启或重复扫描不能丢信或提前送达；数据库是持久化事实源。

## 7. API 通用契约

基准地址 `/api/v1`；JSON；`createdAt` / `deliverAt` 使用 ISO 8601 UTC。写请求需要会话 Cookie、CSRF 或 Origin 防护、服务端校验；GET 不能修改状态。

示例路径（各功能详情以 Spec 为准）：
- `POST /auth/register`、`POST /auth/login`、`POST /auth/logout`、`GET /auth/me`
- `GET/PATCH /profile/me`
- `GET /avatar/catalog`（公开部件目录；TASK-AVATAR）
- `GET /encounters/daily`、`POST /encounters/invitations`（相遇推荐与邀请；TASK-ENCOUNTER）
- `GET /post-office/summary`
- `GET /postcards/recipients`（TASK-004 演示白名单）
- `GET/POST /postcards/drafts`、`GET/PATCH/DELETE /postcards/drafts/:id`、`POST /postcards/drafts/:id/send`
- `GET /postcards/inbox`、`GET /postcards/transit`、`GET /postcards/archive?direction=&from=&to=&cursor=&limit=`、`GET /postcards/:id`
- `GET /stories?cityId=&topic=&cursor=`、`GET /stories/:id`、`POST /stories`、`GET /stories/mine`、`PATCH /stories/:id`、`POST /stories/:id/submit`、`POST /stories/:id/withdraw`、`DELETE /stories/:id`
- `GET /discovery/cities?topic=`（世界记忆地图城市聚合；匿名可读，只读）
- `GET /literature`、`GET /literature/{workId}`、`GET /literature/issues/current|recent|calendar|{date}`（世界来信公开只读；未见撤销且未过期；详情与列表均不含审批材料）
- `GET /moderation/queue`、`POST /moderation/stories/:id/decision`（`MODERATOR`/`ADMIN`）
- `GET /moderation/reports`、`POST /moderation/reports/:id/decision`（`MODERATOR`/`ADMIN`）
- `GET /passages?status=`、`GET /passages/:id`、`POST /passages/:id/pause|resume|archive`、`POST /passages/:id/continue`（无直接创建端点；无手动完成端点，完成由 Worker 在双方各一封送达后自动判定；续程仍走邀请/接受）
- `GET /invitations?state=PENDING|CLOSED`、`POST /invitations`、`POST /invitations/:id/accept|decline|cancel`（邀请是唯一创建入口；`CLOSED` 供最近 30 天已结束邀请回看；`InvitationDto.passageId` 供已接受时跳转）
- `GET /passages/:id/journey`、`GET /passages/:id/timeline?cursor=&limit=`、`GET /passages/:id/lineage?cursor=&limit=`、`GET /journeys?passageIds=`（PASS2；只读、非参与者 404、不返回正文）
- `PATCH /stories/:id/invite-opt-in`（作者故事级邀请开关）
- `GET /memories/diaries`、`GET /memories/diaries/:id`、`GET/POST /memories/personal`、`PATCH/DELETE /memories/personal/:id`
- `GET /penpals`、`POST /penpals/consent`、`DELETE /penpals/:counterpartId/consent`、`POST /penpals/:counterpartId/passage-invitations`
- `POST /safety/reports`、`GET /moderation/reports`、`POST /moderation/reports/:id/decision`
- `POST /safety/blocks`、`GET /safety/blocks`、`DELETE /safety/blocks/:userId`
- `GET /notifications`、`GET /notifications/unread-count`、`POST /notifications/:id/dismiss`
- `GET /admin/users?query=&cursor=&limit=`、`PATCH /admin/users/:id/role`、`GET /admin/role-changes?cursor=&limit=`（`ADMIN`）

截至 PASS2-08（2026-11-13），OpenAPI 与 `packages/api-client/src/generated.ts` 共 69 条路径；DTO 与 OpenAPI 是唯一契约源，本文只列产品级入口。

成功返回约定 DTO；错误统一 JSON：
```json
{
  "code": "RESOURCE_NOT_ACCESSIBLE",
  "message": "当前内容不可访问",
  "requestId": "req_example"
}
```

最低错误约定：401 未登录；403 已登录但无权限；404 对他人私有资源尽量不暴露存在性；409 冲突 / 重复；422 输入语义无效；429 限流。错误内容不暴露用户邮箱是否存在、审核人员备注或私信正文。

合同变更：先修改 DTO 与 OpenAPI → 生成客户端 → 更新契约检查 → 再变更 Web；禁止“前端猜你返回什么”。

## 8. 身份、权限与隐私

- 邮箱 + 密码登录。密码 `Argon2id`；会话使用高熵随机值，通过 `HttpOnly / Secure / SameSite=Lax` Cookie 承载，服务器只保存其哈希。
- 修改类请求实施 CSRF Token 或严格 Origin 校验；生产启用 HTTPS、限流与安全响应头。
- 邮箱在注册/登录流程使用，其他用户不能通过个人资料查询到邮箱。
- 初版仅面向自声明已满 18 岁的用户；年龄声明并非真实身份核验，公开部署前需另行评估合规。
- 地理信息停留在城市级，个人可以选择不公开所在地；不收集精确定位。
- 资源访问策略应检查：身份、所属者、成员资格、授权、封锁、安全状态、送达/审核状态。
- TASK-005 已实现：用户角色为 `USER | ADMIN`，只有 `ADMIN` 可访问城市故事审核接口；TASK-020 起扩展为 `USER | MODERATOR | ADMIN`，审核与举报处理要求 `MODERATOR`（`ADMIN` 通过权限蕴含自动满足）。角色通过非生产脚本 `role:grant --email=… --role=MODERATOR|ADMIN` 授予，注册不可自选；会话每次从数据库解析当前角色。详见 `specs/02-auth.md` 的 AUTH-08/AUTH-09 与 `specs/12-safety-and-moderation.md`。
- TASK-021 起 `ADMIN` 可通过 `GET /admin/users` 按 ID 或昵称查找用户、`PATCH /admin/users/:id/role` 修改角色、`GET /admin/role-changes` 查看审计；用户列表只返回 `id/nickname/role/createdAt`，不返回 email。自改角色 403，最后一名管理员不可降级（409），变更与审计同事务，脚本变更写 `source=SCRIPT` 且无操作者。`CURATOR` 已于 2026-11-05 从角色模型移除（未进入任何代码路径）；`MODERATOR` 与 `ADMIN` 都不能读取私人明信片、共同日记或个人记忆。完整边界见 `specs/15-roles-and-permissions.md`。
- 被删除、撤回授权或审核下架的公开内容要从城市故事站和地图两个入口同时消失。
- TASK-009 已实现最小封锁：`user_blocks(blocker_id, blocked_id)` 单向记录，任一方封锁即阻止双方新的邮局与共途通信；封锁不删除历史，已送达信件的读取权保持不变。`BlockPolicy` 是唯一跨模块读取入口。
- TASK-010 已实现双向信友：`penpal_consents(owner_id, counterpart_id, consent_state, consented_at, revoked_at)` 保存两条单方记录，聚合状态由纯函数派生；`PenpalPolicy.canContinueContact` 是跨模块唯一判定入口，`PenpalReader.listActiveCounterpartIds` 只向邮局提供有效信友 ID。任一方向封锁优先于信友；撤销与拒绝不删除共途或信件。
- TASK-011 已实现个人记忆：`personal_memories(owner_id, title, body)` 只由本人读写；列表、创建、编辑、删除全部带 `owner_id`，非本人/不存在统一 404。`ADMIN` 不获得任何私人记忆读取权；共途、信友、封锁关系都不改变归属。
- 开发日志与自动化截图禁止含真实用户数据；测试使用虚构数据。

## 9. 前端信息架构（仅产品与路由）

| 导航 | 路由 | 子视图 |
|---|---|---|
| 邮局 | `/post-office`、`/post-office/archive`、`/post-office/compose/:id?`、`/postcards/:id` | 来信、正在路上、草稿与续写、通信档案、写信、阅读与回信 |
| 发现 | `/discover`、`/discover/stories/:id`、`/discover/write/:id?`、`/discover/mine`、`/discover/map`、`/discover/map/:cityId`、`/discover/literature`、`/discover/literature/archive`、`/discover/literature/:workId`、`/discover/encounters` | 城市故事站与写作、我的故事、世界记忆地图城市入口与单城市故事、世界来信首页/档案/阅读、相遇推荐 |
| 共途 | `/passages`、`/passages/:id`、`/passages/:id/continue`、`/passages/invite/:storyId` | 旅程首页（正在同行 / 走过的路）、旅程详情（双邮戳 / 时间轴 / 票根）、邀请与续程；信友入口 `/penpals` |
| 纪念册 | `/memories`、`/memories/diaries/:id` | 双城日记列表与只读双页、个人记忆 CRUD；共同手帐（P1）未实现，仅诚实空态 |
| 非主导航 | `/auth/*`、`/settings`、`/settings/avatar`、`/penpals`、`/penpals/:counterpartId/passage`、`/notifications`、`/forbidden` | 登录注册、设置与定制头像、信友、通知、无权限说明 |

后台路由：`/admin/moderation`（故事审核）、`/admin/moderation/reports`（举报处理，均为 `MODERATOR/ADMIN`）；TASK-021 新增 `/admin/users`（用户与角色管理，`ADMIN`）与 `/admin/role-changes`（角色变更审计，`ADMIN`）。暂不把 `/admin/moderation` 改名为 `/moderation`，避免无业务收益的路由迁移。

产品规则：发现中的“城市故事站”是内容列表入口，“世界记忆地图”是同一故事集合的城市入口；不新增独立的“地图故事”实体，详情页路由统一为 `/discover/stories/:id`。本文**不规定地图渲染维度、引擎或组件**。TASK-LIT-06 保留 `/discover` 为城市故事站，不迁移旧路由；世界来信作为 `/discover/literature` 子栏目，档案静态路由先于 `:workId` 注册，避免被作品 ID 误匹配。四个主导航不变，只在本级 Discover 分栏新增“世界来信”与“相遇”；共途首页改为旅程首页（PASS2-01），同样不新增顶级导航。

前端必须包含：加载 / 空态 / 错误态、键盘可用、表单标签、屏幕阅读器说明、移动及桌面响应式布局、操作前权限提示。

失败可恢复约定（TASK-024）：

- `app.config.errorHandler` 捕获渲染/生命周期异常，控制台输出结构化日志，界面切到全页错误态并可一键重新载入；
- 错误态只显示通用文案，不渲染错误对象、堆栈、URL 参数或用户数据；
- 发版后旧 chunk 404 由 `router.onError` 整页重载一次，一次性标记放在 URL 查询参数 `sw-chunk-retry`，挂载成功后清除；**不使用浏览器存储**；
- 未处理的 Promise rejection 只记日志，不进入错误态；
- 构建体积由 `pnpm check:web-bundle` 把关（entry JS / JS 总量 / CSS 总量），并作为 `pnpm verify` 的第 4 步；TASK-LIT-06 将 CSS 总预算从 48 KB 调到 64 KB（文学首页/档案/阅读页的 scoped 样式，实测 60.9 KB）。

样式分层约定（TASK-026）：

- `shared/styles/index.css` 是唯一入口，只允许 `@import`，顺序即层叠顺序；
- 分片按职责拆到 `tokens.css`、`layout.css`、`components/`、`features/`、`responsive.css`，单个分片 ≤ 300 行；
- **全局层只放被两个以上组件使用的选择器**；单组件样式写在 SFC 的 `<style scoped>`；
- 禁止 `#id` 选择器；`!important` 只允许 `responsive.css` 的 reduced-motion 块；
- TASK-027 已把 91 个「单组件但仍在全局」的 class 全部迁入对应 SFC 的 `<style scoped>`，`scripts/web-css-allowlist.json` 归零；
- 之后新增的单组件 class 若仍写进全局层，`pnpm check:web-css`（`pnpm verify` 第 5 步）会直接失败，只能放进 scoped。

## 10. 版本范围（防止一口气做完）

- **P0 毕设核心**：项目基础、认证、个人设置、邮局、距离投递、已审核城市故事、世界记忆地图的业务入口、共途、双向信友、双城日记、个人记忆、安全审核。
- **P1 特色增强**：善意接力、共同手帐、纪念时间标注、细化通知偏好；`MODERATOR` 与 `ADMIN` 后台角色管理已于 TASK-020/021 完成；`CURATOR` 已于 2026-11-05 移除，精选专题不再单独立项。已提前落地的 P1：世界来信、相遇推荐、定制头像与共途 2.0 旅程视图；善意接力与共同手帐仍未实现。
- **P2 未来功能**：多媒体手帐、音乐、时间胶囊、沉浸式地图视觉等。

P1 / P2 应有 Spec 供未来阅读，但当前任务未授权时不得实现。

## 11. 架构变更程序

触发：新增跨模块依赖、表结构大改、身份模型改变、异步基础设施调整、公开内容规则变化。
按顺序：写“原因、选项、取舍、受影响 Spec、迁移 / 回滚、验证”→ 更新本文件与 Spec → 取得用户认可 → 实施 → 测试及回归。不要让 AI 自动决定破坏性变更。

## 12. 架构就绪标准

- 各领域只通过明确服务接口协作；独立依赖检查不发现跨层违规。
- 已生成客户端契约与 API OpenAPI 定义一致。
- 部署 / 本地环境可在固定种子数据下复现核心业务。
- 数据权限不依赖前端的 `v-if` 或按钮禁用。
- Worker 失败可重试，异常可定位，不能因未收到请求而把信直接判定送达。

## 13. TASK-001 / TASK-002 / TASK-003 落地记录（实测）

### 13.1 版本与端口

| 项 | 实际值 |
|---|---|
| Node / pnpm | v24.20.0 / 12.15.0（`packageManager` 已锁定） |
| NestJS / Prisma / PostgreSQL | 11.2.x / 6.19.3 / 17.11 |
| Vue / Vite / Pinia / Vue Router | 3.5.x / 7.x / 3.x / 4.x |
| API / Web / preview | 4301 / 5273 / 4273（避免与其他本地项目默认端口冲突） |

端口与 `WEB_ORIGINS` 可通过 `apps/api/.env` 覆盖；Web 开发服务器把 `/api` 代理到 API，因此浏览器只做同源请求，会话 Cookie 不跨站。

### 13.2 已实现的模块与依赖方向

```text
apps/api/src/
├── app.module.ts / app.factory.ts / main.ts
├── config/            # 环境变量读取，APP_CONFIG 全局 provider
├── common/            # 错误模型、异常过滤器、Origin 守卫、日志、校验工厂
├── prisma/            # 唯一直接持有 PrismaClient 的位置 + 健康检查
└── modules/
    ├── auth/          # controller → service → repository；domain 为纯函数
    ├── profile/       # 城市目录、最小资料；导出 CityService / ProfileReader
    ├── delivery/      # 距离与延迟纯策略；不读写数据库
    ├── postcard/      # 草稿、发送、读取、投递领取；导出 PostcardService / PostcardDeliveryService
    ├── story/         # 故事草稿、审核、公开读取；导出 StoryService / ApprovedStoryReader
    ├── discovery/     # 发现入口只读组合：城市聚合；不持有数据表
    └── health/        # 仅依赖 DatabaseHealthService
```

- `AuthModule` 导出 `SessionGuard`、`SessionService` 与 `AccountService`；`ProfileModule` 导出 `CityService` 与 `ProfileReader`；`DeliveryModule` 导出 `DeliveryPolicy`；`PostcardModule` 导出 `PostcardService` 与 `PostcardDeliveryService`；`StoryModule` 导出 `StoryService` 与 `ApprovedStoryReader`。其他模块只能依赖这些公开入口，不得直接访问 `users`/`sessions`/`cities`/`profiles`/`postcards`/`stories` 等表。
- `tests/architecture/check-boundaries.mjs` 强制：Prisma 只在 `src/prisma` 或 `*.repository.ts` 中出现、无跨模块深层导入、Web 不导入服务端、前端功能互不引用、Web 不使用 `localStorage`/`sessionStorage`。
- Web 依赖方向：`app → features → shared`；`packages/api-client` 只含类型与 fetch 客户端，不依赖 Node/Express/Prisma。

### 13.3 身份与会话实现

- 数据表（`apps/api/prisma/migrations/20261028032315_init`）：`users(id, email_normalized UNIQUE, password_hash, nickname, adult_confirmed_at, email_verified_at, created_at, updated_at)`；`sessions(id, user_id, session_hash UNIQUE, created_at, expires_at, revoked_at)`。
- 密码：Argon2id，19 MiB / 2 次迭代 / 并行度 1；数据库不保存明文，日志与响应不包含密码字段。
- 响应字段：注册/登录返回 `{ id, nickname, cityId?, emailVerified, role }`；只有 `/auth/me` 返回本人 `email`。`role` 为 `USER | ADMIN`，TASK-005 起由 `RolesGuard` 用于审核接口。
- 会话：32 字节随机 Token（base64url）→ `HttpOnly + SameSite=Lax` Cookie（生产强制 `Secure`），数据库只存 SHA-256 哈希；登录创建新会话并撤销该用户其他活动会话（单活动会话），退出写入 `revoked_at` 并清理 Cookie。
- 账号不存在时执行一次等价开销的 Argon2 校验，避免通过响应时序判断邮箱是否已注册；登录失败文案统一。
- 写请求由全局 `OriginGuard` 校验白名单；`SameSite=Lax` 与服务端会话校验兜底。
- 认证限流为进程内固定窗口（注册按 IP、登录按 IP 与 IP+邮箱），返回 429 `RATE_LIMITED`；单实例足够，水平扩展时需替换为共享存储。置于反向代理后必须先配置可信代理，否则所有请求会共享代理 IP。
- 统一错误体 `{ code, message, requestId, details? }`；`requestId` 由中间件生成并回传响应头，日志为 JSON 且不记录请求体、Cookie、邮箱或密码。

### 13.3.1 TASK-003 城市与资料实现

- 数据表：`cities(id, name, country_code, centroid_lat, centroid_lon)`，`(name, country_code)` 唯一；`profiles(user_id PK/FK, city_id FK, reception_mode, created_at, updated_at)`。城市目录为 49 条手工种子，重复执行不产生重复记录。
- `ProfileModule` 提供 `GET /api/v1/cities`（公开，只返回 `id/name/countryCode`）、`GET/PATCH /api/v1/profile/me`（登录本人）；未来 Postcard 通过导出的 `CityService` 读取城市，不直接访问 `cities` 表。
- 昵称以 `users.nickname` 为唯一来源；ProfileModule 通过 AuthModule 导出的 `AccountService` 更新昵称，不直接写 `users` 表。资料行按需 upsert，默认城市为空、`receptionMode=OPEN`。
- Web 新增 `/settings`（登录后可见），复用 `app` 壳层；会话 store 位于 `shared/stores/auth.ts`，供 app、auth、settings 共同使用，避免功能模块互相引用。
- 架构检查允许跨模块依赖对方的 `*.module.ts`、`SessionGuard`、`AccountService`、`SessionService` 等公开入口，仍禁止 Repository、DTO、Controller 的深层导入。

### 13.4 契约与客户端生成

1. NestJS DTO + `@nestjs/swagger` 是唯一契约来源；`GET /api/docs-json` 仅在非生产环境暴露。
2. `pnpm openapi:export` 运行 `apps/api/dist/tools/export-openapi.js`（需要已构建，tsc 保留装饰器元数据）。
3. `pnpm api-client:generate` 导出 OpenAPI 并运行 `openapi-typescript` 写入 `packages/api-client/src/generated.ts`。
4. `pnpm test:contract` 重新生成到临时目录并逐字节比对；任何 DTO/路径变更都会使契约检查失败，除非同步更新生成产物。

### 13.5 TASK-004 邮局与投递实现

- 数据表：`postcard_drafts`、`postcards` 与 `PostcardStatus` 枚举；显式迁移 `20261028070751_add_postcards` 含正文/参与者/时间顺序检查约束与查询索引。
- `PostcardModule`：草稿 CRUD、`GET /postcards/recipients`、`GET /post-office/summary`、`POST /drafts/:id/send`、`GET /transit`、`GET /inbox`、`GET /postcards/:id`。
- `DeliveryModule`：只提供 `DeliveryPolicy`（Haversine + `min(7200, 720 + ceil(D*60/150))`），不读写数据库。
- Worker：`src/worker/main.ts` 定时调用 `PostcardDeliveryService.deliverDue()`；SQL 使用 `FOR UPDATE SKIP LOCKED` 与状态条件更新，重复扫描不会重复投递。`src/tools/run-delivery-once.ts` 供测试/运维单次扫描。
- 收件人：本阶段只允许 `POSTCARD_DEMO_RECIPIENT_EMAILS` 中的已注册、`OPEN`、已有城市的账号；服务端在发送时再次校验，不开放用户搜索。后续接入共途/信友时只替换该解析层。
- 每日上限：每账号滚动 24 小时最多 10 张成功寄出，配置 `POSTCARD_MAX_SENDS_PER_DAY`；失败不消耗草稿。
- 读取权限：寄件人始终可读自己的内容；收件人必须在 `status=DELIVERED` 且 `deliver_at <= 服务端当前时间` 后读取；在途详情返回 404 `RESOURCE_NOT_ACCESSIBLE`；`RESTRICTED` 不返回正文。
- Web：`/post-office` 三栏、`/post-office/compose/:id?`、`/postcards/:id`；加载/空/错误/重试、390px 与键盘基础。

### 13.6 本阶段刻意未实现

TASK-004 未实现回信、`passage_id`、`reply_to_postcard_id`、模板/多媒体、通知、举报/封锁/审核后台、共途、信友、纪念册、地图、CI 流水线。`RESTRICTED` 只有枚举和读取拒绝，没有写入路径；Worker 不生成通知，不能宣称通知去重已完成。TASK-004 时发现/共途/纪念册仍只呈现真实空态；其中发现页已由 TASK-005 替换为故事站，共途/纪念册仍为空态。

### 13.7 TASK-005 城市故事与最小审核实现

- 数据表：`users.role`（`USER | ADMIN`，默认 `USER`）；`stories`（作者、城市、标题/正文/标签、`review_status`、公开授权、提交/审核/公开/归档时间、撤回来源）；`story_review_actions`（故事、管理员、动作、固定原因码、时间）。迁移 `20261029053935_add_stories` 含长度、标签数量、公开状态与审核人一致性检查；`20261029060000_fix_story_published_constraint` 允许已撤回/下架保留历史 `published_at`；`20261029061500_fix_story_whitespace_checks` 让全空白标题/正文（含换行与制表符）被数据库拒绝。
- `StoryModule`：`/stories` 公开列表与详情、`/stories/mine` 作者读取、`/stories` 作者创建/编辑/提交/撤回/删除草稿、`/moderation` 审核队列与决策。公开读取只能经过 `ApprovedStoryReader`；未来地图不得另写可见性条件。
- 状态：`DRAFT → PENDING → APPROVED/REJECTED`；`PENDING/APPROVED → REMOVED`（作者撤回或管理员下架）。公开条件为 `APPROVED + published_at 非空 + archived_at 为空 + public_consent_at 非空`。
- 权限：审核接口由 `SessionGuard + RolesGuard` 强制 `ADMIN`；普通用户 403、匿名 401；管理员不能审核自己的故事（403，不写审计）。`ADMIN` 通过非生产脚本 `admin:grant` 授予，注册 DTO 不接受角色。
- 容量与配额：每城市 50 条活跃故事（`STORY_MAX_ACTIVE_PER_CITY`），每账号滚动 7 天最多 3 次提交（`STORY_MAX_SUBMISSIONS_PER_WINDOW` / `STORY_SUBMISSION_WINDOW_DAYS`）。审核和撤回/下架在事务中锁定城市行、条件更新并写审计；满容量时 `APPROVED + published_at=null` 排队，释放名额后按审核时间提升最早排队故事。
- Web：`/discover` 公开故事站、`/discover/stories/:id` 详情、`/discover/write/:id?` 写作、`/discover/mine` 我的故事、`/admin/moderation` 审核台；普通用户进入审核台跳转 `/forbidden`，但后端仍独立校验。
- 仍未实现：地图/显示城市、上地图、匿名作者、30 天轮换、每日 24 张、每用户 2 条展示上限、举报/封锁/通知、共途/信友/纪念册。接受共途邀请开关已由 TASK-014 补做最小切片。详见 `specs/14-story-deferred-scope.md`。

### 13.8 TASK-006 世界记忆地图业务入口实现

- 数据表：**无变更、无迁移**；复用 `stories` 与索引 `stories(review_status, city_id, published_at)`。
- 公开谓词单点化：新增 `story/domain/story-visibility.ts` 的 `PUBLIC_STORY_CONDITION`（`APPROVED + publishedAt 非空 + archivedAt 为空 + publicConsentAt 非空`）；`listPublic`、`findPublicById`、审核时的城市容量统计、排队提升与新增的城市聚合全部复用它。
- `StoryModule`：`StoryRepository.groupPublicByCity(topic)` 用 `groupBy(cityId)` + `_count` + `_max(publishedAt)` 聚合；经由 `ApprovedStoryReader.listPublicCitySummaries()` 暴露，返回 `story.types.ts` 的窄类型而不是 Prisma `Story`。
- `DiscoveryModule`（新增，只读、无表）：`GET /api/v1/discovery/cities?topic=` 组合 `ApprovedStoryReader` + `CityService`，返回 `city{id,name,countryCode}`、`publicStoryCount`、`latestPublishedAt`；按 `latestPublishedAt DESC, cityId ASC` 排序，不按数量排序；空库返回 `items: []`。
- 边界决策：没有在 `GET /cities` 上加 `hasPublicStories`（会形成 `ProfileModule ⇄ StoryModule` 循环依赖），也没有新增 `/cities/:id/stories` 别名；城市故事列表复用既有 `GET /stories?cityId=`，保证单一可见性来源。架构检查 `PUBLIC_MODULE_API` 增加 `approved-story-reader.service` 作为允许的跨模块公开入口。
- Web：`features/discover` 新增 `components/{DiscoverNav,StoryCard}.vue`、`composables/usePublicFeed.ts`、`views/{MapView,MapCityView}.vue`；`/discover` 保留故事站并增加“城市故事站 / 世界记忆地图”分段入口；城市页通过 `GET /cities` 解析城市名，未知城市显示温和空态。
- 仍未实现：任何地图渲染技术、`show_on_map`/`show_city` 开关、匿名作者、30 天轮换、共途/信友/纪念册、举报/封锁/通知。详见 `specs/07-world-memory-map.md` 与 `specs/14-story-deferred-scope.md`。

### 13.9 TASK-007 共途状态与参与者许可实现

- 数据表：新增 `passages`、`passage_participants`、`passage_events` 与 4 个枚举；迁移 `20261029080000_add_passages` 只新增对象，不修改既有表。检查约束保证：主题 1–80 字符、`COMPLETED` 必有 `completed_at`、`ARCHIVED` 必有 `archived_at`、`PAUSED` 与 `paused_at` 同时成立；`passage_participants` 主键 `(passage_id,user_id)` 防止重复参与者。
- `PassageModule`：`PassageRepository` 是唯一 Prisma 访问点；`domain/passage-state.ts` 与 `domain/passage-policy.ts` 为纯函数；`PassageService` 负责组装 `ProfileReader` 的对方昵称 / 城市；`PassagePolicy` 作为可注入包装导出，当前无消费者。
- API：`GET /passages?status=`、`GET /passages/:id`、`POST /passages/:id/{pause,resume,complete,archive}`。非参与者统一 404；状态冲突 409 `PASSAGE_STATE_CONFLICT`；写操作在事务内做条件更新并追加事件，重复动作幂等且不重复写事件。
- 状态语义：停泊 / 续程只改本人 `passage_participants` 行；完成与归档只改 `passages.progress_status` 与时间戳，**不写**任何参与者许可；归档为经历级终态，历史与详情对参与者继续可读。
- 创建边界：**没有** `POST /passages`。在邀请 / 接受流程实现前，公开创建接口会让一方替另一方表达同意，违反 PASSAGE-04.1；测试与本地演示通过非生产脚本 `apps/api/scripts/seed-passage.mjs` 建立数据。
- Web：`features/passages` 新增 `passage-groups.ts`（分组与标签纯函数）、`composables/usePassages.ts`、`views/PassagesView.vue`（保留原空态文案）、`views/PassageDetailView.vue`；路由 `/passages/:id`。页面只暴露本人许可、对方意愿与 `canSend`，不显示在线状态、已读回执、亲密度或倒计时。
- 仍未实现：邀请与创建入口、信友、纪念册、通知、举报 / 封锁、成员级归档与 `resume_after`。

### 13.10 TASK-008 共途通信许可接入邮局实现

- 数据表：`postcard_drafts.passage_id`、`postcards.passage_id` 均为可空 UUID，外键指向 `passages(id)` `ON DELETE RESTRICT`，各带索引；迁移 `20261029090000_add_postcard_passage` 只新增列与约束，既有行保持 `NULL`。
- `PassageModule` 新增并导出 `PassageReader.findSendContext(passageId, userId)`：一次性返回对方参与者 ID 与 `canSend`，内部复用纯函数 `canSendPassage`。`PostcardModule` 依赖 `PassageModule`，但不访问共途表；架构检查允许 `passage-reader.service` 作为跨模块公开入口。
- 草稿：`POST /postcards/drafts` 接受可选 `passageId`；服务端解析对方并写入 `recipientId`，客户端传入的 `recipientId` 只做一致性校验（不一致 422）；`passageId` 创建后不可改绑，`PATCH` 不接受该字段。
- 收件人：`GET /postcards/recipients?passageId=` 仅参与者可读；`canSend=false`、对方非 `OPEN` 或无城市时返回 `[]`；无参数时保持 TASK-004 演示白名单。
- 发送：带 `passageId` 的草稿在幂等返回之后、城市计算之前校验 `canSend`；false 返回 409 `PASSAGE_STATE_CONFLICT`，不创建明信片、不消耗草稿与每日额度。收件人固定为共途对方，第三方 `recipientId` 不会被采纳。
- Web：共途详情在 `permissions.canSend` 为真时显示「写一张明信片」，跳转 `/post-office/compose?passageId=`；写信页显示共途主题，收件人由共途决定且下拉禁用，提供「返回共途」；停泊 / 完成 / 归档后入口消失。
- 仍未实现：邀请与创建入口、回信、信友、纪念册、通知、举报、完整安全处置、`CLOSED` 写入口与成员级归档；最小封锁由 TASK-009 实现。

### 13.11 TASK-009 最小封锁实现

- 数据表：新增 `user_blocks(blocker_id, blocked_id, created_at)`，复合主键、`blocker_id <> blocked_id` 检查约束、双向外键 `ON DELETE CASCADE` 与 `(blocked_id, created_at)` 索引；迁移 `20261029100000_add_user_blocks` 只新增表，既有表与行不变。
- `SafetyModule`：`SafetyController` 提供 `GET /safety/blocks`、`POST /safety/blocks`、`DELETE /safety/blocks/:userId`；`SafetyService` 只返回本人主动封锁的 `{ userId, nickname, blockedAt }`，不返回 email 或“谁封锁了我”。自我封锁 422、目标不存在 404、解除幂等。
- 领域与边界：`safety/domain/block-policy.ts` 为纯函数；`BlockPolicy` 导出 `isBlockedEitherDirection` 与 `listRelatedBlockedIds`，不暴露封锁方向。`PostcardModule`、`PassageModule` 单向依赖 `SafetyModule`；架构检查允许 `block-policy.service` 作为跨模块公开入口。
- 邮局：默认收件人与共途收件人都排除被封锁者；草稿创建/修改指向被封锁者返回 403 `CONTACT_BLOCKED`；发送先判封锁，再判共途许可（409）。失败不创建明信片、不消耗草稿与每日额度。
- 共途：`PassageService` 的 `canSend` 在纯函数结果上叠加封锁；任一方向存在封锁即为 false，不改变参与者 `consent_state`。`PassageSummaryDto.counterpart` 新增 `id`，用于 Web 封锁操作；仍不含 email、坐标或接信状态。
- Web：明信片详情与共途详情增加封锁确认入口；设置页展示本人封锁列表并支持解除；发送错误映射 `CONTACT_BLOCKED`。历史信件读取保持不变。
- 仍未实现：举报、完整审核处置、`RESTRICT`、封锁后隐藏历史、信友与纪念册。

### 13.12 TASK-010 双向信友与邮局接入实现

- 数据表：新增 `penpal_consents(owner_id, counterpart_id, consent_state, consented_at?, revoked_at?)`，复合主键、自指检查、状态与时间一致性检查、`(counterpart_id, consent_state)` 索引；迁移 `20261030100000_add_penpal_consents` 只新增枚举与表。
- `PenpalModule`：`GET /api/v1/penpals` 返回 `active/incoming/outgoing`；`POST /api/v1/penpals/consent` 记录本人同意；`DELETE /api/v1/penpals/:counterpartId/consent` 撤销或拒绝。重复同意保持原 `consented_at`，撤销幂等。
- 领域：`domain/penpal-policy.ts` 的 `derivePenpalStatus` / `toPenpalView` / `canContinueContact` / `indexPenpalPairs` 为纯函数；两条单方记录不落库为关系布尔值。
- 资格：`PassageReader.hasCompletedPassageWith` 只回答两人是否至少有一段 `completed_at` 非空的共途；无资格、目标不存在、非参与者统一 404，防止陌生人触达与账号枚举。
- 封锁：`PenpalPolicy` 消费 `BlockPolicy`；任一方向封锁时列表隐藏、请求 403，撤销仍可用；同意行不删除，解除封锁后按双方原 `ALLOW` 恢复。
- 邮局：`PostcardModule` 通过 `PenpalReader.listActiveCounterpartIds` 把有效信友并入既有收件人解析层；未新增 `penpal_id` 字段，不改变发送事务。
- Web：新增 `/penpals`；共途列表与已完成共途详情提供入口；写信页说明收件人来源为演示白名单与信友，不提供用户搜索。
- 仍未实现：共途邀请/创建、信友发起新共途、信友专属暂停、通知、纪念册、举报与 `RESTRICT`。

### 13.13 TASK-011 个人记忆实现

- 数据表：新增 `personal_memories(id, owner_id, title, body, created_at, updated_at)`，外键 `ON DELETE CASCADE`、长度与“非空白”检查、`(owner_id, updated_at DESC, id DESC)` 索引；迁移 `20261030110000_add_personal_memories` 只新增表。
- `MemoryModule`：`GET/POST /api/v1/memories/personal`、`PATCH/DELETE /api/v1/memories/personal/:id`；全部 `SessionGuard`，当前不导出跨模块服务。
- 领域：`domain/personal-memory.ts` 统一做标题 1–80、正文 1–3000、去首尾空白与码点计数；数据库检查再兜底。
- 权限：所有查询显式带 `owner_id`；非本人、记录不存在、非法 UUID 统一 404 `RESOURCE_NOT_ACCESSIBLE`；`ADMIN` 不获得私人记忆直通权限。
- Web：`/memories` 保留双城日记与共同手帐的诚实空态，新增个人记忆表单、列表、编辑、删除确认、四态、390px 与键盘可用。
- 仍未实现：双城日记、共同手帐、`source_type/source_id`、公开/分享/导出、通知、举报与角色扩展。

### 13.14 TASK-012 共途回信实现（2026-10-30）

- 数据表：`postcards.reply_to_postcard_id` 与 `postcard_drafts.reply_to_postcard_id` 均可空，自引用外键 `ON DELETE RESTRICT`，检查 `reply_to_postcard_id <> id`；`postcards` 侧唯一索引（可空列允许多个 NULL）保证一张原信最多一封回信；迁移 `20261030120000_add_postcard_reply` 只新增列、约束与索引。
- 领域：`postcard/domain/reply.ts` 的 `replyBlockReason` 是纯函数，按“自己的信 → 非收件人 → 未送达 → 非共途 → 封锁 → 共途不可发送 → 已回信”返回原因；错误码新增 `POSTCARD_ALREADY_REPLIED`（409）。
- API：`POST /postcards/drafts` 接受可选 `replyToPostcardId`，服务端从原信推导收件人与 `passageId`，客户端传入只做一致性校验；`PATCH` 不接受该字段；`POST /drafts/:id/send` 在发送事务前重新校验；并发回信由唯一索引兜底并映射为 409。
- 读接口：`GET /postcards/:id` 增加 `passageId` 与 `canReply`；`canReply` 只在查看者是收件人、原信 `DELIVERED`、属于共途、双方未封锁、`canSend` 为真且尚未回信时为 true。
- Web：详情页在 `canReply` 为真时显示「回信」，跳转 `/post-office/compose?replyToPostcardId=`；写信页从原信恢复收件人与共途，收件人只读。
- 本轮未实现：链式回信的专门展示、通知、举报、角色扩展；共途邀请/创建仍不提供 `POST /passages`。

### 13.15 TASK-013 双城日记实现（2026-10-30）

- 数据表：`diary_pages(id, passage_id, postcard_left_id, postcard_right_id, created_at)`，外键 `ON DELETE RESTRICT`、自指检查、`(left,right)` 唯一键、`(passage_id, created_at DESC)` 索引；迁移 `20261030130000_add_diary_pages` 只新增表。正文仍只存于 `postcards`，本表只保存引用。
- 跨模块：`PostcardModule` 导出 `PostcardReader`（`listDiaryCandidates`、`readDeliveredPair`），`PassageModule.PassageReader` 增加 `listParticipantContexts`；`MemoryModule` 单向依赖两者，`PostcardModule` 不反向依赖。
- 生成：Worker 组合根在 `deliverDue()` 后调用 `MemoryService.generateDueDiaries()`；`run-delivery-once` 同步生成；配对规则由 `memory/domain/diary.ts` 判定；唯一键 + `skipDuplicates` 保证重试与并发不重复；生成失败不回滚已完成的投递。
- 读取：`GET /memories/diaries` 只返回元数据（主题、城市对、两封日期），`GET /memories/diaries/:id` 返回双页正文；只允许该页两封的收发者，第三人 / `ADMIN` / 非法 ID / 受限页面统一 404；列表读取时再次校验两封状态。
- Web：`/memories` 双城日记列表、`/memories/diaries/:id` 只读双页；共同手帐仍为诚实空态。
- 仍未实现：共同手帐、日记删除、公开/分享/导出、通知、举报与角色扩展。

### 13.16 TASK-014 共途邀请与故事开关实现（2026-10-31）

- 数据表：`stories.invite_opt_in BOOLEAN NOT NULL DEFAULT false`；新增 `passage_invitations(id, initiator_id, receiver_id, story_id, topic, state, created_at, expires_at, responded_at?, passage_id?, pending_pair_key?)` 与 `PassageInvitationState` 枚举；迁移只新增列、枚举与表。`pending_pair_key` 可空唯一列保证同一对用户最多一个 PENDING；`passage_id` 唯一保证一次邀请最多生成一段共途。
- 跨模块：`PassageModule` 单向依赖 `StoryModule.ApprovedStoryReader`。新增 `readInvitationTarget(storyId)`（只返回 `authorId/title/acceptsPassageInvites`）与 `findPublicSummaries(ids)`（只返回 `id/title`）。`StoryModule` 不反向依赖 `PassageModule`。
- 故事：`PATCH /stories/:id/invite-opt-in` 仅作者、仅 `APPROVED`；`OwnStoryDto` 与 `PublicStoryDetailDto` 增加 `acceptsPassageInvites`；开关不改变审核状态或发布时间。
- 邀请：`GET/POST /invitations`、`POST /invitations/:id/accept|decline|cancel`；不接收 `receiverId`，接收者由故事作者解析；创建检查公开故事、开关、接收者 `OPEN`、双向封锁、既有未归档共途、同一对 PENDING 与滚动 24 小时 2 次限额；接受在事务内创建 `passages`、两条参与者与 `CREATED` 事件。
- 过期：7 天，`GET` 只过滤不写库；创建/接受/拒绝/取消时懒过期并清空 key；不新增 Worker。
- Web：故事详情邀请入口、`/passages/invite/:storyId`、`/passages` 页头邀请抽屉（收到的 / 发出的 / 已结束）、写作页与我方故事开关。
- 仍未实现：通知、邀请附言、用户搜索、PAS-06 信友发起新共途、举报与角色扩展。

### 13.17 TASK-015 自动完成判定实现（2026-10-31）

- 数据表：**无变更、无迁移**；使用既有 `postcards`、`passages`、`passage_events`。
- 领域：`passage/domain/passage-completion.ts` 的 `isBilateralDeliveryComplete(participantIds, deliveredSenderIds)` 是纯函数；要求恰好两名参与者且双方都在已送达发送者集合中。
- 触发：`PostcardDeliveryService.deliverDue()` 在投递后调用 `PassageCompletionService` 对账；`PostcardRepository.findBilateralDeliveredPassages()` 只读 `postcards`，按 `passage_id` 分组返回 `{ passageId, senderIds, actorId }`，不 join 共途表。
- 事务：`PassageCompletionService` 只处理 `ACTIVE` 且 `kind=ONE_OFF` 的共途，复用 `PassageRepository.applyProgressAction('COMPLETE')` 写 `completed_at` 与 `COMPLETED` 事件；并发归档冲突视为 NOOP，重复扫描幂等。
- 规则：只有一方送达、同一方多封、另一方 `RESTRICTED/IN_TRANSIT` 不完成；`ONGOING/SEASONAL` 保持 `ACTIVE` 以继续交换并形成多页；完成不回写 `consent_state`，不自动建立信友。
- API：删除 `POST /passages/:id/complete` 与 `PassageService.complete()`；Web 详情移除完成按钮，显示自动完成说明。
- 历史数据：不提供回填迁移；历史 ACTIVE `ONE_OFF` 共途在下一次 Worker 对账时自动补完成。
- 仍未实现：通知、PAS-06 信友发起新共途、举报与角色扩展。

### 13.18 TASK-016 续程与新的 Passage ID 实现（2026-10-31）

- 数据表：新增第 15 次迁移 `20261031120000_add_passage_continuation`；`passages.previous_passage_id` 可空自关联外键、自指检查与索引；`passage_invitations.story_id` 改为可空，新增 `previous_passage_id` 外键与索引；检查 `story_id` 与 `previous_passage_id` 恰好一个非空。无数据回填、无正文复制。
- 领域：`continuationCreateBlockReason` 纯函数判断来源存在、参与者、恰好两人、上一程 COMPLETED/ARCHIVED、对方 OPEN、封锁；`ACTIVE` 返回 409。
- 服务：`PassageInvitationService.createContinuation` 读取上一程与对方资料，检查每日限额、PENDING、其他未归档共途，创建 `story_id=null` 的续程邀请；`createContinuation` 服务入口不传 `receiverId`，接收者由上一程参与者解析。
- 接受事务：`PassageInvitationRepository.accept` 创建新 `passages` 行并写入 `previous_passage_id`；旧共途只读，不自动归档、不改进度或时间。
- DTO：`PassageSummaryDto` 与 `InvitationDto` 增加 `previousPassage`；`CreateContinuationInvitationDto` 只含 `topic`。
- API：`POST /passages/:id/continue`；OpenAPI 43 → 44 条路径；客户端生成与契约同步。
- Web：详情页「开启下一程」、`/passages/:id/continue`、邀请区域「续自」、详情「续自」链接；修复详情路由参数切换时组件不重新加载的问题。
- 当时仍未实现：PAS-06 信友发起新共途（TASK-017 已补）、通知、举报、续程树/反向链接、旧共途自动归档。

### 13.19 TASK-017 信友发起新共途实现（2026-11-01）

- 数据表：**无变更、无迁移**；复用 `passage_invitations` 的 `story_id=NULL` + `previous_passage_id` 与既有来源检查。
- 边界：HTTP 入口放在 `PenpalModule`，`PassageModule` 不反向依赖信友模块；只导出 `PassageInvitationService` 给信友入口使用。
- 读取：`PassageReader.findLatestEndedWith(userId, counterpartId)` 只返回最近一段 `COMPLETED/ARCHIVED` 共途的 `{ id, topic }`；排序按 `completedAt/archivedAt` 的较晚者，由纯函数 `selectLatestEndedPassage` 决定。
- 创建：`PenpalService.startPassage` 校验 ACTIVE 信友、自指、封锁、`receptionMode=OPEN`，然后调用既有 `PassageInvitationService.createContinuation`；不复制邀请规则。
- API：`POST /api/v1/penpals/{counterpartId}/passage-invitations`，body 只含 `topic`，201 返回 `{ id, state, expiresAt }`；OpenAPI 44 → 45 条路径。
- DTO：`CreatePenpalPassageInvitationDto` 与 `PenpalPassageInvitationDto` 位于 `PenpalModule`，避免跨模块导入 `InvitationDto`。
- 接受：继续使用 `POST /invitations/:id/accept`；新共途写入 `previous_passage_id`，旧共途只读；撤销信友不自动取消已发出的具体邀请。
- 仍未实现：独立 `source=PENPAL` 模型、通知、私人内容举报（公开故事举报已由 TASK-018 补）、续程树/反向链接、共同手帐。

### 13.20 TASK-018 公开故事举报实现（2026-11-01）

- 数据表：新增第 16 次迁移 `20261101090324_add_reports`；`reports` 表、`ReportTargetType/ReportReason/ReportStatus/ReportResolution` 枚举、来源/处理状态检查、`open_key` 唯一、`details` 非空白检查与 `(status,created_at)`、`(target_type,target_id)`、`(reporter_id,created_at)` 索引；无回填、不复制正文。
- 领域：`safety/domain/report.ts` 统一补充说明 500 字符、`openKey`、创建拦截顺序与裁决状态映射；只允许 `STORY`。
- `SafetyModule`：新增 `ReportRepository`、`ReportService`，`POST /safety/reports`、`GET/POST /moderation/reports`；单向依赖 `StoryModule.ApprovedStoryReader` 与 `StoryModule.StoryService`；故事下架复用 `removeStoryForModeration` 与既有 `story_review_actions`；不新增 `moderation_actions`，不读取私人内容。
- 规则：举报不自动隐藏故事；仅 ADMIN 队列/裁决；管理员不能处理针对自己故事的举报；重复 OPEN 409；每日 5 次；故事已不可见时只允许驳回；`REMOVE_STORY` 与故事站/地图同步消失。
- DTO：`CreateReportDto`、`ReportCreatedDto`、`ReportDto`、`ReportListDto`、`ReportDecisionDto`、`ReportDecisionResponseDto`；OpenAPI 45 → 48 条路径；重新生成客户端。
- Web：故事详情举报表单、`/admin/moderation/reports`、`/admin/moderation`「查看举报」入口、共享原因/状态/错误文案；390px 与键盘可用。
- 仍未实现：私人明信片/共途/日记举报、证据读取、`RESTRICT`、`MODERATOR`、通知、申诉、附件、自动审核。

### 13.21 TASK-019 明信片送达通知实现（2026-11-01）

- 数据表：新增第 17 次迁移 `20261101120000_add_notifications`；`notifications` 表、`NotificationKind`/`NotificationTargetType` 枚举、`(user_id, kind, event_key)` 唯一键、`dismissed_at >= created_at` 检查与 `(user_id, created_at DESC, id DESC)` 索引；无回填、不复制正文。
- 领域：`notification/domain/notification.ts` 负责 `eventKey`、7 天扫描窗口与游标编解码；不依赖 NestJS / Prisma。
- `NotificationModule`：`GET /notifications`、`GET /notifications/unread-count`、`POST /notifications/:id/dismiss`；单向依赖 `AuthModule.SessionGuard` 与 `PostcardModule.PostcardReader`，`PostcardModule` 不反向依赖。
- 读取：`PostcardReader.listDeliveredBetween(from,to)` 只返回 `{postcardId, receiverId, deliveredAt}`，不含正文、寄件人、城市。
- 生成：`NotificationService.syncDeliveredPostcards()` 按最近 7 天已送达记录派生通知，`createMany({skipDuplicates})` 由唯一键兜底；Worker 组合根与 `run-delivery-once` 在投递后调用，失败只记日志、不回滚投递。
- DTO：`NotificationDto`、`NotificationListDto`、`NotificationUnreadCountDto`、`NotificationDismissResponseDto`；OpenAPI 48 → 51 条路径；重新生成客户端。
- Web：`/notifications` 通知中心、页头未读红点（数字 + `aria-label`）、标记已处理与加载更多；未读数在进入页面、操作与路由切换后刷新，不使用浏览器存储。
- 仍未实现：`STORY_REVIEW_DECIDED`、`ACCOUNT_SECURITY`、通知偏好、邮件、批量已读、实时推送。

### 13.22 TASK-020 MODERATOR 最小切片（2026-11-01）

- 数据表：新增第 18 次迁移 `20261101140000_add_moderator_role`；只执行 `ALTER TYPE "UserRole" ADD VALUE 'MODERATOR'`，不新增表/列、不回填、不在同一迁移中使用新值。
- 领域：`common/http/role-permissions.ts` 是角色蕴含的唯一来源：`PLATFORM_ROLES`、`ROLE_IMPLICATIONS`、`grantedRoles`、`hasRequiredRole`；不依赖 NestJS / Prisma。
- 守卫：`RolesGuard` 改为调用 `hasRequiredRole`，`@Roles` 只写最低所需角色；`roles.decorator.ts` 的入参类型改为 `PlatformRole`，不再从 Prisma 导入枚举类型。
- 权限：`story/moderation.controller.ts` 与 `safety/reports-moderation.controller.ts` 的类级装饰器由 `@Roles('ADMIN')` 改为 `@Roles('MODERATOR')`，`ADMIN` 通过蕴含继续可用；自审与自举报冲突规则沿用「操作者 id 是否等于作者 id」，与角色无关。
- DTO：`AuthSessionUserDto` / `AuthUserDto` 的 `role` 枚举改为三值，描述同步；OpenAPI 路径数仍为 51。
- 脚本：`scripts/grant-admin.mjs` 更名为 `grant-role.mjs`，npm script 改为 `role:grant`，新增 `--role=MODERATOR|ADMIN`（缺省 `ADMIN`，非法值退出非 0，仍拒绝生产环境），未保留旧别名。
- Web：`shared/authz/roles.ts` 提供 `canModerateRole`，会话 store 的 `isModerator` 更名为 `canModerate`，路由守卫与页头入口随之调整；不新增页面。
- 仍未实现：`CURATOR`（后于 2026-11-05 取消，不再实施）、一人多角色、私人内容举报证据读取与 `RESTRICT`（用户/角色管理、`role_changes` 审计与最后管理员保护已由 TASK-021 补齐）。

### 13.23 TASK-021 ADMIN 用户与角色管理（2026-11-02）

- 数据表：第 19 次迁移 `20261102090000_add_role_changes`；新增 `role_changes` 与 `RoleChangeSource`，检查 `source=API` 必有操作者且不等于目标、`source=SCRIPT` 无操作者；按时间倒序与目标索引；无回填。
- 领域：`auth/domain/role-change.ts` 的 `decideRoleChange`（目标存在 → 自改 → 幂等 → 最后管理员 → 应用）、`parseAdminUserQuery`、游标编解码均为纯函数。
- `AuthModule`：新增 `RoleRepository`、`RoleService`、`AdminUsersController`；三个后台端点全部要求 `ADMIN`。
- 并发：事务内先锁定全部 ADMIN 行再读取目标；两名管理员互相降级时只有一个成功，另一个返回 409 `ROLE_CHANGE_CONFLICT`，数据库始终至少保留 1 个 `ADMIN`。
- 隐私：用户列表与审计 DTO 都不含 email；审计只存 ID 与角色，读取时联查当前昵称。
- 脚本：`grant-role.mjs` 与 HTTP 变更一样写 `role_changes`，`source=SCRIPT`、`actor_id=NULL`；同角色不写。
- 契约：51 → 54 条路径；`AdminUserDto`、`AdminUserListDto`、`UpdateUserRoleDto`、`RoleChangeDto`、`RoleChangeListDto` 与客户端生成一致。
- Web：`/admin/users`、`/admin/role-changes`；`isAdminRole` / `isAdmin` 只影响入口体验，服务端仍独立校验。
- 仍未实现：`CURATOR` 与精选专题（后于 2026-11-05 取消）、一人多角色、按 email 查找、用户删除/导出、私人内容举报证据读取与 `RESTRICT`。

### 13.24 TASK-022 审核结论通知（2026-11-02）

- 数据表：第 20 次迁移 `20261102110000_add_story_review_notifications` 只新增 `NotificationKind.STORY_REVIEW_DECIDED`、`NotificationTargetType.STORY` 与 `story_review_actions(created_at)` 索引；无新表、无回填。
- 模块：新增 `notification/writer/NotificationWriterModule`，只依赖 Prisma；`StoryModule` 依赖 Writer，`NotificationModule` 依赖 `StoryModule.StoryReviewReader` 与 Writer，无模块循环。
- 即时写入：`StoryRepository.decideStory` 返回本次 `reviewActionId`；`StoryService` 在事务提交后调用 Writer，失败只记结构化日志，不回滚审核；举报下架复用同一路径。
- 补发：`StoryReviewReader.listReviewActionsBetween` 只返回 `actionId/storyId/authorId/action/createdAt`；Worker 与 `run-delivery-once` 按 7 天窗口调 `NotificationService.syncStoryReviewDecisions()`。
- 幂等：事件键 `story_review_decided:<reviewActionId>`，`(user_id, kind, event_key)` 唯一键 + `skipDuplicates`。
- Web：`STORY_REVIEW_DECIDED` 文案「你的城市故事有了结果」，`STORY` 目标统一跳 `/discover/mine`。
- 仍未实现：通知偏好、邮件、实时推送、批量已读、审核详情展示。

### 13.25 TASK-023 账号安全通知（2026-11-05）

- 数据表：第 21 次迁移 `20261105120000_add_account_security_notifications` 只新增 `NotificationKind.ACCOUNT_SECURITY` 与 `NotificationTargetType.ACCOUNT`；无新表、无回填。
- 触发：`SessionService.rotateForUser` 返回本次被顶替的**有效**会话数（`revoked_at IS NULL AND expires_at > now`），`AuthService.login` 在数量大于 0 时写入一条通知；首次登录、主动退出与会话过期不通知。
- 模块：复用 `notification/writer/NotificationWriterModule`；`AuthModule → NotificationWriterModule`，不产生 `Auth ⇄ Notification` 循环。
- 幂等：事件键 `account_security:session_replaced:<newSessionId>`，`(user_id, kind, event_key)` 唯一键 + `skipDuplicates`。
- 不补发：`sessions.revoked_at` 无法区分「被新登录顶替」与「主动退出」，Worker 不派生本类型。
- 失败隔离：写入异常只记 `account_security_notification_failed userId=…`，登录与旧会话撤销不受影响。
- Web：文案「你的账号在别处登录」，`ACCOUNT` 目标跳 `/settings`；不采集 IP、UA、设备或城市。
- 仍未实现：密码修改、找回密码、邮箱验证、登录失败提醒、设备/异地识别。

### 13.26 TASK-025 私人明信片举报与受限处置（2026-11-05）

- 数据表：第 22、23 次迁移新增 `ReportTargetType.POSTCARD`、`ReportResolution.RESTRICT_POSTCARD`、`NotificationKind.POSTCARD_RESTRICTED`、`EvidenceAccessAction`，以及 `report_evidence` / `evidence_access_log`；重建 `reports_status_resolution_check` 允许 `ACTIONED + RESTRICT_POSTCARD`。
- 模块：新增只依赖 Prisma 的 `postcard/safety/PostcardSafetyModule`（`PostcardSafetyReader`），`SafetyModule` 依赖它，避免 `Safety ⇄ Postcard` 循环（`PostcardModule` 已依赖 `SafetyModule.BlockPolicy`）。
- 举报：`ReportService.create` 的 `POSTCARD` 分支只接受收件人对 `DELIVERED` 且已到点的信件；举报行与证据同事务写入。
- 证据：正文前 300 个 Unicode 字符 + 白名单 JSON；`expires_at = created_at + 30 天`；`GET /moderation/reports/:id/evidence` 单条读取、`view_count` 累加、写 `evidence_access_log`，过期 410。
- 裁决：`RESTRICT_POSTCARD` 只做 `DELIVERED → RESTRICTED` 条件更新；收发双方详情返回 `body: null`；工作人员是当事人 403。
- 通知：处置成功后给发件人写 `POSTCARD_RESTRICTED`（事件键 `postcard_restricted:<postcardId>`），不补发、不通知举报人。
- Web：明信片详情新增收件人举报入口与受限提示；举报台新增证据面板与「限制这封信」；通知文案「一张明信片因安全处理已受限」。
- 仍未实现：双城日记/共途/个人记忆举报、申诉、附件、用户级 `RESTRICT`。

### 13.27 TASK-AVATAR 定制头像实现（2026-11-11）

- 数据表：第 27 次迁移 `20261111140000_add_profile_avatar` 只新增 `profiles.avatar JSONB` 可空列；NULL 表示未定制，前端用确定性默认头像。无回填、无正文。
- 领域：`profile/domain/avatar.ts` 纯函数——部件目录（8 维度 + 3 点缀色板）、`validateAvatarComposition`（白名单 + 范围 + 版本）、`defaultAvatarFor`（FNV-1a + mulberry32 确定性）。部件 ID 与色板只增不删，旧组合永远可渲染（ADR-0002）。
- 共享 DTO：`AvatarCompositionDto` 放 `common/http/avatar-composition.dto.ts`，供 Profile/Passage/Penpal/Postcard/Story 复用，避免跨模块 DTO 深层导入；`profile/dto/avatar-composition.dto.ts` 为桶重导出。
- API：`GET /avatar/catalog` 公开部件目录（`AvatarController`）；`GET/PATCH /profile/me` 扩展 `avatar`（PATCH 传 null 恢复默认）。`ProfileReader` 增 `avatar` 字段与 `findResolvedAvatars`（服务端解析有效头像，供不暴露 userId 的公开场景）。
- 展示传播：`PassageCounterpartDto`/`PenpalCounterpartDto`/`PostcardParticipantDto`/`ArchiveItemDto.counterpart` 增可空 `avatar`；`PublicStoryItemDto`/`PublicStoryDetailDto` 增服务端解析的 `authorAvatar`（不返回作者 ID，保持公开故事隐私约束）。草稿收件人头像本轮为 null（默认渲染）。
- Web：`shared/avatar/avatar.ts`（与 API 一致的默认算法 + SVG 渲染 + data URI）与 `shared/ui/UserAvatar.vue`（`<img>` 渲染，不用 v-html）；定制器 `features/settings/views/AvatarCustomizerView.vue` 独立路由 `/settings/avatar`（代码分割）；设置页入口；故事卡/故事详情/共途列表与详情/信友卡/明信片署名统一接入。展示点复用现有样式，未新增全局 CSS。
- 审核边界：部件库白名单即审核（SAFETY-02 可审计规则），不接受任意 SVG/图片上传，任意合法组合天然合规。
- 门禁：`pnpm verify` 11/11；契约 63 条路径；CSS 63.9/64 KB。详见 `docs/testing.md` §52。
- 仍未实现：匿名作者头像（匿名作者本身属暂缓项）。任务 B 已由 TASK-ENCOUNTER 实现（§13.28）。

### 13.28 TASK-ENCOUNTER 相遇推荐与偏好实现（2026-11-12）

- 数据表：第 28～30 次迁移——`20261111150000_add_encounters`（`profiles` 增 languages/topic_tags/gender/age_band；新表 `encounter_preferences`、`encounter_views`；`passage_invitations.source` 枚举 + 回填 + 一致性约束）、`20261111150100_add_encounter_preference_ranges`（gender_range/age_band_range）、`20261111150200_drop_legacy_invitation_source_check`（删除 TASK-016 的 XOR 旧约束，其与 ENCOUNTER 两者皆空冲突）。共 30 条迁移，无漂移。
- 领域：`encounter/domain/encounter-pool.ts` 纯函数——`encounterActiveReason`（休眠原因）、`isEncounterCandidate`（硬过滤谓词）、`selectDailyEncounters`（hash(viewerId+UTC日期) 确定性洗牌取 3）。共享选项 `common/identity/encounter-options.ts`（词表/枚举/上限）。
- 模块：新 `EncounterModule`（发现域）单向依赖 ProfileReader/BlockPolicy/PassageReader，调用 PassageModule 导出的 `PassageInvitationService.createEncounter`；**PassageModule 不反向依赖 EncounterModule**（避免循环，参照 TASK-017）。相遇邀请 HTTP 入口在 EncounterModule（`POST /encounters/invitations`），是对原“POST /invitations 三选一”设计的架构偏离。
- Profile：`ProfileReader` 增 `listEncounterCandidates`/`findEncounterProfile`；`ProfileService`/仓储处理偏好与词表校验（`domain/encounter-fields.ts`）。gender/ageBand 只进不出。
- Passage：`PassageInvitationService.createEncounter` 复用邀请状态机/封锁/重复 PENDING/未归档共途/每日限额；`PassageReader` 增批量关系查询（未归档共途/PENDING/拒绝）；`InvitationDto` 增 `source`。
- Web：发现「相遇」子栏目（`/discover/encounters`，DiscoverNav 增项）+ 设置「相遇偏好」区块（`EncounterPreferencesForm`）；推荐卡复用 UserAvatar。
- 门禁：`pnpm verify` 11/11；契约 65 路径；CSS 预算升至 68 KB（实测 64.8）。详见 `docs/testing.md` §53。
- 测试隔离：E2E `getByLabel('城市')` 因偏好表单产生子串冲突，统一改 exact 匹配；相遇 E2E 自清理（归档共途）。

### 13.29 邮局体验重建与通信档案（PO-UX-01～12、PO-ARCH-01～02，2026-11-09）

- 范围：只做 Web 视觉与组件层，以及一个只读档案接口；不改投递算法、状态机、权限判定与四导航。
- 视觉层：`docs/design-post-office.md` 定义邮局 token（鼠尾草绿）、字级、间距、纸张与邮戳规范；`tokens.css` 用 `[data-surface='post-office']` 做作用域，其他栏目不受影响。共享组件 `EnvelopeCard`、`PostageStamp`、`PostalMark`、`LetterStatusLabel`、`DeliveryRoute`（送信人位置按 `(now - sentAt) / (deliverAt - sentAt)` 百分比计算，`DELIVERED` 时用 sprite 动画终点；百分比只作装饰，不参与状态判断）。
- 页面：`/post-office` 改为双栏（三段摘要 + 情境栏），`/post-office/compose/:id?` 改为编辑器 + 明信片预览 + 发送确认，`/postcards/:id` 改为信纸阅读区并区分寄件人 / 收件人在途视角；390px 单列，键盘与 reduced-motion 均有回归用例。
- 档案 API：`GET /api/v1/postcards/archive` 只收 `DELIVERED`，方向 `received`（默认）/ `sent`，半开区间 `[from, to)` 且跨度 ≤32 天，keyset 游标（base64url，绑定方向），`limit` 1–50 默认 20；收到按 `deliveredAt DESC, id DESC`，寄出按 `sentAt DESC, id DESC`；列表只返回对方、两个城市、`passageId` 与时间，不含正文、邮箱、坐标，`RESTRICTED` 不入档。
- 数据：第 24 次迁移 `20261109130000_add_postcard_archive_indexes` 只新增两条索引，无表/列变更。
- 验收：PO-UX-12 `pnpm verify` 11/11、E2E 44/44、契约 56 条路径、CSS 46.5/48 KB；规则见 `specs/04-post-office.md`、`specs/16-post-office-archive.md`。

### 13.30 共途 2.0 旅程只读呈现（PASS2-01～08，2026-11-13）

- 领域边界：新增只读 `JourneyModule`，不持有表、不新增迁移（仍为 30 条业务迁移）。它只依赖 `PassageReader`、`PostcardReader` 与 `MemoryReader`；`MemoryReader` 只回答「这一页双城日记对当前用户是否可读」，不返回正文。
- 旅程首页：`/passages` 按「正在同行 / 走过的路」组织，数量 0/1–3/4–9/10+ 四档；排序为「可执行 → 其他 ACTIVE → COMPLETED 未归档 → ARCHIVED」，组内 `updatedAt DESC, id DESC`，不按回复速度或在线状态排序。标题栏「邀请」入口只在有待处理邀请时显示数量，桌面抽屉 / 移动面板复用既有邀请接口，前端不自行判断邀请有效。
- 双邮戳：`journey/domain/delivery-progress.ts` 按方向归并 `postcards`，方向内优先级 `DELIVERED > IN_TRANSIT > UNAVAILABLE > NONE`；`RESTRICTED` 不计入已抵达且不暴露原因；同一方多封不折算成双方各一封；`bilateralDelivered` 只用于展示，不驱动状态迁移。
- 时间轴：合并 `passage_events` 与明信片 `sentAt/deliveredAt`，按 `occurredAt` 升序，游标同时编码 `(occurredAt, source, id)`；本人停泊 / 恢复只对本人生效，封锁完全不出现在时间轴。
- 票根与日记：票根只在 `completedAt` 非空时出现，归档不撤销票根；归档但未完成不伪造票根。`diaryAvailability` 区分 `READY / PENDING / NO_ACCESS`，`PENDING` 时保留票根并允许稍后重试，不用 404 代替。
- 续程序列：`lineage` 双向逐段鉴权，遇到无权段落即截断并返回 `truncated: true`，不插占位、不透露存在性；分支按真实结构展示，不伪造唯一线性顺序。
- 邀请读取：`GET /invitations` 新增 `state=PENDING|CLOSED`（`CLOSED` 返回最近 30 天终态），`InvitationDto` 新增 `passageId`。
- 验收：PASS2-08 `pnpm verify` 11/11（API 单元 52/354、Web 单元 28/201、集成 32/334、E2E 62/62、契约 69 条路径、架构 6 项、CSS 护栏 3 项），证据 `artifacts/verification/PASS2-08/verify/2026-11-13T04-26-36-187Z`。未执行 `pnpm test:visual`；无故障注入 E2E，失败→重试只有实现与代码路径证据。规则见 `specs/19-passages-2.md` 与 ADR-0003。

## 14. 角色与权限（TASK-020 实现 R1，TASK-021 实现 R2；`CURATOR` 已移除）

> 2026-10-29 记录目标；2026-11-01 TASK-020 实现 R1：`USER | MODERATOR | ADMIN`、权限蕴含、4 个后台端点开放给 `MODERATOR`、`role:grant` 授权脚本；2026-11-02 TASK-021 实现 R2：用户查找、角色变更、`role_changes` 审计、最后管理员保护与后台页面；2026-11-05 移除规划中的 `CURATOR`（城市故事策展人）。完整规范见 `specs/15-roles-and-permissions.md`。

### 14.1 角色模型

- 角色集：`USER | MODERATOR | ADMIN`（固定，不再新增 `CURATOR`）。
- `GUEST` 只表示未登录，不写入 `users.role`，不创建 guest 用户行，不发放会话。
- 采用单枚举 + 权限蕴含：
  - `USER -> {USER}`
  - `MODERATOR -> {USER, MODERATOR}`
  - `ADMIN -> {USER, MODERATOR, ADMIN}`
- 暂不支持同一账号同时持有多个后台角色；如后续确认需要兼任，另做 `user_roles` 架构变更，不先建空表。
- `role` 是账号属性；会话每次请求从数据库解析，角色变更下一次请求生效。

### 14.2 职责边界

- `MODERATOR`：故事审核、举报处理（举报功能实现后）、必要的审核记录；不能管理用户/角色/配置，不能读取私人内容，不能审核自己的故事。
- `ADMIN`：用户管理、角色授权、必要平台配置、授权范围内内容管理；**不能查看其他用户的邮箱**（本人 email 仍可通过 `/auth/me` 查看），不能读取私人明信片、共同日记或个人记忆。

### 14.3 后台 API 与数据边界（TASK-021 已实现）

- `GET /api/v1/admin/users?query=&cursor=&limit=`：仅 `ADMIN`；返回 `id/nickname/role/createdAt`，不返回 email、掩码邮箱或邮箱域名；`query` 为空时浏览最新用户，UUID 精确匹配 `id`，其余按昵称大小写不敏感包含匹配。
- `PATCH /api/v1/admin/users/:id/role`：仅 `ADMIN`；不能授予 `GUEST`；不能降级最后一个 `ADMIN`（409）；禁止修改自己的角色（403，含同角色请求）；同角色幂等；成功后与 `role_changes` 审计同事务写入。
- `GET /api/v1/admin/role-changes?cursor=&limit=`：仅 `ADMIN`；游标分页，只追加审计，不含 email 或私人内容；`source=SCRIPT` 的行没有操作者。
- 角色管理与审计归 `AuthModule.RoleService`，与 `users` 更新保持同一事务；不新增独立 `AdminModule` 访问 `users` 表，避免绕过 AuthModule 边界。
- 审核接口已由 TASK-020 从 `@Roles('ADMIN')` 调整为 `@Roles('MODERATOR')`（ADMIN 通过蕴含满足），覆盖故事审核与举报处理共 4 个端点。
- 任何后台角色都不获得 `PostcardService` / 未来 `MemoryReader` 的私人内容直通权限；举报证据读取必须是独立、最小、受审计的流程。

### 14.4 分阶段

1. R0：保持现状，补 GUEST 匿名/401 回归测试（已由 TASK-001/002 的认证回归覆盖）。
2. R1：`MODERATOR` 最小切片（枚举、权限蕴含、审核接口、非生产授予脚本、测试）——TASK-020 已完成，举报处理一并开放。
3. R2：`ADMIN` 用户与角色管理（用户查找、角色变更、审计、最后管理员保护、后台页面）——TASK-021 已完成。
4. R3：私人内容举报的证据读取审计（公开故事举报处理已随 R1 完成）。
5. ~~R4：`CURATOR` + 精选专题~~ —— 2026-11-05 取消，不再实施；若重新评估策展能力需另立任务卡。

角色扩展不得与信友、纪念册、举报功能混在同一个任务中。

# 当前开发任务 · TASK-018

状态：**DONE（TASK-018 已完成并通过门禁，等待下一任务指令）**

任务名称：**SEC-01 切片：公开城市故事举报、管理端队列与驳回/下架裁决**

任务类型：P0 安全 / 举报

优先级：P0

变更授权：本文件授权范围内；TASK-017 验收记录已归档到 `tasks/archive/TASK-017.md`。

## 1. 背景与目标

SEC-01 的封锁部分已由 TASK-009/010 完成：邮局、共途、信友的新通信都会被封锁拦截。仓库仍没有举报入口，管理员也无法看到用户对公开故事的安全投诉。

本任务只做：

```text
已登录用户举报一篇公开城市故事
→ 举报进入 ADMIN 队列
→ 管理员选择「驳回举报」或「下架故事」
→ 下架复用现有故事审核事务与 story_review_actions
→ 举报记录处理人、时间、结果
```

不实现私人明信片、共途、双城日记、个人记忆举报；不实现 `RESTRICT`、`MODERATOR`、通知、举报申诉或附件。

## 2. 已确认的范围决策

| 决策 | 结论 |
|---|---|
| 目标类型 | 仅 `STORY`；`USER/POSTCARD/PASSAGE/DIARY/MEMORY` 本阶段不开放 |
| 内容可见性 | 举报不自动隐藏故事；只有管理员 `REMOVE_STORY` 才下架 |
| 管理员队列 | 返回公开故事标题、正文、标签；不返回 authorId、email、坐标 |
| 管理员冲突 | 故事作者本人不能对自己故事的举报执行 `DISMISS` 或 `REMOVE_STORY`，返回 403 |
| 管理员角色 | 仅 `ADMIN`；不新增 `MODERATOR` |
| 审计 | 复用 `story_review_actions` 记录下架；举报行记录处理结果；不新增 `moderation_actions` |
| 重复举报 | 同一举报人对同一故事最多一个 OPEN 举报；处理后可再次举报 |
| 限额 | 每账号滚动 24 小时最多 5 次举报 |
| 私人内容 | 不读取、不返回、不提供 target |
| 通知 | 不做；举报人只收到提交响应，作者不收到举报通知 |

## 3. 功能范围

### 3.1 数据库

新增一次迁移 `20261101090324_add_reports`：

- 枚举 `ReportTargetType`：`STORY`。
- 枚举 `ReportReason`：`PRIVACY`、`CONTACT_INFO`、`HARASSMENT`、`ILLEGAL`、`OTHER`。
- 枚举 `ReportStatus`：`OPEN`、`DISMISSED`、`ACTIONED`。
- 枚举 `ReportResolution`：`DISMISS`、`REMOVE_STORY`。
- 表 `reports`：
  - `id UUID PK`
  - `reporter_id UUID NOT NULL` FK → `users(id)` `ON DELETE CASCADE`
  - `target_type ReportTargetType NOT NULL`
  - `target_id UUID NOT NULL`（本阶段只存 story ID；多态引用，不建 stories 外键）
  - `reason ReportReason NOT NULL`
  - `details VARCHAR(500) NULL`
  - `status ReportStatus NOT NULL DEFAULT OPEN`
  - `open_key VARCHAR(100) NULL UNIQUE`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `resolved_at TIMESTAMPTZ NULL`
  - `resolved_by_id UUID NULL` FK → `users(id)` `ON DELETE SET NULL`
  - `resolution_action ReportResolution NULL`
- 检查：
  - `details IS NULL OR btrim(details) <> ''`
  - `OPEN`：`open_key` 非空，`resolved_at`/`resolution_action` 为空。
  - `DISMISSED`：`open_key` 为空，`resolved_at` 非空，`resolution_action = DISMISS`。
  - `ACTIONED`：`open_key` 为空，`resolved_at` 非空，`resolution_action = REMOVE_STORY`。
- 索引：`(status, created_at)`、`(target_type, target_id)`、`(reporter_id, created_at)`。
- 不新增 `moderation_actions`、不复制故事正文、不回填。

### 3.2 后端接口

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| POST | `/api/v1/safety/reports` | 登录用户 | body `{ targetType: 'STORY', targetId, reason, details? }`；201 `{ id, status, createdAt }` |
| GET | `/api/v1/moderation/reports?status=OPEN\|ALL&limit=&offset=` | `ADMIN` | 举报队列；默认 `OPEN`，按创建时间升序 |
| POST | `/api/v1/moderation/reports/:id/decision` | `ADMIN` | body `{ action: 'DISMISS' \| 'REMOVE_STORY' }`；200 `{ id, status, resolvedAt }` |

规则：

- 未登录 401 `AUTH_REQUIRED`；
- 非 `ADMIN` 访问队列/裁决 403 `FORBIDDEN`；
- 故事不存在、未公开、已撤回、已下架：404 `RESOURCE_NOT_ACCESSIBLE`；
- 举报自己的故事：422 `VALIDATION_ERROR`（`targetId:self`）；
- 同一举报人已有 OPEN 举报：409 `REPORT_ALREADY_OPEN`；
- 举报已处理再裁决：409 `REPORT_STATE_CONFLICT`；
- 第 6 次/24 小时：429 `RATE_LIMITED`；
- `details` 超过 500 个 Unicode 字符或全空白：422 `VALIDATION_ERROR`；
- 管理员是故事作者：`DISMISS`/`REMOVE_STORY` 均 403 `FORBIDDEN`，举报保持 OPEN；
- 故事在举报后已不可见：队列 `story=null`；只允许驳回举报；`REMOVE_STORY` 返回 409 `STORY_STATE_CONFLICT`；
- `REMOVE_STORY` 下架成功但举报更新失败时，重试可按“故事已不可见”完成举报 `ACTIONED`。

### 3.3 DTO / 契约

- `CreateReportDto`：`targetType`、`targetId`、`reason`、`details?`。
- `ReportCreatedDto`：`id`、`status`、`createdAt`。
- `ReportDto`：`id`、`status`、`reason`、`details`、`createdAt`、`reporter { id, nickname }`、`target { type, story { id, title, body, topicTags } | null }`。
- `ReportListDto`：`items`、`limit`、`offset`。
- `ReportDecisionDto`：`action`。
- `ReportDecisionResponseDto`：`id`、`status`、`resolvedAt`。
- 不返回 email、authorId、坐标、密码、会话、内部备注。
- OpenAPI 路径从 45 增至 48；重新生成客户端。

### 3.4 Web

- `/discover/stories/:id`：登录用户可展开「举报这篇故事」；原因选择、补充说明 500 字、提交、成功/失败；匿名不显示。
- 新增 `/admin/moderation/reports`：ADMIN 举报队列、公开故事内容、驳回/下架确认、四态、390px、键盘。
- `/admin/moderation`：增加「查看举报」入口。
- 举报成功提示明确“处理前故事仍然公开”；不显示举报人信息给作者，不显示公开举报数。

## 4. 明确不做

- 私人明信片、共途、双城日记、个人记忆举报与证据读取；
- `RESTRICT` / `RESTRICTED` 写入口、平台封禁、用户限制；
- `MODERATOR` / `CURATOR` / 角色管理；
- 用户举报 target；
- `moderation_actions` 通用审计表；
- 通知、处理结果通知、举报申诉、附件、批量处理、自动审核；
- 举报后自动隐藏故事；
- 修改封锁、故事审核、投递、记忆、认证、会话或密码规则；
- 地图渲染技术；只验证下架后现有故事站与地图同步消失；
- 新依赖、消息队列、微服务或付费服务。

## 5. 工作拆分

- [x] `T18-01` 归档 TASK-017；任务卡、`specs/12` SEC-01 切片、`specs/00-index`、`docs/architecture`、`docs/testing` 口径。
- [x] `T18-02` RED：举报纯函数、状态机、限额、自举报/非公开/重复；集成接口 404；契约缺路径；E2E 缺入口。
- [x] `T18-03` 迁移与 Prisma：`reports` 表、枚举、检查、索引；清库顺序。
- [x] `T18-04` 后端：`ReportRepository`、`ReportService`、`POST /safety/reports`、ADMIN 队列、裁决、`StoryService.removeStoryForModeration`。
- [x] `T18-05` DTO、OpenAPI、客户端与契约（45 → 48）。
- [x] `T18-06` Web：故事详情举报表单、`/admin/moderation/reports`、入口、共享文案与状态。
- [x] `T18-07` 集成 / E2E / Smoke 补齐与旧回归。
- [x] `T18-08` 全量 `pnpm verify`、故障注入、证据归档、文档同步。

## 6. 验收条件

### AC-01 · 举报提交

Given 一篇公开城市故事；When 登录用户提交合法举报；Then 201 `OPEN`；自举报 422；未公开/已撤回/已下架 404；非法 targetType/reason/details 422；重复 OPEN 409；第 6 次 429；匿名 401；不创建明信片/共途/通知。

### AC-02 · 举报不自动定罪

Given 举报已创建；Then 故事仍在故事站与地图可见；作者看不到举报人、原因或内部备注；公开 API 不出现被举报标记、举报数或处理状态。

### AC-03 · 管理端队列

Given `ADMIN` 请求队列；Then 200，返回举报人昵称、原因、说明、时间、公开故事标题/正文/标签；匿名 401、普通用户 403；无 email/authorId/坐标/密码/会话；`status=OPEN|ALL` 与分页参数有效；故事已不可见时 `story=null`。

### AC-04 · 管理端裁决

Given 一条 OPEN 举报；When `DISMISS`；Then 举报 `DISMISSED`，故事仍公开；When `REMOVE_STORY`；Then 故事从故事站与地图消失，`story_review_actions` 新增 `REMOVE`，举报 `ACTIONED`；重复裁决 409；管理员是故事作者 403 且举报保持 OPEN；故事已不可见时只允许驳回。

### AC-05 · 数据库

只有一次新增迁移；空库可重放；`reports` 表、枚举、检查与索引存在；无数据回填；不修改既有业务表结构；测试库清库顺序包含 `reports`；数据库拒绝重复 OPEN key、非法状态/处理组合与空白 details。

### AC-06 · Web

故事详情已登录用户可举报；成功提示不声称已隐藏故事；错误可读；匿名无入口；ADMIN 举报页可列表、查看公开故事、驳回/下架；非 ADMIN 进入被拒绝；390px 无横向溢出；键盘可用。

### AC-07 · 安全

举报接口不接收 `reporterId`；管理员不能读取私人内容；举报人昵称只在 ADMIN 队列返回；`details` 不写日志；Vue 转义；新 POST 经过 Origin 校验；封锁、故事审核、送达与记忆权限不被绕过；`ADMIN` 不能处理自己故事的举报。

### AC-08 · 回归与门禁

TASK-001～017 全部测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行并 exit 0；故障注入后返回非 0 并恢复。

### AC-09 · 文档

`specs/12`、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、`tasks/current.md` 同步；明确私人内容举报、`RESTRICT`、`MODERATOR`、通知仍未实现。

## 7. 开发步骤

1. 文档口径与任务卡。
2. RED：纯函数、接口、契约、E2E。
3. 迁移与 Prisma Client。
4. 举报仓储、服务、控制器与故事下架复用。
5. DTO、OpenAPI 与契约。
6. Web 举报表单与 ADMIN 举报页。
7. 集成 / E2E / Smoke 与全量回归。
8. 故障注入、证据归档、文档同步。

## 8. 执行记录（已完成）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-01（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 代码变更 | 第 16 次迁移 `20261101090324_add_reports`；`reports` 表与 4 个枚举、检查与索引；`safety/domain/report.ts`、`ReportRepository`、`ReportService`；`POST /safety/reports`、`GET/POST /moderation/reports`；`StoryService.removeStoryForModeration`；`CreateReportDto` / `ReportDto` / 裁决 DTO；Web 故事详情举报表单、`/admin/moderation/reports`、`/admin/moderation` 入口、共享文案；OpenAPI/客户端/契约/E2E/Smoke |
| 新增 / 更新测试 | 后端单元 25 文件 / 166 用例（新增 1 文件 / 4 用例）；Web 单元 12 文件 / 80 用例（新增 1 文件 / 3 用例、API 客户端 +1）；集成 17 文件 / 174 用例（新增 1 文件 / 10 条）；契约 48 条路径（新增 3 条）；Playwright 28 用例（新增 1 条）；Smoke 26 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后再次 `pnpm verify` |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-018/final-verify.log`、`artifacts/verification/TASK-018/verify/2026-11-01T09-24-09-915Z` |
| 未通过 / 阻塞 | 无遗留阻塞。首次 E2E 举报按钮在成功态按预期隐藏导致重复举报步骤超时，改为刷新页面后重试；下架断言增加页面标题等待，避免列表未加载时误判为空 |
| 验收结论 | **DONE · PASS** |

### 8.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 举报提交 | 集成：匿名 401；公开故事 201；自举报 422；未公开 404；非法目标/原因/说明 422；重复 409；第 6 次 429；故事仍公开；不创建明信片/共途 | PASS |
| AC-02 举报不自动定罪 | 举报后公开列表与详情仍可见；响应无举报标记；作者/公众接口不返回举报人、原因或处理状态 | PASS |
| AC-03 管理端队列 | 匿名 401；普通用户 403；ADMIN 200；返回举报人昵称、原因、说明、公开故事标题/正文/标签；OPEN/ALL 与分页；故事撤回后 `story=null`；无 email/authorId/坐标/密码/会话 | PASS |
| AC-04 管理端裁决 | DISMISS 保持故事；REMOVE_STORY 使故事从故事站与地图消失，`story_review_actions` 新增 REMOVE，举报 ACTIONED；重复裁决 409；管理员是作者 403；故事已不可见 REMOVE_STORY 409 | PASS |
| AC-05 数据库 | 第 16 次迁移；`reports` 表、4 个枚举、检查与索引；空白 details、重复 open key、非法状态组合被数据库拒绝；无既有业务表结构变更 | PASS |
| AC-06 Web | E2E：举报表单、重复举报提示、ADMIN 举报页、驳回后故事仍公开、下架后故事消失、非 ADMIN 进入 `/forbidden`、390px 无溢出 | PASS |
| AC-07 安全 | 举报不接收 reporterId；仅 ADMIN 队列；管理员不能处理自己故事；不读取私人内容；响应无 email/authorId/坐标/密码/会话；Vue 转义、Origin 与认证回归 | PASS |
| AC-08 回归与门禁 | 单元 166、Web 80、集成 174、契约 48、E2E 28、Smoke 26 全部通过；`pnpm verify` 9/9 PASS；故障注入 integration/Smoke FAIL、E2E 单跑 FAIL、exit 1 | PASS |
| AC-09 文档 | `specs/12` SAFETY-10、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步 | PASS |

补充说明：

- RED：纯函数缺失时单元测试失败（`red/red-report-unit.log`）；接口/表未实现时集成 10 条失败（`red/red-report-api.log`）；E2E 缺举报按钮（`red/red-report-e2e.log`）。
- 失败证明：临时让 `removeStoryForModeration` 直接返回、不执行下架后，`pnpm verify` 在 integration/Smoke 判 FAIL、exit 1；补齐 E2E 等待后，同一注入下 E2E 单跑 FAIL；日志 `red/verify-failure-proof.log`、`red/red-report-e2e-failure-proof.log`。恢复后全量门禁 9/9 PASS。
- 设计：只支持 `STORY`；举报不自动隐藏；管理员不能处理自己故事的举报；下架复用故事审核事务与审计；不新增 `moderation_actions`。
- 迁移：第 16 次迁移；开发库如未升级需运行 `pnpm db:migrate`。
- 仍未实现：私人内容举报、`RESTRICT`、`MODERATOR`、通知、举报申诉/附件/自动审核。

## 9. 下一步

完成 TASK-018 后，建议下一任务从私人内容举报证据流程、`RESTRICT`、通知或角色扩展中选择，待批准。不自动进入下一任务。

# Somewhere · AI 辅助开发工程规范

> 适用：能读取仓库文件的编码代理（Codex、DeepSeek Harness、CodeBuddy 等）。
> 状态：**代码已落地**。本文件是协作约束，不是功能清单；实现事实以代码、`README.md` 与 `specs/00-index.md` 为准。
> 核心原则：**短规则导航、Spec 驱动、测试先行、独立验收、可追溯变更。**

## 0. 项目是什么

Web 优先的慢社交产品：用按城市距离延迟送达的明信片、城市故事与「共途」交换生活片段，在纪念册中保存有权限边界的记忆。

四个固定主导航（`apps/web/src/app/navigation.ts`）：

| 导航 | 归属 |
|---|---|
| 邮局 | 新来信、在途、继续写信、通信档案 |
| 发现 | 城市故事、世界记忆地图、世界来信、相遇推荐；善意接力（未实现） |
| 共途 | 旅程、写明信片、续程 / 停泊、信友 |
| 纪念册 | 双城日记、私人手记、共同手帐（书房 / 年册 / 书页 / 阅读器） |

**核心区别**：信友 = 双方同意的长期联系授权；共途 = 可完成、停泊、归档的共同经历，短暂相遇也算完整体验；书房 = 独立于前两者的共同创作授权，不授予邮局寄送权限。

## 1. 进入仓库后的阅读顺序（每次任务必须遵守）

1. `AGENTS.md`：最高层协作与不变量。
2. `tasks/current.md`：唯一当前任务；为空或已完成时先报告，不擅自启动新功能。
3. `docs/architecture.md`、`docs/testing.md`：边界与门禁。
4. `specs/00-index.md` 及本次任务涉及的 `specs/*.md`：需求事实源；按需查 `docs/adr/` 的决策记录。
5. 真实代码、已有测试、迁移、`git status`；**已运行的结果比文档预计结果更可信**。

冲突处理：用户本轮明确要求 > 安全与权限不可变约束 > `tasks/current.md` 已批准范围 > 功能 Spec > 架构与测试约定。产品约束冲突时报告，不猜测改需求。

### 代码位置速查

| 要找什么 | 路径 |
|---|---|
| 后端模块 / 端点 | `apps/api/src/modules/<domain>/`；模块清单 `apps/api/src/app.module.ts` |
| 数据模型 / 迁移 / seed | `apps/api/prisma/schema.prisma`、`prisma/migrations/`（40 条）、`prisma/seed.ts` |
| API 契约 | `apps/api/openapi.json`（91 条路径）+ `packages/api-client/src/generated.ts`（DTO 为权威源） |
| 投递 Worker / 工具 | `apps/api/src/worker/`、`apps/api/src/tools/`、`apps/api/scripts/` |
| 前端路由 / 导航 / 守卫 | `apps/web/src/app/`（`router.ts`、`navigation.ts`、`chunk-recovery.ts`、`components/`） |
| 前端页面 / 组件 | `apps/web/src/features/<feature>/views/`、`features/<feature>/components/`、`shared/ui/` |
| 全站样式 / 设计 token | `apps/web/src/shared/styles/`；组件规范见 `docs/design.md`、`docs/design-post-office.md` |
| 测试 | `apps/api/test/`、`apps/web/tests/`、`tests/{e2e,contract,architecture,smoke}/` |
| 门禁脚本 | `scripts/verify.mjs`、`scripts/check-web-bundle.mjs`、`scripts/check-web-css.mjs`、`scripts/check-test-focus.mjs` |
| 视觉与技术决策 | `docs/adr/`；架构变更程序见 `docs/architecture.md` §11 |

## 2. 技术路线与工程约定

- Web：Vue 3 + TypeScript strict + Vite + Vue Router + Pinia；样式为自有 token + Tailwind v4 工具层 + shadcn-vue 原语（UI-TW-01 起渐进迁移）+ `<style scoped>`；图标为自绘 SVG 与 @lucide/vue。
- API：NestJS 11 模块化单体，REST `/api/v1`，DTO + Swagger 生成 OpenAPI，Web 类型自动生成，禁止手写另一套模型。
- 数据：PostgreSQL 17 + Prisma 6 显式迁移；异步送达为数据库持久化 + 同仓库独立 Worker 进程（无 Redis / 消息队列）。
- 测试：Vitest（单元 / HTTP 集成）、Playwright 黑盒 E2E、Node smoke；命令见 `package.json` 与 `docs/testing.md`。
- 包管理：pnpm 12.15.0（`packageManager` 锁定）、Node ≥ 22.12、lockfile 已提交。
- 依赖方向：`Controller → Service → Domain → Repository`，跨模块只依赖对方导出的 Reader / Policy / Service；边界由 `pnpm test:architecture` 强制。

禁止：忽略 TypeScript 错误、为通过测试删除断言、滥用 `any`、前端直接操作数据库、跨模块访问他人表、把私信当公开故事返回。

## 3. AI 开发工作流（每个任务都执行）

**先读 → 对齐规范 → 先写失败测试 → 最小实现 → 旁路验证 → 复盘。**

1. `DISCOVER`：只读检查仓库、当前任务、依赖 Spec、现有测试与 `git status`，列出将修改的文件与风险。
2. `SPEC`：把验收项映射到功能规范；需求不完整时记录假设与阻塞，不擅自扩模块。
3. `RED`：先加行为测试，确认因目标行为缺失而失败；不能用语法错误制造假红灯。
4. `GREEN`：最小实现，保持接口契约、权限、时间规则一致。
5. `REFACTOR`：只重构本次触及范围，遵守依赖方向。
6. `VERIFY`：先针对性测试，再跑 `docs/testing.md` 规定的回归与 `pnpm verify`。
7. `REPORT`：按「变更文件 / 实际命令与结果 / 未运行项 / 风险 / 后续建议」总结，不把计划写成已通过。

**一轮只完成一个明确任务。** 未经同意不进入下一阶段、不替换技术栈、不引入大型新子系统。

## 4. 不能破坏的产品不变量

1. 投递时间只由服务端基于**城市级距离**计算，客户端无法提前开信；邮路只是象征，不是真实轨迹（`modules/delivery/domain/distance.ts`）。
2. 明信片送达前，任何读取接口都不得泄露正文给收件人（`modules/postcard/domain/visibility.ts`）。
3. 不显示公开已读回执、在线状态、连续回信打卡或催促回复。
4. 城市故事与世界记忆地图**共用已审核故事数据源**；未审核故事、私人记忆绝不对外可见。
5. 停泊不等于删除历史；已在途的信默认按既定时间送达，安全拦截优先。
6. 共途状态、通信授权、记忆可见性是**不同维度**；结束关系不自动公开或擦除记忆。
7. 信友关系必须双方同意，不因完成共途自动成立。
8. 善意接力**不要求回信、不建立债务**，也不能绕过封锁（当前未实现，实现时同样适用）。
9. 用户位置只处理公开同意的城市级信息，不收集精确住址与实时定位。
10. 所有公开内容都经历审核；封锁 / 举报 / 权限校验由后端执行。
11. 角色与认证域采用**四重物理隔离**（roles-p0 基线，见 `specs/15-roles-and-permissions.md`、`docs/roles_dev_spec.md` 与 `docs/adr/0015`；核心底座已随 `roles-p0/02` 于 2026-12-04 落地，能力限制单与审计中心等仍待后续票据）：C 端 `users` 与后台 `admins` 物理分表，管理员细分 `SUPER_ADMIN | CONTENT_MODERATOR`；独立 JWT Secret（`USER_JWT_SECRET` / `ADMIN_JWT_SECRET`）、独立 Cookie（`user_token` / `admin_token`）、互斥守卫（`UserAuthGuard` / `AdminAuthGuard`）。管理员**禁止参与前台社交**（无个人名片、无寄收信 / 共途 / 纪念册能力），且不构成私人内容直通权限：不得查看他人邮箱，也不得无条件读取私人明信片、共同日记、私人手记或共同手帐；角色 / 权限变更必须审计。
12. 共同手帐、私人手记、隐藏附页一律是**私人内容**：不进入公开故事 / 地图 / 世界来信数据源，不产生公开链接或分享；合册只固定当时的页面集合，不改变可见性。

权威细则：`specs/05-postcards-delivery.md`、`09-shared-passage.md`、`11-memories.md`、`12-safety-and-moderation.md`、`15-roles-and-permissions.md`、`docs/adr/0004`～`0012`、`0015`～`0016`。

## 5. 改动范围和审批门槛

允许自主完成：当前任务内的代码、单元 / 集成 / E2E 测试、对应 Spec 的最小同步修订、仅文档的过期修正。

**必须先取得用户明确同意**：扩大任务范围或改变 P0/P1/P2；删除业务数据、破坏性迁移、生产操作；修改隐私 / 匿名性 / 公开范围 / 权限 / 送达规则；引入付费服务、生产凭据、新基础设施或大型依赖；重写产品世界观、四个导航或共途 / 信友定义。

任何操作都不得提交 `.env`、密钥、私人通信内容或测试账号明文密码。

## 6. 测试门禁与防退化约束

- 变更业务前保留旧行为回归用例；新增能力必须带新规范与可验证断言。
- **测试从外部观察系统**：Playwright / HTTP 黑盒用例不得调用生产 Service 内部 helper 兜底。
- 业务代码、API Schema、权限或数据模型变更时，必须跑受影响旧测试 + 新测试。
- 失败必须定位根因；禁止 `skip` / `only` / 静默吞异常 / 仅更新快照掩盖回归。
- 全量门禁是 `pnpm verify`（11 步，失败返回非 0）；`pnpm test:visual` 为手动视觉基线，不进 verify。仅改文档时不得声称跑过应用测试，可做链接 / 目录 / 术语一致性检查。
- 长期范围边界：**不展开共途邀请的专项测试，不展开二维/三维地图实现方案**；保留产品能力与数据安全边界。

## 7. 文档与代码同步

| 文档 | 只负责 |
|---|---|
| `specs/<feature>.md` | 行为、状态、错误、权限、验收（需求事实源） |
| `docs/architecture.md` | 层次、模块、持久化、对外接口约束、路由表、ADR 索引 |
| `docs/testing.md` | 测试分层、门禁、旁路回归规则 |
| `docs/design*.md` | 视觉、token、组件规范 |
| `docs/adr/` | 一次性技术决策与取舍；**不是当前实现清单** |
| `README.md` | 启动、门禁命令、安全基线、代码定位 |
| `tasks/current.md` | 当前已批准任务；历史实测放 `tasks/archive/` 与 `artifacts/verification/` |

功能规范模板：目标 / 范围及优先级 / 用户流程 / 状态与规则 / 数据模型 / API / 权限与异常 / 可验证验收 / 依赖与非目标。**不要在规范或架构文档里追加任务流水账**；已知边界写进规范末尾的「当前边界」，实测数字指向 `tasks/current.md`。

## 8. 完成定义与最后输出格式

只有验收条件有证据且必须执行的检查全部通过，才标记 DONE。

```text
任务：TASK-XXX
状态：DONE / PARTIAL / BLOCKED
变更：...
实现到的验收项：AC-01 ...（每条附证据）
实际执行：pnpm ... → PASS/FAIL（附命令、退出码）
未执行：...（原因）
风险/遗留：...
Spec/架构/测试文档同步：...
下一步：等待新的任务指令
```

## 9. 代理平台适配

`AGENTS.md` 是项目指导，不是强制安全沙箱。若运行环境禁用自动读取，启动时显式要求代理先读第 1 节列出的文件；不要依赖平台隐式记忆代替仓库规范。

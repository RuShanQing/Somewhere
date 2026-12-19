# Somewhere · AI 协作规范

> 代码已落地。实现事实以源码、`specs/00-index.md`、`README.md` 与实际运行结果为准；本文件只保留短导航与不可变约束。

## 0. 产品与导航

Web 优先慢社交：按城市距离延迟送达的明信片、城市故事、共途与纪念册（`apps/web/src/app/navigation.ts`）。

- **邮局**：新来信、在途、继续写信、通信档案
- **发现**：城市故事、世界记忆地图、世界来信、相遇推荐；善意接力（未实现）
- **共途**：旅程、写明信片、续程/停泊、信友
- **纪念册**：双城日记、私人手记、共同手帐（书房/年册/书页/阅读器）

核心区别：**信友** = 双方同意的长期联系授权；**共途** = 可完成/停泊/归档的共同经历；**书房** = 独立共同创作授权，不授予邮局寄送权。

## 1. 阅读顺序与代码定位

1. `AGENTS.md` → `tasks/current.md`（为空或已完成先报告，不擅自开新功能）→ `docs/architecture.md`、`docs/testing.md` → `specs/00-index.md` 及相关 Spec → 源码、测试与 `git status`。
2. 冲突优先级：用户本轮明确要求 > 安全与权限不变量 > `tasks/current.md` 范围 > Spec > 架构与测试约定。

| 关注点 | 路径 |
|---|---|
| 后端模块 / 清单 | `apps/api/src/modules/<domain>/`、`apps/api/src/app.module.ts` |
| 数据 / 迁移 / 契约 | `apps/api/prisma/`、`apps/api/openapi.json`、`packages/api-client/src/generated.ts` |
| Worker / 前端 | `apps/api/src/worker/`、`apps/web/src/app/`、`features/<feature>/`、`shared/` |
| 测试与门禁 | `apps/api/test/`、`apps/web/tests/`、`tests/`、`scripts/{check-l0,test-l1,verify,verify-release,check-web-bundle,check-web-css,check-docs-integrity}.mjs` |

## 2. 技术约定与工作流

- Web：Vue 3 + TS strict + Vite + Pinia；自有 token + Tailwind v4 + shadcn-vue + `<style scoped>`；图标为自绘 SVG 与 @lucide/vue。
- API：NestJS 11 `/api/v1`，DTO + Swagger → OpenAPI → 自动生成 Web 类型；PostgreSQL 17 + Prisma 6 显式迁移 + 独立 Worker（无 Redis / MQ）。
- 包管理：pnpm（`package.json` 锁定）、Node ≥ 22.12；依赖方向 `Controller → Service → Domain → Repository`，跨模块仅依赖导出 Reader / Policy / Service（`pnpm test:architecture` 强制）。
- 禁止：忽略 TS 错误、删断言凑绿灯、滥用 `any`、前端直连库、跨模块访问他人表、把私信当公开故事返回。
- 流程：**DISCOVER → SPEC → RED → GREEN → REFACTOR → VERIFY → REPORT**；一轮只做一个明确任务。

## 3. 不可破坏的产品不变量

1. 投递时间仅由服务端按城市级距离计算，客户端不可提前开信（`modules/delivery/domain/distance.ts`）。
2. 明信片送达前，任何读接口不得向收件人泄露正文（`modules/postcard/domain/visibility.ts`）。
3. 不显示公开已读回执、在线状态、连续打卡或催促回复。
4. 城市故事与世界记忆地图共用已审核数据源；未审核与私人内容绝不公开。
5. 停泊不删历史；在途信件默认按期送达，安全拦截优先。
6. 共途状态、通信授权、记忆可见性相互独立；结束关系不自动公开或擦除记忆。
7. 信友关系须双方同意，不因完成共途自动成立。
8. 善意接力（未实现）不要求回信、不建债务、不绕过封锁。
9. 位置仅处理城市级公开信息，不收集精确住址与实时定位。
10. 公开内容必经审核；封锁 / 举报 / 权限校验均由后端执行。
11. 前后台四重物理隔离（`specs/15-roles-and-permissions.md`、`docs/adr/0015`）：`users` / `admins`（`SUPER_ADMIN | CONTENT_MODERATOR`）分表、双 JWT Secret、双 Cookie（`user_token` / `admin_token`）、互斥守卫；管理员禁参前台社交，不得看他人邮箱或无条件读私人内容，权限变更必审计。
12. 共同手帐、私人手记、隐藏附页一律私人：不进公开源、不生成公开链接，合册不改变可见性。

## 4. 审批门槛

可自主完成：当前任务内代码、测试、对应 Spec 最小同步、过期文档修正。
**须先获用户确认**：扩范围/改优先级、删数据/破坏性迁移/生产操作、改隐私/权限/公开范围/送达规则、加付费服务/凭据/基础设施/大型依赖、重写世界观或导航。禁止提交 `.env`、密钥、私人通信或明文密码。

## 5. 测试分层与门禁

- **L0（≤5s，`pre-commit`）**：`pnpm check:l0`（`--types` 含受影响包 typecheck，`--all` 全量）。
- **L1（≤1min，`pre-push`）**：`pnpm test:l1`（按变更域跑定向单测、契约与可选集成/`--e2e`）。
- **L2（CI / 合入前）**：`pnpm verify`（17 步全量门禁，含 L0 静态检查、棘轮、构建、体积/CSS、单元/集成/契约/架构/E2E/smoke）；`.github/workflows/ci.yml`。
- **L3（发版前）**：`pnpm verify:release`（含迁移重放、分片报告、媒体审计、泄漏扫描）；`pnpm test:visual` 为手动基线，不进 verify。
- 长期约束：外部黑盒测试禁调生产 Service 内部 helper；禁 `skip` / `only` / 静默吞异常；仅改文档时不得宣称跑过应用测试；**不展开共途邀请专项测试与二维/三维地图渲染实现**。

## 6. 文档分工与收尾格式

| 文档 | 职责 |
|---|---|
| `specs/*.md` | 需求事实源（行为、状态、权限、验收）；勿写任务流水账 |
| `docs/architecture.md` / `docs/testing.md` / `docs/design*.md` | 架构边界 / 测试契约 / 视觉规范 |
| `docs/adr/` | 一次性决策快照（不随代码改写） |
| `README.md` / `tasks/current.md` | 启动与门禁命令 / 唯一当前任务（历史归 `tasks/archive/`） |

收尾输出：`任务 / 状态（DONE|PARTIAL|BLOCKED）/ 变更 / 验收项与证据 / 实际执行命令与退出码 / 未执行及原因 / 风险与遗留 / 文档同步 / 下一步`。

# Somewhere · 慢社交 Web

Web 优先的慢社交产品：按城市距离延迟抵达的明信片、已审核的城市故事、相遇推荐、世界来信，以及可完成 / 停泊 / 归档的「共途」，记忆保存在有权限边界的纪念册。

**当前状态**（2026-12-24）：四个主导航闭环、共途 3.0（`PASS3-01`～`04b`）、纪念册 2.0（书房 / 年册 / 书页 / 阅读器 / 媒体卡 / 珍藏 / 合册 / 结束书房 / 隐藏附页 / 脱敏归档导出）、世界来信（`A-04` 36 篇公有领域声明式种子库 + 后台上下架 + 离线静态相似推荐）、`pgvector` 语义相遇与故事检索、前后台四重物理隔离与治理台（`ROLES-P0-01`～`12`、`ROLES-P1-01`～`09`）均已实现；最新全量门禁实测见 `tasks/current.md`。**产品发布判定 NO-GO**：`O-01`～`O-10` 仍待产品裁定，邮箱验证 / 重置密码仅接入内存替身（`InMemoryMailService`，未接真实发信服务），媒体仍是本地可审计替身（默认关闭、无病毒扫描 / 对象存储），书册无审核 / 举报通道且无书页修订历史表，阻塞项见 `tasks/release-gate/`。

| 想知道 | 看哪里 |
|---|---|
| 当前任务与最新实测 | `tasks/current.md` |
| 协作规则与产品不变量 | `AGENTS.md` |
| 功能范围与验收 | `specs/00-index.md` |
| 架构、模块、表、路由 | `docs/architecture.md` |
| 测试分层与命令契约 | `docs/testing.md` |
| 视觉与组件规范 | `docs/design.md`、`docs/design-post-office.md` |
| 接口 | `apps/api/openapi.json`（127 条路径）、`packages/api-client/src/generated.ts` |
| 历史证据 | `tasks/archive/`、`artifacts/verification/`（不入 Git） |

## 快速开始

前置：Node ≥ 22.12、pnpm 12.15.0、PostgreSQL 17、本机 Chrome（Playwright 用 `channel: chrome`）。媒体上传另需系统 `ffmpeg` / `ffprobe`。

一键本地启动（自动补齐 `.env` 模板、校验 / 拉起本机 PostgreSQL、执行建库 / 迁移 / 种子，并同时托管 API、Web 与投递 Worker，`Ctrl+C` 统一退出）：

```bash
pnpm dev:quick
# 仅做环境与端口预检：pnpm dev:quick -- --check-only
# 常用参数：--no-worker / --no-seed / --no-db / --open / --api-port 4319 / --web-port 5291
```

如需分步手动执行：

```bash
pnpm install --frozen-lockfile
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm db:setup          # 创建隔离的开发 / 测试数据库（需要 psql）
pnpm db:deploy         # 应用 apps/api/prisma/migrations（59 条）
pnpm db:seed           # 49 条城市目录 + 演示账号（只用 .env 虚构配置）
pnpm seed:world-letters # 幂等导入 36 篇世界来信公有领域种子库与离线静态向量
pnpm dev               # 同时启动 API 与 Web
# 另开终端启动投递 Worker（API dev 默认走 SWC 增量监听，dev:nest 为 Nest CLI 回退，build 保留 nest build）
pnpm --filter @somewhere/api build && pnpm --filter @somewhere/api worker
# 启用仓库内置 Git hooks（pre-commit L0 / commit-msg / pre-push L1）
pnpm hooks:install
```

| 端口 | 用途 | 环境变量 |
|---|---|---|
| 4301 | API（`/api/v1`，健康检查 `/api/v1/health`，Swagger `/api/docs` 仅非生产） | `PORT` |
| 5273 | Vite 开发服务器（`/api` 代理到 API） | `VITE_API_PROXY_TARGET` |
| 4273 | `vite preview` / smoke 临时进程 | `apps/web/vite.config.ts` |

本地媒体上传默认关闭（fail-closed）：需在未跟踪的 `apps/api/.env` 显式 `MEDIA_UPLOAD_ENABLED=true`；生产保持关闭，且必须配置 `MEDIA_STORAGE_DIR` 才能启动。

写信候选收件人 = `POSTCARD_DEMO_RECIPIENT_EMAILS` 白名单 ∪ 当前有效信友；共途内写信 / 回信由服务端共途上下文决定，不开放用户搜索。

## 质量门禁

`pnpm verify` 串行执行 17 步并把日志写入 `artifacts/verification/<TASK-ID>/verify/<时间戳>/`（任务号取 `tasks/current.md` 首个 `TASK-\d{3}`，可用 `VERIFY_TASK` 覆盖；E2E 用 `E2E_TASK`）。任一失败返回非 0。远端 CI 配置见 `.github/workflows/ci.yml`。

```bash
# L0（≤5s，pre-commit 自动触发） / L1（≤1min，pre-push 自动触发）
pnpm check:l0          # 变更文件 lint + 静态护栏（--types 含受影响包 typecheck，--all 全量）
pnpm test:l1           # L0 + 类型 + 按变更域定向单测、契约与可选集成 / --e2e
pnpm hooks:install     # 设置 core.hooksPath=.githooks

# L2 全量门禁与子命令
pnpm lint              # ESLint（TS + Vue）
pnpm typecheck         # api-client / api / web 严格类型检查
pnpm build             # Nest 编译 + Vue 构建
pnpm check:web-bundle  # 产物体积预算：entry ≤160KB、JS ≤990KB、CSS 入口 ≤36KB、CSS 总量 ≤130KB
pnpm check:web-css     # 全局样式分层护栏（入口只 import、分片 ≤300 行、单组件 class 棘轮）
pnpm check:test-focus  # skip / only / todo 禁用标记扫描
pnpm check:migrations-static # 迁移链手写 partial unique index 与破坏性 SQL 守卫
pnpm check:e2e-hygiene # E2E 静态卫生（禁绕过登录助手与长 waitForTimeout）
pnpm check:docs        # 活跃文档断链、AGENTS.md ≤8KB 与预算一致性校验
pnpm check:ratchets    # 源码行数、裸 throw new Error 与无注释吞错棘轮（只降不升）
pnpm test:unit         # API + Web Vitest
pnpm test:integration  # NestJS HTTP + 真实测试 PostgreSQL
pnpm test:contract     # OpenAPI 与生成客户端逐字节一致
pnpm test:architecture # 层次依赖、跨模块导入、浏览器存储禁令
pnpm test:e2e          # Playwright 黑盒路径（复用最新 api dist，跳过重复构建）
pnpm test:e2e:fast     # E2E_CAPTURE=0 快速黑盒回归
pnpm test:e2e:acceptance # E2E_CAPTURE=1 多视口验收截图留证
pnpm test:smoke        # 构建产物 + 真实 HTTP 冒烟
pnpm verify            # 以上 17 步全量门禁

# L3 发版前 / 辅助命令
pnpm verify:release    # L2 + 迁移演练 + 体积分片 + 媒体审计 + 泄漏扫描
pnpm diagnostics:collect # 收集脱敏本地诊断 JSON 至 artifacts/diagnostics/
pnpm report:web-bundle # 体积分片报告
pnpm verify:migrations # 隔离 scratch 库全量重放 + pg_dump / pg_restore 演练
pnpm bench:l3          # L3 大样本延迟基准（隔离测试库 150 书页 + 1000 明信片 + Worker 单轮，默认跑完清理）
pnpm test:visual       # 视觉基线（手动，9 个用例 / 12 张图，只对生成它的机器有效）
```

测试环境要求：`TEST_DATABASE_URL` 必须指向库名含 `test` 的本机库，脚本拒绝生产 / 非测试库；集成与 E2E 前执行 `prisma migrate deploy`，E2E 会清空测试库业务数据但保留城市目录；E2E 需要本机 Chrome，改用自带浏览器需 `pnpm exec playwright install chromium` 并移除 `tests/e2e/playwright.config.ts` 的 `channel: 'chrome'`。

## 代码位置

| 关注点 | 路径 |
|---|---|
| Nest 模块清单 | `apps/api/src/app.module.ts`；模块在 `apps/api/src/modules/<domain>/` |
| 数据模型、59 条迁移、seed | `apps/api/prisma/`（`schema.prisma`、`migrations/`、`data/cities.json`、`seed.ts`） |
| 投递策略、Worker、一次性工具 | `apps/api/src/modules/delivery/`、`apps/api/src/worker/`、`apps/api/src/tools/` |
| API 契约与生成客户端 | `apps/api/openapi.json`、`packages/api-client/src/generated.ts`、`scripts/generate-api-client.mjs` |
| 路由、导航、守卫、失败恢复 | `apps/web/src/app/`（`router.ts`、`navigation.ts`、`chunk-recovery.ts`、`components/`） |
| 各功能页面 | `apps/web/src/features/<feature>/views/`、`apps/web/src/features/<feature>/components/` |
| 共享组件、样式、store、API 客户端 | `apps/web/src/shared/`（`ui/`、`styles/`、`stores/`、`api/`） |
| 测试分层 | `apps/api/test/`、`apps/web/tests/`、`tests/{e2e,contract,architecture,smoke}/` |
| 视觉与设计决策 | `docs/design*.md`、`docs/adr/` |
| 功能规范 / 当前任务 / 归档 | `specs/00-index.md`、`tasks/current.md`、`tasks/archive/` |

## 安全基线

- Argon2id 密码哈希；C 端会话为 `USER_JWT_SECRET` 签名 JWT，经 `HttpOnly + SameSite=Lax` Cookie `user_token` 下发（生产强制 `Secure`），`sessions` 表仅存 `jti` 与过期时间并每请求校验吊销；登录为单活动会话，顶替旧会话会触发 `ACCOUNT_SECURITY` 通知；自助改密 / 重置密码 / 邮箱核验使用短效单次哈希令牌（`account_tokens`），发信层当前为本地内存替身（`InMemoryMailService`），尚未接入生产 SMTP。
- 注册 / 登录响应不返回 email，只有 `/auth/me` 返回本人 email；写请求执行 Origin 白名单校验；结构化日志不记录请求体、Cookie、邮箱或密码。
- 城市只保存中心坐标，公开城市接口不返回经纬度；不收集住址、实时定位、通讯录。
- 前端不使用 `localStorage` / `sessionStorage` 保存会话或正文（架构检查强制）。
- `deliverAt` / `sentAt` / 城市快照全部由服务端生成，客户端时间字段由 DTO 白名单拒绝；`IN_TRANSIT` 的列表、档案、收件箱与详情都不向收件人返回正文；`RESTRICTED` 双方都读不到正文。
- 每账号滚动 24 小时最多成功寄出 10 张；收件人不开放用户搜索。
- 前后台四重物理隔离：C 端 `users` 无角色，管理员在独立 `admins` 池（`SUPER_ADMIN | CONTENT_MODERATOR`），独立 JWT Secret 与 Cookie（`user_token` / `admin_token`）互斥；管理员审核故事、处理举报，账号池仅 `SUPER_ADMIN` 可维护，但不能读私人内容或他人邮箱；账号变更写入 `admin_account_audit_logs` 审计。管理员初始化：`pnpm --filter @somewhere/api admin:init`（非生产）。
- 私人明信片举报由收件人发起，冻结 300 字证据快照（30 天时效、读取只追加审计），裁决可写入 `RESTRICT_POSTCARD`；工作人员不能处理自己参与的内容。
- 站内通知（13 类中性事件）只存枚举与最小资源索引，不含正文、昵称、城市或寄件人；跳转后仍走各资源原有权限。`POSTCARD_RESTRICTED` 经服务端随机延迟窗口（缺省 30 分钟～6 小时）脱敏派发：`SYSTEM` 目标 + 随机 UUID，不含信件 ID / 送达时间 / 收件人标识；未到 `deliverAfter` 的通知对列表 / 未读数 / dismiss 完全不可见。
- 共同手帐与私人手记是私人内容：书册没有公开链接或外链分享，服务端按书房成员 / 作者逐请求鉴权；私人手记与终态年度书册（`SEALED` / `FROZEN_UNSEALED` / `CLOSED_UNSEALED`）支持脱敏静态归档导出（`Cache-Control: no-store`，每次实时回表复检明信片合规状态）。

错误响应统一 `{ "code", "message", "requestId" }`；错误码与 HTTP 语义见 `apps/api/src/common/`。

## 明确不做（当前阶段）

日记 / 共途 / 私人手记与书册举报与申诉、用户级通用处置、通知偏好与生产邮件投递（当前密码重置 / 邮箱验证仅使用 `InMemoryMailService` 内存替身）、批量已读与实时推送、设备会话管理 / 账号删除 / OAuth、资料可见性分级与公开资料页、按邮箱查找用户、双城日记删除与导出、图片票根导出与公开旅程、地图渲染技术（引擎 / 瓦片 / 二维三维）、显示城市 / 上地图开关、匿名作者与 30 天轮换、`CURATOR` 角色与精选专题、书页修订历史表、生产病毒扫描 / 对象存储 / 生产凭据。

没有 `POST /passages`（共途由故事 / 续程 / 相遇邀请在对方接受后创建，或由有效信友经 `POST /api/v1/penpals/:counterpartId/passages` 直接开启）；`ONE_OFF` 由 Worker 在双方各一封送达后自动完成，`ONGOING` 在双方各至少送达 1 封（`bilateral_delivered_at IS NOT NULL`）后可经 `POST /api/v1/passages/:id/complete` 手动完成。测试夹具可用非生产脚本 `apps/api/scripts/seed-passage.mjs`。

# Somewhere · 测试与独立验收规则

> 本文件只写**长期规则与命令契约**。各任务的实测计数、截图与验收映射属于历史记录，放 `tasks/archive/` 与 `artifacts/verification/`；最新一次全量基线见 `tasks/current.md`，不要追加到本文件。

## 1. 测试的目标

不是证明 AI 写出了「像样的代码」，而是**从业务外部检验规则有没有被守住**，尤其防止改新功能时弄坏旧功能。

四个证据层次：

1. **静态**：lint、TypeScript、产物体积、依赖方向。
2. **单元**：距离算法、状态转移、权限决策纯函数、Vue 组件。
3. **集成 / 契约**：真实数据库事务、NestJS HTTP、OpenAPI 响应约定。
4. **旁路黑盒**：浏览器或公开 HTTP 操作运行中的系统，不依赖生产 Service 的私有函数。

TDD 的 `RED → GREEN → REFACTOR` 用于写新功能；旁路回归是额外守门人，不能被「单测绿了」替代。

## 2. 命令契约

| 命令（仓库根） | 行为 | 实现位置 |
|---|---|---|
| `pnpm install --frozen-lockfile` | 依赖可复现 | `pnpm-lock.yaml` |
| `pnpm lint` | 全仓库 ESLint（TS + Vue） | `eslint.config.mjs` |
| `pnpm typecheck` | 前后端 + api-client 严格类型检查 | 各包 `tsconfig*.json` |
| `pnpm build` | Nest 编译 + Vite 构建 | `apps/api/nest-cli.json`、`apps/web/vite.config.ts` |
| `pnpm check:l0` | L0 静态检查（≤5s，`pre-commit`）：变更文件 ESLint、聚焦标记、CSS、迁移静态守卫、文档一致性、E2E 卫生、L1 映射与架构边界（`--types` 含 typecheck，`--all` 全量） | `scripts/check-l0.mjs` |
| `pnpm test:l1` | L1 局部快测（≤1min，`pre-push`）：L0 + 类型 + 按变更域定向单测、契约与可选集成 / `--e2e` | `scripts/test-l1.mjs` |
| `pnpm hooks:install` | 启用 `.githooks/{pre-commit,commit-msg,pre-push}`（`core.hooksPath`） | `package.json` |
| `pnpm check:web-bundle` | 产物体积预算（忽略 sourcemap）：entry ≤160 KB、JS ≤990 KB、CSS 入口 ≤36 KB、CSS 总量 ≤130 KB（单一来源：`scripts/check-web-bundle.mjs`） | `scripts/check-web-bundle.mjs` |
| `pnpm check:web-css` | 全局样式分层护栏 | `scripts/check-web-css.mjs`、`scripts/web-css-allowlist.json` |
| `pnpm check:test-focus` | `skip` / `only` / `todo` 禁用标记扫描，命中非 0（已进 verify） | `scripts/check-test-focus.mjs` |
| `pnpm check:migrations-static` | 手写 partial unique index 与破坏性 SQL 静态守卫（已进 verify） | `scripts/check-prisma-migrations.mjs` |
| `pnpm check:e2e-hygiene` | E2E 静态卫生（禁绕过登录助手与长 `waitForTimeout`，已进 verify） | `scripts/check-e2e-hygiene.mjs` |
| `pnpm check:docs` | 活跃文档断链、`AGENTS.md` ≤8 KB 与预算一致性校验（已进 verify） | `scripts/check-docs-integrity.mjs` |
| `pnpm check:ratchets` | 源码文件行数、裸 `throw new Error` 与无注释吞错棘轮检查（已进 verify） | `scripts/check-ratchets.mjs`、`scripts/ratchet-baseline.json` |
| `pnpm diagnostics:collect` | 采集脱敏本地诊断 JSON 至 `artifacts/diagnostics/` | `scripts/collect-diagnostics.mjs` |
| `pnpm report:web-bundle` | 体积分片报告；预算从 `check:web-bundle` 读取，不放宽 | `scripts/report-web-bundle.mjs` |
| `pnpm verify:migrations` | 隔离 scratch 库全量重放迁移 + 备份恢复演练（发版/L3） | `scripts/mem212-migration-drill.mjs` |
| `pnpm bench:l3` | L3 大样本延迟与 Worker 耗时基准（150 条富文本书页 + 1000 封明信片，仅限隔离测试库，默认结束后清空恢复，报告写 `artifacts/verification/L3-BENCH/`，不进 `verify`） | `scripts/bench-l3.mjs` |
| `pnpm test:unit` | Vitest 纯函数 / 组件单测 | `apps/api/test/unit/`、`apps/web/tests/` |
| `pnpm test:integration` | API + 测试 PostgreSQL，隔离数据 | `apps/api/test/integration/` |
| `pnpm test:contract` | OpenAPI 输出、客户端生成产物一致 | `tests/contract/check-contract.ts` |
| `pnpm test:architecture` | 层次依赖、禁止深层跨模块导入 | `tests/architecture/check-boundaries.mjs` |
| `pnpm test:e2e` | Playwright 黑盒路径（复用最新 api dist） | `tests/e2e/` |
| `pnpm test:e2e:fast` | `E2E_CAPTURE=0` 快速黑盒回归（CI 与日常复用） | `tests/e2e/` |
| `pnpm test:e2e:acceptance` | `E2E_CAPTURE=1` 多视口验收截图留证 | `tests/e2e/` |
| `pnpm test:smoke` | 构建产物 + 真实 HTTP 冒烟 | `tests/smoke/smoke.mjs` |
| `pnpm verify` | 串行执行 17 步 L2 全量门禁（含 6 项新增静态/棘轮护栏，`test:e2e` 复用构建产物）；任一失败非 0；CI 见 `.github/workflows/ci.yml` | `scripts/verify.mjs` |
| `pnpm verify:release` | L3 发版前门禁：L2 + 迁移演练 + 体积分片 + 媒体审计 + 泄漏扫描 | `scripts/verify-release.mjs` |
| `pnpm test:visual` | 视觉基线，只在改样式时手动运行，不进 verify | `tests/e2e/visual.spec.ts`、`passages-visual.spec.ts` |

`pnpm verify` 不是只打印成功的空壳；测试不得依赖外部付费 API 或真实用户账号。证据目录跟随 `tasks/current.md` 的任务编号，带后缀的任务用 `VERIFY_TASK` / `E2E_TASK` 指定。

## 3. 环境、隔离与假数据

- 专用测试 PostgreSQL，库名 / 账号 / 端口与开发、生产分离；**禁止对生产库执行清空命令**（`TEST_DATABASE_URL` 必须含 `test`，脚本会拒绝）。
- 媒体上传由服务端硬闸门控制：`MEDIA_UPLOAD_ENABLED` 缺省关闭（fail-closed）。集成测试在 `test/integration/setup-env.ts`、E2E 在 `playwright.config.ts` 的 webServer env 中**显式**设为 `true`；不要依赖 `.env` 里的本机值，也不要在生产配置里打开。
- 发布核查的迁移 / 恢复演练只允许在**独立 scratch 库**执行（库名必须匹配 `^somewhere_mem212_(replay|restore)_[0-9a-z]+$`，并在创建与删除前用 `current_database()` 复核身份）。**不得只凭 URL 含 `test` 判断安全**，也不得为了演练清空既有测试库或改动其 `_prisma_migrations`。
- 用迁移 + seed 初始化；测试前验证 `NODE_ENV=test` 与允许的测试库。集成与 E2E 前执行 `prisma migrate deploy`，E2E 清空业务数据但保留 49 条城市目录。
- 虚构账号、城市与内容由 `apps/api/prisma/seed.ts`、`apps/api/test/integration/helpers.ts`、`tests/e2e/support.ts` 与各 spec 内联夹具提供；截图只来自隔离测试库。
- **不真实等待 12–120 小时**：时间边界用例直接构造过去 / 未来的 `deliverAt` 再调用真实投递逻辑；`deliverAt` 只能由服务端写入，DTO 会拒绝客户端时间字段。
- API、Web、Worker 必须是可独立启动的真实进程；旁路测试不能直接 import `DeliveryService`、Repository 或数据库表「代替用户动作」。
- 不使用共享外网测试资源；需要第三方服务时用本地可审计替身。Playwright 的截图 / trace 写入 `artifacts/verification/`（不入 Git）。

## 4. 变更 → 检查范围矩阵

| 代码改动 | 最低必需测试 | 受影响的旁路回归 |
|---|---|---|
| 认证 / 会话 | 单元 + API 集成 + E2E | 注册→登录→刷新→退出；单活动会话顶替 |
| 角色 / 后台权限 | 单元 + 集成 + 契约 + E2E | 匿名 / 普通 / 管理员边界；后台不泄露邮箱与私人内容 |
| 城市 / 距离 / 延迟投递 | 单元 + DB 集成 + E2E | 在途不可开信、到时送达、只送一次 |
| 公开故事 / 发现 / 世界来信 | 集成 + E2E | 待审核不可见；撤回或失权后两个入口同时不可见 |
| 共途 / 信友 / 停泊 / 旅程 | 单元 + DB 集成 + E2E | 停泊阻止新通信；历史记忆仍可读；非参与者 404 |
| 纪念册 / 书房 / 授权 | 单元 + 集成 + E2E | 自己可见、陌生人不可见、双方共享规则；结束后历史只读 |
| 媒体上传 / 读取 | 集成 + E2E + 契约 | 上传关闭 403、未 `READY` 不可读、他人上下文 404 |
| 封锁 / 举报 / 审核 | 集成 + E2E | 封锁生效；证据 30 天时效与读取审计；违规内容不可公开 |
| 纯 UI / 文案 / 样式 | 组件单测 + 目标 E2E + 体积 / CSS 护栏 | 四导航空态与错误态、四档响应式、键盘与 reduced-motion |
| DTO、数据库、跨层依赖 | 契约 + 集成 + 架构 | 受影响业务路径及既有关键 smoke |
| 仅文档更改 | 文档路径 / 链接 / 术语检查 | **不得宣称运行了应用测试** |

即使「只改页面」，也要检查没有泄露正文、邮箱或他人私人记录。

## 5. 旁路测试必须具备的基础路径

- **SMOKE-01 注册与登录**：全新虚构邮箱注册 → 数据库只存哈希、重复邮箱不产生第二个用户 → 登录并刷新受保护页面 → `/auth/me` 返回本人 → 退出后旧会话 401 → 错误账号 / 密码文案统一且不泄露账号是否存在。
- **SMOKE-02 四个主导航**：依次进入邮局、发现、共途、纪念册，标题正确、非目标功能为诚实空态、键盘 Tab 可达、未登录访问私人页面被引导登录。
- **SMOKE-03 邮局投递**：寄出 → 出现在「正在路上」且收件人读不到正文、时间由服务端生成 → 到期前收件人列表与详情均 404 → Worker 扫描两次恰好投递一次 → 生成 `POSTCARD_DELIVERED` 通知且不重复。
- **SMOKE-04 故事站与地图**：未批准故事在发现、城市详情、地图入口都不可见 → 审核通过后三处展示同一 Story ID → 撤回或下架后同步不可见；私人记录从未自动公开。
- **SMOKE-05 关系、记忆与安全**：停泊 / 归档后新通信受限但历史记忆按原授权可读 → 封锁后新信件被拒、陌生人读不到双城日记 → 不能只靠隐藏按钮假装权限控制。

**范围边界**：不设计共途邀请的专项测试场景；地图只核对数据一致性与权限，不核对二维 / 三维渲染技术。

## 6. 单元测试的关键断言

**距离 / 投递**（`modules/delivery/domain/distance.ts`）：同城 `D=0` → 720 分钟；`D>=0`，非法坐标拒绝；`delay` 对距离单调不减；范围 `720 ≤ minutes ≤ 7200`，超出封顶距离仍为 7200；UTC 计算 `deliverAt`，与客户端本地钟无关；同一幂等键重试不重复创建；`IN_TRANSIT` 不回退为草稿；Worker 停机 / 重启 / 重复扫描不丢信、不提前送达。

**权限 / 审核**：私人手记只允许本人访问；双城日记只允许两封的收发者；`PENDING / REJECTED / REMOVED` 故事不可公开查询；封锁优先于已有关系授权；共途暂停状态、信友授权、记忆读取权彼此不能误用；`RESTRICTED` 双方都读不到正文；书册结束 / 锁定 / 合册 / 撤回都不得绕过封锁。

**安全**：密码哈希不可逆、会话失效后不可复用；响应不返回他人邮箱、内容或精确地址；超限有确定错误码；DTO 覆盖长度、空白与编码异常。

## 7. TDD 交付顺序

1. 把任务验收项写成 Given / When / Then。
2. 先加最小失败用例，记录**因缺失业务行为**而失败的证据。
3. 实现可通过用例的最小功能，跑目标测试。
4. 补边界用例：并发、权限、失败恢复、错误输入。
5. 跑历史回归，再跑当前任务必需的全部门禁。
6. API / Schema / 隐私规则变化则同步 Spec 与测试、重新生成客户端。
7. 以真实命令输出为准；失败先修复，不靠跳过或修改期望蒙混。

## 8. 全局质量门禁与证据模板

每个任务在最终报告中注明：静态检查（lint / typecheck / build）；新行为测试及受影响旧回归；至少一条相关 Playwright / HTTP 旁路路径；契约检查（若影响接口）；迁移 / 回滚风险（若影响持久化）；最新 `git status` 是否含意外文件或密钥。

```text
Task ID: <TASK-ID>
Commit/Worktree: <hash or path>
Environment: Node / pnpm / PostgreSQL / OS versions
Spec IDs: AUTH-01, NAV-01
Command: pnpm test:e2e
Exit code: 0
Result: PASS | FAIL | NOT_RUN
Assertions: ...
Failure artifact (if any): artifacts/verification/<TASK-ID>/...
Notes: ...
```

**不得宣称「已验收」**：仅能证明代码编译；只跑 mock 单测；E2E 未启动；存在失败用例；结果来自 AI 主观判断。不能从多次重试里只挑成功一次隐藏失败；失败后说明原因与复测结论。

## 9. 每个编码任务的最低门槛

真实执行 `pnpm verify`（已串联 17 步 L2 全量检查），并在日常迭代用 `pnpm check:l0` / `pnpm test:l1`，在发版或迁移变更时补 `pnpm verify:release` / `pnpm verify:migrations`。环境缺 PostgreSQL / 浏览器时标记 `BLOCKED` / `PARTIAL` 并列出缺失条件，禁止编造通过记录。新增业务功能时重复运行稳定基线，旧功能不因「新版 AI 更擅长」而减少验证。

## 10. 历史实测与视觉基线

历史任务（TASK-001～027、PO-UX / PO-ARCH、TASK-LIT、TASK-AVATAR / ENCOUNTER、PASS2-01～08、MEM2-01～12、RELEASE-01）的定向用例说明与实测计数，见 `tasks/archive/<TASK-ID>.md` 与 `artifacts/verification/<TASK-ID>/`。**归档文件是当时的快照**：其中的行号、`§NN` 引用与计数均指当时版本，当前规则以本文件与 `docs/architecture.md` 为准。

视觉基线 `pnpm test:visual` 为 9 个用例 / 12 张图：4 个页面 × 2 视口，加共途首页 / 详情（390、1280）。基线带 `-darwin` 后缀，只对生成它的机器与字体版本有效，故不进 `pnpm verify`；必须遮罩 `.user-avatar`（按随机 user id 派生）与 `.journey-timeline-time`（服务端时间戳）。更新命令：`pnpm test:visual -- --update-snapshots`，并人工核对差异。基线不覆盖 `/memories`；移动端整页证据优先用 E2E 的视口截图。

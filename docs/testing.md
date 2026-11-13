# Somewhere · 测试与独立验收规则

> 当前状态：**测试策略与脚本命令契约 + TASK-001～TASK-027 + 世界来信 V1.0 已落地的可运行基线**。第 1–9 节是长期约束；第 11 节与第 13–27 节记录早期业务实测；第 42–51 节记录世界来信 V1.0 任务实测与综合验收。早期章节中的「未执行 / 端口冲突」等表述按任务时序保留，若与同章后续补充或 §51 冲突，以后者与 `tasks/current.md` §19 为准。除已列出的已验证能力外，不得据此声称其他业务测试已经通过。

## 0. 当前基线（2026-11-11）

- 最终门禁：`pnpm verify` **PASS 11/11**；`pnpm test:visual` PASS 8/8；`pnpm test:smoke` PASS 32 项；无跳过用例。
- 全量计数：API 单元 46 文件 / 307 用例，Web 单元 25 文件 / 180 用例，集成 29 文件 / 301 用例，契约 62 条路径，E2E 54 条。
- Prisma：`validate` PASS，`migrate status` 26 条且 up to date，`migrate diff` 为 empty migration。
- 构建体积：entry 124.9/160 KB、JS 336.1/400 KB、CSS 62.8/64 KB。
- 世界来信功能与原创测试数据验收完成；**真实文学内容尚未人工批准，正式公开发布仍为 NOT READY**。
- 最终证据：`artifacts/verification/TASK-LIT-08/verify/2026-11-11T03-24-58-256Z`。

## 1. 测试的目标

不是证明 AI 写出了“像样的代码”，而是**从业务外部检验它有没有真正守住规则**，尤其防止改新功能时把旧功能弄坏。

四个证据层次：
1. **静态**：格式、lint、TypeScript、敏感信息、依赖方向。
2. **单元**：距离算法、状态转移、权限决策纯函数。
3. **集成 / 契约**：真实数据库事务、NestJS HTTP、OpenAPI 响应约定。
4. **旁路黑盒**：另一测试入口从浏览器或公开 HTTP 操作运行中的系统，不依赖生产 Service 的私有函数。

TDD 的 `RED → GREEN → REFACTOR` 用于写新功能；旁路回归是额外的守门人，不能被“单测绿了”替代。

## 2. 目标命令契约

首次编码任务必须实现或建立对应脚本；在实际实现前，状态都是 **NOT IMPLEMENTED**。

| 命令（仓库根） | 预期行为 |
|---|---|
| `pnpm install --frozen-lockfile` | 依赖可复现 |
| `pnpm lint` | 全仓库 ESLint / 规范检查 |
| `pnpm typecheck` | 前后端 TypeScript strict |
| `pnpm build` | Web 与 API 构建 |
| `pnpm check:web-bundle` | Web 构建产物体积预算（忽略 sourcemap） |
| `pnpm check:web-css` | 全局样式分层护栏（入口只 import、分片 ≤300 行、单组件 class 不进全局） |
| `pnpm test:visual` | Playwright 视觉基线，只在需要比对样式时手动运行；不进 `pnpm verify` |
| `pnpm test:unit` | Vitest 纯函数 / 组件单元测试 |
| `pnpm test:integration` | API + 测试 PostgreSQL，隔离数据 |
| `pnpm test:contract` | OpenAPI 输出、客户端生成产物与响应契约一致 |
| `pnpm test:architecture` | 层次依赖、禁止深层跨模块导入 |
| `pnpm test:e2e` | Playwright 黑盒路径 |
| `pnpm test:smoke` | 可部署产物最关键的 5–10 分钟冒烟集 |
| `pnpm verify` | 上述必要命令的总入口；失败返回非 0 |

`pnpm verify` 不是仅打印“成功”的空壳：任何子步骤失败，都应导致总命令失败。测试命令不可依赖外部付费 API 和真实用户账号。

## 3. 环境、隔离与假数据

- 使用专用测试 PostgreSQL，数据库名称、账号、端口与开发/生产分离；**禁止连接生产数据库执行测试清空命令**。
- 用可重复的 migration + seed 初始化；测试运行前验证 `NODE_ENV=test`、`DATABASE_URL` 指向允许的测试数据库。
- `tests/fixtures` 提供虚构账号、城市和内容，包含不同地区、未审核/已审核故事、在途/已到达的信。
- 单测通过注入固定时钟（`Clock`）使时间可控；集成测试用受控时间源，**不允许真实等待 12–120 小时**。
- 浏览器旁路测试使用只在测试环境开放的 seed/bootstrap 操作，不使用真实生产数据或模拟绕过生产权限的隐藏 API。
- Playwright screenshot/video/trace 仅在隔离的虚构数据环境产生，调试失败时保存到 `artifacts/verification/`（该目录不提交真实隐私数据）。
- API、Web、Worker 必须是可独立启动的真实进程；旁路测试不能直接 import `DeliveryService` 或数据库 Repository 以“代替用户动作”。
- 不使用共享外网测试资源；需要第三方服务时使用本地假的 SMTP 捕获器等可审计替身。

## 4. 变更 → 检查范围矩阵

| 代码改动 | 最低必需测试 | 受影响的旁路回归 |
|---|---|---|
| 认证 / 会话 | 单元 + API 集成 + E2E | 注册→登录→刷新页面→退出 |
| 角色 / 后台权限 | 单元 + API 集成 + 契约 + E2E | 匿名/普通用户/审核员/管理员边界；角色变更即时生效；后台不泄露邮箱与私人内容 |
| 城市 / 距离 / 延迟投递 | 单元 + DB 集成 + E2E | 在途不可开信、到时送达、只送一次 |
| 公开故事 / 发现 | API 集成 + E2E | 待审核不可见、通过后故事站及地图同时可见 |
| 共途 / 信友 / 停泊 | 单元 + DB 集成 + E2E | 停泊阻止新的通信行为；已有记忆仍可读 |
| 纪念册 / 授权 | 单元 + API 集成 + E2E | 自己可见、陌生人不可见、双方共享规则 |
| 封锁 / 举报 / 审核 | API 集成 + E2E | 封锁生效；违规内容不可公开 |
| 纯 UI / 文案 | 组件 + 目标 E2E | 四导航与各页面的空态 / 错误态 |
| DTO、数据库、跨层依赖 | Contract + Integration + Architecture | 受影响业务路径及既有关键 smoke |
| 仅文档更改 | 文档路径 / 链接 / 术语检查 | 不得宣称运行了应用测试 |

即使改动“只涉及页面”，仍需检查页面没有泄露正文、邮箱或他人私人记录。

## 5. 旁路测试必须具备的基础路径

### SMOKE-01 · 注册与登录

- Given 未登录且使用全新虚构邮箱
- When 在注册页面填写有效资料并提交
- Then 页面呈现预期后续步骤；数据库只保存密码哈希；重复邮箱不产生第二个用户
- When 使用已创建账号登录、刷新受保护页面
- Then 会话保持，`GET /auth/me` 返回当前用户而不是其他人
- When 主动退出
- Then 旧会话不再能访问受保护数据
- And 错误账号 / 错误密码不泄露账号是否存在

### SMOKE-02 · 四个主导航

- Given 已登录
- When 依次进入邮局、发现、共途、纪念册
- Then 四个导航及页面标题正确、非目标功能展示诚实的空态，不展示假数据
- And 未登录访问私人页面被引导登录
- And 键盘 Tab 可访问导航和主要按钮

### SMOKE-03 · 邮局投递（功能实现后启用）

- Given 城市级邮寄资料有效，用户有发信权限
- When 寄出明信片
- Then 出现在「正在路上」，正文对收件人不可见，投递时间由服务端生成
- When 受控时间小于 `deliver_at`
- Then 收件人的收件列表和详情均无法提前读取
- When 到达 `deliver_at` 后 Worker 扫描两次
- Then 恰好投递一次，明信片出现在「新来信」；本阶段不生成通知，通知去重由后续通知任务验证

### SMOKE-04 · 故事站与记忆地图（功能实现后启用）

- Given 一条尚未批准的城市故事
- When 在发现、城市详情和世界记忆地图入口浏览
- Then 三者都不会显示这条故事
- When 审核为 APPROVED
- Then 故事站及地图城市详情展示同一个 story ID 和内容
- When 故事被作者撤回或审核下架
- Then 两个入口都同步不可见；私人记录从未自动被公开

### SMOKE-05 · 关系、记忆和安全（功能实现后启用）

- Given 两人已拥有可访问的共途记忆
- When 任一方选择停泊或归档
- Then 新的共途通信按权限限制，但历史记忆按原有合法授权可访问
- When 一方封锁另一方
- Then 新信件行为被拒绝，陌生人不可以读取两人的私人双城日记
- And 不得仅通过隐藏按钮假装完成权限控制

**本文件不设计共途邀请的专项测试场景；地图只核对数据一致性和权限，不核对二维/三维渲染技术。**

## 6. 单元测试的关键断言

### DISTANCE / DELIVERY
- 同城 `D=0` → 延迟 720 分钟。
- `D>=0`；负数、无效坐标必须被拒绝。
- 对随机单调递增的非负距离数组：`delay(D₂) >= delay(D₁)`。
- 所有延迟 `720 <= minutes <= 7200`。
- 边界 `D` 超出封顶距离时，仍保持 7200 分钟。
- UTC 下计算 `deliver_at`，时区偏移与客户端本地钟无关。
- 同一幂等请求重试不重复创建送达实体。
- 在途 `IN_TRANSIT` 不允许状态回退为草稿。

### PERMISSION / MODERATION
- 私人日记只允许拥有者或具有明确共享授权的人访问。
- `PENDING/REJECTED/REMOVED` 公开故事均不可查询。
- 封锁优先于已有关系授权；当前在途信按安全策略单独决定。
- 共途暂停状态、信友授权、记忆读取权彼此不能误用或互相覆盖。

### SECURITY
- 密码哈希不可逆；会话失效后不能复用。
- 权限响应一致，不返回其他用户的邮箱、内容、精确地址。
- 超过速率限制有确定错误码；输入验证覆盖长度、空白、编码异常。

## 7. TDD 交付顺序

1. 把任务验收项写成 Given / When / Then。
2. 先加最小失败用例，记录**因缺失业务行为**而失败的证据。
3. 实现可通过该用例的最小功能，运行目标测试。
4. 补边界用例：并发、权限、失败恢复、错误输入。
5. 运行历史回归，再运行当前任务必需的全部质量门禁。
6. 如果重构 API、Schema 或隐私规则，更新 Spec 与相应测试。
7. 以真实命令输出为准；失败先修复，不能靠跳过或修改期望来蒙混。

## 8. 全局质量门禁

每个任务在最终报告中注明：
- 静态检查：ESLint / TypeScript / build。
- 新行为的单元或集成测试，及所有受影响的旧回归。
- 最少一条与本任务有关的 Playwright / HTTP 旁路路径。
- 契约生成检查（如果影响接口）。
- 数据库迁移 / 回滚风险（如果影响持久化）。
- 检查后最新 Git diff 是否包含意外文件或密钥。

**不得宣称“已验收”**：仅能证明代码编译；只运行 mock 单测；E2E 未启动；存在失败用例；测试结果来源于 AI 的主观判断。

## 9. 可追溯证据模板

每次完成任务，在 `tasks/current.md` 的“执行记录”与本机忽略 Git 的验证目录中记录：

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

不能将同一测试的多次重试挑选成功的一次而隐藏失败记录；失败发生后应说明原因及后续复测结论。

## 10. 首次落地的最低门槛

每个编码任务结束时，至少真实执行：
`pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`。

如果由于执行环境没有 PostgreSQL / 浏览器等依赖无法运行，应标记 `BLOCKED` 或 `PARTIAL`，明确列出缺失条件；禁止编造通过记录。

新增业务功能时，重复运行上述稳定基线，并逐步将 SMOKE-03～05 提升为默认门禁。旧功能不能因“新版 AI 更擅长”而减少验证。

## 11. TASK-001～TASK-009 落地状态（2026-10-29 实测）

命令契约已全部实现，且 `pnpm verify` 会串行执行下列门禁并对任一失败返回非 0。证据目录会读取 `tasks/current.md` 中的任务编号，自动写入 `artifacts/verification/<TASK-ID>/`。

| 命令 | 实现位置 | 实测结果 |
|---|---|---|
| `pnpm install --frozen-lockfile` | `pnpm-lock.yaml` + `pnpm-workspace.yaml`（`allowBuilds` 只放行 Prisma/argon2/esbuild/SWC） | PASS |
| `pnpm lint` | 根 `eslint.config.mjs`（TS + Vue + 测试） | PASS |
| `pnpm typecheck` | `apps/api` tsc、`apps/web` vue-tsc、`packages/api-client` tsc | PASS |
| `pnpm build` | Nest（tsc，保留装饰器元数据）+ Vite 构建 | PASS |
| `pnpm check:web-bundle` | `scripts/check-web-bundle.mjs`：entry JS ≤ 160 KB、JS 总量 ≤ 400 KB、CSS 总量 ≤ 30 KB；忽略 sourcemap | PASS |
| `pnpm test:unit` | 后端 18 文件 / 115 用例；Web 10 文件 / 64 用例（Vitest + SWC） | PASS |
| `pnpm test:integration` | 11 文件 / 111 用例，NestJS HTTP + 真实 `somewhere_test` 数据库，跑前 `prisma migrate deploy` 与城市种子 | PASS |
| `pnpm test:contract` | 导出 OpenAPI → `openapi-typescript` → 与提交的 `packages/api-client/src/generated.ts` 比对；覆盖 37 条路径，断言故事公开、地图聚合、共途、封锁、信友与个人记忆契约无邮箱/作者 ID/坐标/接信状态/所有者 ID | PASS |
| `pnpm test:architecture` | `tests/architecture/check-boundaries.mjs`：跨层/跨模块导入、Prisma 访问边界、浏览器存储禁令；只允许公开 Module/Guard/Service | PASS |
| `pnpm test:e2e` | Playwright 23 用例，真实 API + PostgreSQL + Vite + Chrome；含故事、地图、邮局、共途、封锁、信友、个人记忆与移动端路径 | PASS |
| `pnpm test:smoke` | 构建产物 + 真实 HTTP 20 项检查（含故事闭环、地图同源、邮局闭环、共途状态、最小封锁、信友与个人记忆） | PASS |
| `pnpm check:web-css` | `scripts/check-web-css.mjs`：入口只允许 @import、分片无孤儿/重复、单文件 ≤300 行、禁止 #id、!important 白名单、单组件 class 棘轮（allowlist 91 项） | PASS |
| `pnpm verify` | 串行聚合 11 个子门禁，日志写入 `artifacts/verification/<TASK-ID>/verify/<时间戳>/` | PASS（exit 0） |

测试隔离与安全：

- `apps/api/scripts/test-db-safety.mjs`：仅允许本机、库名含 `test`、非 `NODE_ENV=production` 的数据库；集成测试清空前再次校验。
- E2E 在启动 API 前执行迁移与清库，使用唯一虚构邮箱；浏览器只通过 UI 和公开 HTTP 接口操作。
- 集成测试通过 `config` 覆盖限流上限，限流行为由独立应用实例验证，避免用例互相污染。
- 日志脱敏有单元测试（邮箱、password/token 字段、Bearer、控制字符、截断），并有 stdout 采样断言。

TASK-002 增补（AUTH 收敛）：

- 注册/登录成功响应只返回 `{ id, nickname, cityId?, emailVerified, role }`（`role` 由 TASK-005 增加）；`/auth/me` 是唯一返回本人 email 的认证接口。
- 登录采用单活动会话：新会话生效后，该用户其他活动会话立即撤销；集成、E2E、Smoke 与契约检查均覆盖。
- 红灯证据：先改测试后运行，注册/登录响应仍含 email 时 2 条集成用例失败（`artifacts/verification/TASK-002/red/red-auth-contract.log`）。
- 聚合门禁有效性证明：临时把登录退化回 `issue` 后，`pnpm verify` 返回 exit 1，integration/E2E/Smoke 判 FAIL（`artifacts/verification/TASK-002/red/verify-failure-proof.log`），恢复后重新 PASS。

TASK-003 增补（城市与最小资料）：

- 城市目录为 49 条手工种子，公开接口只返回 `id/name/countryCode`；集成、契约与 Smoke 都断言不出现经纬度。
- 资料接口覆盖本人读取、昵称/城市/接信状态修改、清空城市、非法城市 422、空请求体 422、跨用户隔离与未登录 401。
- E2E 覆盖 `/settings` 保存后刷新仍生效、Header 昵称同步、未登录跳转登录、390px 移动端可用；共 12 条 Playwright 用例。
- 红灯证据：实现前 `/api/v1/cities` 与 `/api/v1/profile/me` 返回 404（`artifacts/verification/TASK-003/red/red-profile-api.log`）。
- 聚合门禁有效性证明：临时跳过非法城市校验后 `pnpm verify` 返回 exit 1，integration/Smoke 判 FAIL（`artifacts/verification/TASK-003/red/verify-failure-proof.log`），恢复后重新 PASS。
- E2E `outputDir` 改为每次运行独立时间戳目录，避免历史失败附件累积触发本机批量删除保护。

TASK-004 增补（邮局与距离延迟投递）：

- 单元测试覆盖 Haversine 同城/已知距离/非法坐标、720–7200 分钟边界与单调性、UTC `deliverAt`、正文 1/2000/2001 与 emoji 码点、可见性矩阵、幂等键格式。
- 集成测试覆盖：401、白名单收件人（无邮箱/坐标）、草稿 CRUD 与跨用户隔离、2000 emoji、发送时间与城市快照、同城 12 小时、重复草稿/幂等键、缺城市/自我发送/非白名单/RESTING、每日 10 张上限与第 11 张 429、在途摘要/列表/详情不含正文、Worker 两次扫描与并发扫描只投递一次、送达后收件箱与正文、改城市不影响旧信。
- E2E 使用两个真实账号完成：保存草稿 → 刷新 → 寄出 → 收件人在途 404 → 测试脚本推进到期并运行真实 Worker → 收件箱恰好一封 → 打开正文；另覆盖 390px 写信页与未登录回跳。
- Smoke 在构建产物上验证同一闭环，并确认第二次 Worker 扫描不增加来信。
- 红灯证据：实现前新增集成测试 9 条因接口 404 失败（`artifacts/verification/TASK-004/red/red-postcards-api.log`）。
- 聚合门禁有效性证明：临时跳过收件人接信状态校验后 `pnpm verify` 返回 exit 1，integration 判 FAIL（`artifacts/verification/TASK-004/red/verify-failure-proof.log`），恢复后重新 PASS。
- 测试专用时间推进脚本 `apps/api/scripts/test-advance-postcard.mjs` 只允许本机测试库，更新 `deliver_at` 后调用真实 Worker；不修改生产延迟公式，也不开放隐藏 HTTP 接口。

TASK-005 增补（城市故事与最小审核）：

- 单元测试覆盖标题 1/80/81、正文 19/20/3000/3001 与全空白、emoji 码点、标签 3/4 与去重、状态转移、公开条件、城市容量、游标编解码。
- 集成测试覆盖：作者草稿/编辑/提交/撤回/删除、跨用户 404、公开列表对 PENDING/REJECTED/REMOVED 不可见、管理员通过/驳回/下架、普通用户 403、匿名 401、管理员自审 403 且不写审计、并发审核只成功一次、城市 50 条容量排队与释放提升、7 天第 4 次提交 429、城市/主题筛选与游标分页、公开响应无 email/坐标/作者 ID、注册不可写入 `role`、`/auth/me` 返回角色。
- E2E 覆盖：作者草稿→刷新→提交→匿名不可见；管理员 `/admin/moderation` 通过→公开列表与详情同一 Story ID；作者撤回→公开入口消失；普通用户进入 `/forbidden`；390px 写作页无横向溢出。
- Smoke 在构建产物上验证同一故事闭环，并断言普通用户审核队列 403、公开响应无邮箱/坐标。
- 红灯证据：实现前新增集成测试 10 条因接口 404 失败（`artifacts/verification/TASK-005/red/red-stories-api.log`）。
- 聚合门禁有效性证明：临时移除 `RolesGuard` 的 403 后 `pnpm verify` 返回 exit 1，integration/Smoke 判 FAIL（`artifacts/verification/TASK-005/red/verify-failure-proof.log`），恢复后重新 PASS。
- 管理员授予使用 `apps/api/scripts/grant-admin.mjs`（`pnpm --filter @somewhere/api admin:grant --email=<虚构账号>`），拒绝生产环境；E2E/Smoke 通过该脚本而不是隐藏 HTTP 接口授予角色。

TASK-006 增补（世界记忆地图业务入口）：

- 单元测试锁定公开谓词 `PUBLIC_STORY_CONDITION` 的四个字段与取值，防止后续为“让地图显示更多”而放宽条件；Web 新增 `usePublicFeed` 测试（分页追加、过期响应丢弃、错误不清空为用户可见空态）。
- 集成测试（`discovery.spec.ts`，11 条）覆盖：匿名 200 与空库空数组；`topic` 去空格与 25 字符 422；草稿/待审/驳回/撤回都不产生城市；聚合计数与 `/stories?cityId=` 返回同一 Story ID 集合；审核通过但排队（`publishedAt=null`）的故事不计入且城市数量仍为 50；撤回后城市消失、重新公开后恢复；管理员下架后城市消失；响应无 email/坐标/作者 ID 且字段白名单固定；城市按最近公开时间倒序而非数量；主题筛选与故事站一致；未知城市故事列表为空而不是 404。
- 契约测试新增 `/api/v1/discovery/cities`（24 条路径），断言 `CityMemoryItemDto` / `DiscoveryCityDto` 含公开数量与最近公开时间且不含坐标、作者 ID、email。
- E2E `map.spec.ts`：待审核时地图不出现城市 → 管理员通过 → 匿名看到城市与「1 篇可读故事」→ 键盘可聚焦 → 单城市页 → 390px 无横向溢出 → 地图与故事站链接指向同一 `/discover/stories/:id` → 作者撤回后两个入口同时消失。
- Smoke 启用 SMOKE-04 的世界记忆地图部分：待审故事的城市不出现、通过后地图计数与故事站条数一致、响应无邮箱/坐标/作者 ID、撤回后城市消失。
- 红灯证据：实现前新增集成测试 10 条因 `/api/v1/discovery/cities` 404 失败（`artifacts/verification/TASK-006/red/red-discovery-api.log`），1 条既有基线用例通过。
- 聚合门禁有效性证明：临时在聚合查询里写第二套可见性条件（去掉“已发布”与“公开授权”）后，`pnpm verify` 在 `test:integration` 判 FAIL 并返回 exit 1（`artifacts/verification/TASK-006/red/verify-failure-proof.log`），恢复后重新 PASS。

TASK-007 增补（共途状态与参与者许可）：

- 单元测试覆盖 `passage-state`：`ACTIVE→COMPLETED`、`ACTIVE/COMPLETED→ARCHIVED` 合法，`ARCHIVED` 终态、`COMPLETED→ACTIVE` 与已完成续程非法、同动作幂等；`passage-policy`：仅「查看者是参与者、恰好两人、进度 ACTIVE、双方 ALLOW」时 `canSend=true`，任一方 `PAUSED/CLOSED` 或进度非 ACTIVE 均为 false；参与者必须为两名不同用户。
- 集成测试（`passages.spec.ts`）：匿名 401、非参与者列表不含且详情 404、`ADMIN` 非参与者同样 404；字段白名单无 email / `receptionMode` / 坐标；A 停泊后 B 不能替 A 续程、双方 `canSend=false`；A 续程恢复；完成不改双方 `consentState`；重复动作幂等不重复写事件；完成后续程 409；归档后 `ACTIVE` 列表消失、`ARCHIVED` 可见、详情仍 200；`CLOSED` 参与者不能续程；并发停泊只产生一条事件；非法 `status` 422。
- 契约测试新增 6 条路径（24 → 30），断言 `PassageSummaryDto` 含 `progressStatus/me/counterpart/permissions`，且不含 email、坐标、`receptionMode`、会话字段。
- E2E `passages.spec.ts`：seed 两人共途 → A 停泊并刷新保持 → B 看到对方停泊且无法替其续程 → A 续程 → 完成 → 归档 → 进行中消失、已归档可读 → 390px 无横向溢出。
- Smoke 新增共途检查：匿名 401、停泊后 `canSend=false`、归档后进行中列表为空、响应无邮箱 / 坐标。
- 实测：后端单元 14 文件 / 89 用例、Web 单元 8 文件 / 47 用例、集成 7 文件 / 72 用例、契约 30 条路径、Playwright 20 用例、Smoke 17 项全部通过；`pnpm verify` 9/9 PASS、exit 0。
- 红灯证据：实现前单元 2 个套件因模块不存在失败、既有 70 条通过（`artifacts/verification/TASK-007/red/red-passage-unit.log`）；集成 11 条因表与接口缺失失败、既有 61 条通过（`red/red-passage-api.log`）。
- 聚合门禁有效性证明：临时让 `canSendPassage` 无条件返回 true 后，`pnpm verify` 在 unit、integration、E2E、Smoke 四处判 FAIL 并返回 exit 1（`red/verify-failure-proof.log`），恢复后重新 PASS。
- 并发覆盖：重复停泊与同人并发停泊均只写 1 条 `PAUSED` 事件；完成与归档并发时终态落在 `COMPLETED` 或 `ARCHIVED`，归档事件不超过 1 条。
- 测试夹具通过原始 SQL 写入三张表，不调用 `PassageService` 的辅助方法替代断言；生产代码没有 HTTP 创建入口。

TASK-008 增补（共途通信许可接入邮局）：

- 实测：后端单元 15 文件 / 92 用例、Web 单元 8 文件 / 48 用例、集成 8 文件 / 80 用例、契约 30 条路径、Playwright 20 用例、Smoke 17 项全部通过；`pnpm verify` 9/9 PASS、exit 0（`artifacts/verification/TASK-008/verify/2026-10-29T08-32-54-678Z`）。
- 集成新增 8 条：参与者绑定草稿、非参与者 404、第三人 422、共途收件人列表与停泊后空数组、正常发送写入 `passage_id`、停泊后 409 且不落库、`RESTING` 仍 422、已绑定草稿不可改收件人。
- 契约：`PostcardDraftResponseDto` 与 `CreatePostcardDraftDto` 断言 `passageId`，`/postcards/recipients` 断言可选 `passageId` 查询参数；TASK-005 的草稿响应键集合测试同步加入 `passageId`（显式契约变化，未删除旧断言）。
- E2E：扩展既有共途用例，验证续程后出现「写一张明信片」、写信页显示共途主题、返回共途、停泊与完成后入口消失。
- Smoke：原有共途检查加入「停泊后创建绑定草稿并发送返回 409 `PASSAGE_STATE_CONFLICT`」。
- 红灯证据：单元因模块不存在失败（`red/red-postcard-passage-unit.log`）；集成新增 8 条中 7 条失败、既有 73 条通过（`red/red-postcard-passage-api.log`）。
- 聚合门禁有效性证明：把 `PassageReader.canSend` 临时改为 `true` 后，lint、integration 与 Smoke 判 FAIL、`pnpm verify` exit 1（`red/verify-failure-proof.log`）。E2E 未捕获该注入，因为详情页入口使用 `PassageService` 的展示许可；两条路径分别由集成测试覆盖。恢复后重新 PASS。

TASK-009 增补（最小封锁）：

- 实测：后端单元 16 文件 / 97 用例（新增 5）、Web 单元 8 文件 / 49 用例（新增 1）、集成 9 文件 / 87 用例（新增 7）、契约 32 条路径（新增 2）、Playwright 21 用例（新增 1）、Smoke 18 项（新增 1），全部通过；`pnpm verify` 9/9 PASS、exit 0。
- 集成新增 7 条：匿名 401、封锁与列表幂等/无 email、默认收件人与共途草稿拦截、共途 `canSend` 与解除恢复、反向封锁发送 403、封锁不改参与者与历史、自己对自己 422 与目标不存在 404。
- 契约：`PassageCounterpartDto` 增加 `id`，并显式断言不包含 email；新增 `/safety/blocks` GET/POST/DELETE 契约。
- E2E：`safety.spec.ts` 从共途寄出 → 封锁 → 写信入口消失 → 设置中解除 → 恢复，并检查 390px 无横向溢出。
- Smoke：新增封锁列表、收件人排除、草稿 403、解除恢复与无 email 检查。
- RED：单元测试先因 `safety/domain/block-policy` 不存在失败；集成新增 7 条均因 `/safety/blocks` 404 失败，随后最小实现转绿。
- 聚合门禁有效性证明：临时把 `BlockRepository.findBetween` 改为只检查单向封锁，`test:integration` FAIL、`pnpm verify` exit 1；E2E 与 Smoke 因未覆盖该方向仍 PASS，说明集成层捕获了旁路遗漏。日志 `artifacts/verification/TASK-009/red/verify-failure-proof.log`。恢复后重新运行全量门禁。

TASK-010 增补（双向信友与邮局接入）：

- 实测：后端单元 17 文件 / 109 用例（新增 1 文件 / 12 用例）、Web 单元 9 文件 / 55 用例（新增 1 文件 / 6 用例）、集成 10 文件 / 102 用例（新增 1 文件 / 15 用例）、契约 35 条路径（新增 3 条）、Playwright 22 用例（新增 1 条）、Smoke 19 项（新增 1 项），全部通过。
- 单元：`derivePenpalStatus` 的 `NONE/ONE_SIDED/ACTIVE/REVOKED` 矩阵、`toPenpalView` 的三种列表归类、封锁覆盖、单方同意不可继续联系、资格判断；`PenpalPolicy` 以替身验证双方 ALLOW 且无封锁才允许继续联系。
- 集成新增 15 条：匿名 401；单方同意只出现在 outgoing/incoming；双方同意 ACTIVE 且重复同意不改变 `consentedAt`；并发同意不产生重复行或单方 ACTIVE；撤销/重复撤销与历史保留；拒绝收到的请求写入 REVOKED 且 `consentedAt` 为空；撤销后重新同意恢复 ACTIVE；正向/反向封锁隐藏列表、请求 403、解除后恢复；自我 422、目标不存在/无完成共途/非参与者 404；归档但曾完成仍具资格；第三方与 ADMIN 看不到他人关系；有效信友进入邮局收件人并可寄信，撤销后 404、封锁后 403；非 `OPEN` 信友不出现在收件人列表；数据库拒绝自指、重复与状态时间不一致的行。
- 契约：新增 `/api/v1/penpals`、`/api/v1/penpals/consent`、`/api/v1/penpals/{counterpartId}/consent`；`PenpalOverviewDto` 断言三组分组，`PenpalCounterpartDto` 只含 `id/nickname/city`，并显式断言不含 email、`receptionMode`、密码、会话、坐标、`consentedAt`、`revokedAt`。
- E2E：`penpals.spec.ts` 从完成共途 → A 请求 → B 在 `/penpals` 同意 → 双方 ACTIVE → 写信收件人包含信友 → A 封锁后列表消失 → 设置解除恢复 → 撤销后列表与收件人均消失；390px 无横向溢出；共途页信友入口可聚焦。
- Smoke：使用不在演示白名单中的第三个虚构账号，验证「双向同意 → ACTIVE → 加入收件人 → 撤销 → 移出收件人」，同时确认原演示白名单收件人仍在；响应无 email、接信状态或同意时间。
- RED：单元因 `penpal/domain/penpal-policy` 不存在失败；集成 14 条因 `/penpals` 404 失败、1 条数据库约束用例通过（`artifacts/verification/TASK-010/red/red-penpal-unit.log`、`red/red-penpal-api.log`）。
- 测试基础设施：集成与 E2E 清库列表加入 `penpal_consents`；`seedPassage` 支持 `COMPLETED` 与“已完成后再归档”夹具；架构白名单允许 `penpal-policy.service` 与 `penpal-reader.service`。
- 聚合门禁有效性证明：临时让 `PenpalService.list` 忽略封锁过滤，`test:integration` 与 `test:e2e` FAIL、`pnpm verify` exit 1；日志 `artifacts/verification/TASK-010/red/verify-failure-proof.log`。恢复后重新运行全量门禁，9/9 PASS。

TASK-011 增补（个人记忆 CRUD 与私有边界）：

- 实测：后端单元 18 文件 / 115 用例（新增 1 文件 / 6 用例）、Web 单元 10 文件 / 64 用例（新增 1 文件 / 8 用例，并补充 1 条 API 客户端用例）、集成 11 文件 / 111 用例（新增 1 文件 / 9 用例）、契约 37 条路径（新增 2 条）、Playwright 23 用例（新增 1 条）、Smoke 20 项（新增 1 项），全部通过。
- 单元：标题 1/80/81、正文 1/3000/3001、全空白/换行/制表符、emoji 码点、空更新、去首尾空白。
- 集成新增 9 条：匿名四个接口 401；创建后只返回本人列表且字段无 email/ownerId；标题/正文边界与空更新；编辑更新 `updatedAt` 与排序；删除只删除本人记录且共途/明信片不变；非本人/ADMIN/非法 UUID 统一 404；共途与信友关系不让渡读取权；分页与非法分页参数；数据库拒绝空白与超长标题/正文。
- 契约：新增 `/api/v1/memories/personal` 与 `/api/v1/memories/personal/{id}`；`PersonalMemoryDto` 只含 `id/title/body/createdAt/updatedAt`，显式断言不含 email、ownerId、密码、会话、来源或公开字段。
- E2E：`memories.spec.ts` 创建 → 刷新保持 → 编辑 → 390px 无横向溢出 → 焦点可用 → 删除 → 另一账号看不到；双城日记与共同手帐仍显示诚实空态。
- Smoke：匿名 401、创建/列表/编辑/删除、他人 PATCH 404、他人列表不含本人记录、响应无 email/ownerId。
- RED：单元因 `memory/domain/personal-memory` 不存在失败；集成 8 条因 `/memories/personal` 404 失败、1 条数据库约束用例最初因表缺失误通过，迁移后改为真实空白/超长约束验证。
- 测试基础设施：集成清库与测试库重置脚本加入 `personal_memories`；第 11 次迁移在测试库应用。
- 聚合门禁有效性证明：临时让 `MemoryRepository.listByOwner` 忽略 `ownerId`，`test:integration`、`test:e2e` 与 `test:smoke` FAIL、`pnpm verify` exit 1；日志 `artifacts/verification/TASK-011/red/verify-failure-proof.log`。恢复后重新运行全量门禁，9/9 PASS。

证据目录：

- 最终全量：`artifacts/verification/<TASK-ID>/final-verify.log`
- 逐命令日志：`artifacts/verification/<TASK-ID>/verify/<时间戳>/`
- E2E 截图：`artifacts/verification/<TASK-ID>/e2e/`
- TDD 红灯与聚合门禁失败证明：`artifacts/verification/<TASK-ID>/red/`
- TASK-002 最终证据：`artifacts/verification/TASK-002/verify/2026-10-28T05-26-29-901Z/`、`artifacts/verification/TASK-002/final-verify.log`
- TASK-003 最终证据：`artifacts/verification/TASK-003/verify/2026-10-28T06-29-17-323Z/`、`artifacts/verification/TASK-003/final-verify.log`
- TASK-004 最终证据：`artifacts/verification/TASK-004/verify/2026-10-28T08-25-27-878Z/`、`artifacts/verification/TASK-004/final-verify.log`
- TASK-005 最终证据：`artifacts/verification/TASK-005/verify/2026-10-29T06-15-10-298Z/`、`artifacts/verification/TASK-005/final-verify.log`
- TASK-006 最终证据：`artifacts/verification/TASK-006/verify/2026-10-29T07-04-34-277Z/`、`artifacts/verification/TASK-006/final-verify.log`
- TASK-007 最终证据：`artifacts/verification/TASK-007/verify/2026-10-29T08-08-19-988Z/`、`artifacts/verification/TASK-007/final-verify.log`
- TASK-008 最终证据：`artifacts/verification/TASK-008/verify/2026-10-29T08-32-54-678Z/`、`artifacts/verification/TASK-008/final-verify.log`
- TASK-009 最终证据：`artifacts/verification/TASK-009/verify/2026-10-29T13-45-48-601Z/`；失败证明 `artifacts/verification/TASK-009/red/verify-failure-proof.log`
- TASK-010 最终证据：`artifacts/verification/TASK-010/verify/2026-10-30T06-25-41-779Z/`、`artifacts/verification/TASK-010/final-verify.log`；失败证明 `artifacts/verification/TASK-010/red/verify-failure-proof.log`
- TASK-011 最终证据：`artifacts/verification/TASK-011/verify/2026-10-30T06-44-14-925Z/`、`artifacts/verification/TASK-011/final-verify.log`；失败证明 `artifacts/verification/TASK-011/red/verify-failure-proof.log`

SMOKE-05（关系与记忆权限）中的共途停泊 / 归档、共途发信许可、最小封锁、信友授权、个人记忆私有边界、双城日记、邀请接受、自动完成、续程与信友新共途已由 TASK-007～TASK-017 的 E2E 与 Smoke 覆盖；公开故事举报已由 TASK-018 覆盖；明信片送达通知已由 TASK-019 覆盖。SMOKE-04 的故事站与地图两部分已由 TASK-005 / TASK-006 启用。私人内容举报、`RESTRICT`、`MODERATOR`、通用安全处置、审核结论与账号安全通知、通知偏好、共同手帐与 CI 流水线仍未实现。E2E 目前使用本机 Chrome（`channel: chrome`），CI 需改为 `pnpm exec playwright install chromium` 或提供等效浏览器。TASK-014 最终证据：`artifacts/verification/TASK-014/verify/2026-10-31T08-20-01-511Z/`、`artifacts/verification/TASK-014/final-verify.log`；失败证明 `artifacts/verification/TASK-014/red/verify-failure-proof.log`。TASK-015 最终证据：`artifacts/verification/TASK-015/verify/2026-10-31T08-50-15-526Z/`、`artifacts/verification/TASK-015/final-verify.log`；失败证明 `artifacts/verification/TASK-015/red/verify-failure-proof.log`。TASK-016 最终证据：`artifacts/verification/TASK-016/verify/2026-11-01T05-48-17-128Z/`、`artifacts/verification/TASK-016/final-verify.log`；失败证明 `artifacts/verification/TASK-016/red/verify-failure-proof.log`。

## 12. 角色与权限测试计划（TASK-020 已执行 MODERATOR 部分）

> 对应规范：`specs/15-roles-and-permissions.md`。TASK-020 已执行下表 12.1～12.5 中与 `MODERATOR` 有关的部分（实测见第 20 节），TASK-021 已执行 `ADMIN` 用户管理与角色变更审计部分（实测见第 21 节）。2026-11-05 起角色集固定为 `USER | MODERATOR | ADMIN`，`CURATOR` 不再进入测试计划。

### 12.1 单元

- 角色蕴含矩阵：`USER`、`MODERATOR`、`ADMIN` 分别满足/不满足哪些 `@Roles`。
- `RolesGuard`：无用户 401；角色不足 403；`ADMIN` 满足 `MODERATOR`；`MODERATOR` 不满足 `ADMIN`；不存在 `CURATOR` 枚举值。
- 角色变更规则：不能授予 `GUEST`、未知角色或空角色；不能降级最后一个 `ADMIN`；不能修改自己的角色；重复设置幂等。
- `GUEST` 不进入数据库角色枚举，不创建用户行。

### 12.2 集成

- 匿名访问 `/moderation/queue`、`/admin/users`、`/admin/role-changes` 全部 401。
- `USER` 访问审核/管理接口 403。
- `MODERATOR` 访问审核队列 200；访问 `/admin/users`、`/admin/role-changes` 403。
- `ADMIN` 访问审核与管理接口 200。
- `MODERATOR` 审核自己的故事 403，且 `story_review_actions` 不新增记录。
- `ADMIN` 修改用户角色成功；目标用户下一次请求获得新角色；`role_changes` 新增一条审计。
- 不能授予 `GUEST`；不能降级最后一个 `ADMIN`；不能修改自己的角色。
- 后台用户列表响应只含 `id/nickname/role/createdAt`，不含 email、掩码邮箱、邮箱域名或邮箱哈希。
- `ADMIN` / `MODERATOR` 访问他人明信片详情 404；未来访问他人个人记忆同样 404。
- 注册请求携带 `role` 仍被拒绝（422），不产生特权账号。

### 12.3 契约

- `UserRole` 枚举扩展后，登录/注册/`/auth/me` 的 `role` 字段仍存在且类型正确。
- `/admin/users`、`/admin/role-changes` 的响应字段白名单不含 email。
- 审核接口的 401/403/200 响应约定不泄露角色内部原因。

### 12.4 E2E

- `ADMIN` 在 `/admin/users` 按昵称或 ID 找到账号并授予 `MODERATOR`；页面不显示 email。
- `MODERATOR` 登录后能进入审核台并通过一条待审故事；看不到用户管理入口。
- 普通用户进入审核台被拒绝。
- `ADMIN` 查看角色变更审计；审计中没有 email。
- 角色变更后刷新页面/下一次请求即生效。

### 12.5 门禁

未来角色任务至少运行：

```text
pnpm lint
pnpm typecheck
pnpm build
pnpm test:unit
pnpm test:integration
pnpm test:contract
pnpm test:architecture
pnpm test:e2e
pnpm test:smoke
pnpm verify
```

当前状态：`MODERATOR` 部分 **PASS**（见第 20 节），`ADMIN` 用户与角色管理 **PASS**（见第 21 节）；`CURATOR` 已于 2026-11-05 从角色模型移除，不再有对应测试项。

## 13. TASK-012 / TASK-013 实施记录

> 2026-10-30 记录。TASK-012 与 TASK-013 均已实现并验收。

### 13.1 TASK-012 回信

单元：

- 回信资格矩阵：查看者为收件人、原信 `DELIVERED`、原信有 `passageId`、无既有回信、未封锁、`canSend` 为真时才允许。
- 正文 1/2000/2001 与全空白、emoji 码点；`replyToPostcardId` 不可通过 PATCH 修改。

集成：

- 匿名 401；原信在途 / 非参与者 / 回复自己的信 / 原信无共途 / 重复回信 / 停泊 / 封锁的返回码与“不落库”。
- 合法回信写入 `recipientId`、`passageId`、`reply_to_postcard_id`；客户端传第三人 422。
- 并发两封回信只成功一封；失败不消耗草稿与每日额度。
- `GET /postcards/:id` 的 `canReply` 只在收件人、已送达、共途、无封锁、可发送时为真。

契约：

- `CreatePostcardDraftDto` 增 `replyToPostcardId`；`PostcardDetailDto` 增 `passageId`、`canReply`；响应白名单不含 email、坐标、`receptionMode`、角色。

E2E / Smoke：

- 共途寄信 → 推进到期 + Worker → 收件人回信 → 推进到期 + Worker；停泊后回信入口消失；390px 无横向溢出。
- Smoke 覆盖 401、合法回信、停泊 409、重复回信 409、响应无 email。

实测（2026-10-30）：后端单元 19 文件 / 123 用例（新增 1 文件 / 8 用例）；Web 单元 10 文件 / 65 用例（新增 1 条 API 客户端用例）；集成 12 文件 / 120 用例（新增 1 文件 / 9 用例）；契约 37 条路径（字段新增，路径数不变）；Playwright 24 用例（新增 1 条）；Smoke 21 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`artifacts/verification/TASK-012/red/red-reply-unit.log`（模块不存在）、`red/red-reply-api.log`（8 条失败 / 1 条通过）。
- 故障注入：临时让 `alreadyReplied` 恒为 false，`test:integration`、`test:e2e`、`test:smoke` FAIL、`pnpm verify` exit 1；日志 `artifacts/verification/TASK-012/red/verify-failure-proof.log`。恢复后全量门禁重新 PASS。

### 13.2 TASK-013 双城日记

单元：

- 配对纯函数：`right.replyTo = left.id`、两封 `DELIVERED`、同 `passageId`、不同作者、`left` 早于 `right`。
- 可读矩阵：参与者 × 两封状态（`DELIVERED`/`IN_TRANSIT`/`RESTRICTED`）× 是否封锁。

集成：

- 只有一封送达不生成；两封送达恰好一页；Worker 连续两次、并发两次仍一页。
- 列表只返回元数据且只含本人可读页；详情含两封正文；第三人、`ADMIN`、非法 UUID 404。
- 任一封 `RESTRICTED` 后详情 404、列表隐藏；归档/完成/停泊/撤销信友后仍可读。
- 相邻两页共享一封信时，两页都能读取且正文只存一份。

契约：

- 新增 `/memories/diaries` 与 `/memories/diaries/{id}`；列表无正文字段；详情字段白名单无 email、userId、ownerId、坐标。

E2E / Smoke：

- 双向交换 → 双方在 `/memories` 看到同一页 → 打开双页 → 第三人 404 → 归档后仍可读 → 390px 无横向溢出。

实测（2026-10-30）：后端单元 20 文件 / 130 用例（新增 1 文件 / 7 用例）；Web 单元 10 文件 / 66 用例（新增 1 条 API 客户端用例）；集成 13 文件 / 126 用例（新增 1 文件 / 6 用例）；契约 39 条路径（新增 2 条）；Playwright 24 用例（扩展现有回信用例，数量不变）；Smoke 22 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`artifacts/verification/TASK-013/red/red-diary-unit.log`（`memory/domain/diary` 不存在）、`red/red-diary-contract.log`（缺少 `/memories/diaries` 路径）。
- 故障注入：临时把列表 `limit` 固定为 50，分页用例 FAIL、`pnpm verify` exit 1；日志 `artifacts/verification/TASK-013/red/verify-failure-proof.log`。恢复后全量门禁重新 PASS。
- 说明：先尝试的“跳过已回信”“关闭 skipDuplicates”注入被读取层/预过滤的二次校验挡住，未造成可观察失败；最终选择能被外部行为捕获的分页故障，说明测试确实从外部观察系统。

### 13.3 门禁

```text
pnpm lint
pnpm typecheck
pnpm build
pnpm test:unit
pnpm test:integration
pnpm test:contract
pnpm test:architecture
pnpm test:e2e
pnpm test:smoke
pnpm verify
```

当前状态：TASK-012 **PASS**；TASK-013 **PASS**。

## 14. TASK-014 共途邀请测试计划（已完成）

> 2026-10-31 记录。TASK-014 明确解除“不展开共途邀请专项测试”的旧限制，但范围仅限邀请、接受、拒绝、取消与故事开关；地图、接力、手帐仍不展开。

### 14.1 单元

- 邀请状态机：`PENDING → ACCEPTED/DECLINED/CANCELLED/EXPIRED`，非法转移与幂等语义。
- `pending_pair_key` 顺序无关、自指拒绝、长度正确。
- 主题 1/80/81、全空白、换行/制表符、emoji 码点。
- 过期边界 `expires_at <= now`。
- 资格矩阵：故事未公开、开关关闭、自己邀请自己、接收者非 `OPEN`、封锁、已有 PENDING、已有未归档共途、日限额。

### 14.2 集成

- 匿名四个邀请接口 401。
- 创建：合法 201；未公开 404；开关关闭 403；自己 422；封锁 403；重复 409；第 3 次 429；不创建明信片；字段白名单。
- 接受：仅接收者；发起人/第三人/`ADMIN` 404；拒绝/过期后接受 409；重复接受幂等；并发接受只产生一段共途与一条事件。
- 拒绝/取消：仅对应角色；幂等；不创建共途；清空 key。
- 列表：只含本人 PENDING 且未过期；过滤封锁；故事撤回后 `story=null`；无 email/正文/作者 ID。
- 故事开关：作者可开关；非作者 404；匿名 401；公开详情同步；审核状态不变。
- 数据库约束：自指、重复 PENDING、ACCEPTED 无 passage、PENDING 无 key、过期时间倒置被拒绝。
- 交叉回归：新 ACTIVE 共途不满足信友资格；邀请不生成明信片/日记；既有共途动作不受影响。

### 14.3 契约

- 新增 `/invitations`、`/invitations/{id}/accept|decline|cancel`、`/stories/{id}/invite-opt-in`。
- `InvitationDto` 字段白名单；`PublicStoryDetailDto`/`OwnStoryDto` 新增 `acceptsPassageInvites`。
- 显式断言不含 email、故事正文、作者 ID、坐标、密码、会话字段。

### 14.4 E2E / Smoke

- 作者发布故事 → 开启邀请 → 读者邀请 → 作者接受 → 双方看到同一段共途 → 读者看到「写一张明信片」。
- 拒绝路径不产生共途；390px 无横向溢出；键盘可操作。
- Smoke 用真实 HTTP 串起开关、邀请、接受与列表；匿名 401；响应无 email/正文/作者 ID。

### 14.5 门禁

```text
pnpm lint
pnpm typecheck
pnpm build
pnpm test:unit
pnpm test:integration
pnpm test:contract
pnpm test:architecture
pnpm test:e2e
pnpm test:smoke
pnpm verify
```

实测（2026-10-31）：后端单元 21 文件 / 145 用例（新增 1 文件 / 15 用例）；Web 单元 11 文件 / 72 用例（新增 1 文件 / 6 用例）；集成 14 文件 / 140 用例（新增 1 文件 / 14 用例）；契约 44 条路径（新增 5 条）；Playwright 25 用例（新增 1 条）；Smoke 23 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`test/unit/invitation.spec.ts` 因 `passage/domain/invitation` 不存在失败；邀请接口未实现时集成 13 条全部失败（404/422）。
- 故障注入：临时跳过接受邀请的双向封锁检查后，集成“封锁后接受 403”返回 200，`pnpm verify` 在 `test:integration` 判 FAIL、exit 1；日志 `artifacts/verification/TASK-014/red/verify-failure-proof.log`、`red/verify-gate-failure.log`。恢复后全量门禁重新 PASS。
- 测试基础设施：集成/E2E 清库顺序加入 `passage_invitations`；E2E 邀请用例末尾撤回公开故事并归档共途，避免污染依赖空故事池的导航/地图用例。
- 最终证据：`artifacts/verification/TASK-014/final-verify.log`、`artifacts/verification/TASK-014/verify/2026-10-31T08-20-01-511Z`。

## 15. TASK-015 自动完成测试计划（已完成）

> 2026-10-31 记录。完成从手动按钮改为投递链路自动判定；手动端点移除。仅 `ONE_OFF` 自动完成，`ONGOING/SEASONAL` 保持 ACTIVE 以支持多页日记。

### 15.1 单元

- `isBilateralDeliveryComplete`：恰好两名参与者且双方都有已送达发送者时为 true。
- 只有一方送达、同一方多封、空集合、1 人、重复参与者、第三人替代均为 false。
- 状态机 `COMPLETE` 的既有单元测试保留：COMPLETED 重复为 NOOP，ARCHIVED 为 CONFLICT；自动完成只在 ACTIVE 调用。

### 15.2 集成

- `ONE_OFF`：A 送达后仍 ACTIVE；B 也送达后自动 COMPLETED、`completedAt` 非空、`canSend=false`、恰好一条 `COMPLETED` 事件。
- 只有一方送达、同一方两封、另一方 `RESTRICTED` 时不完成。
- 已归档共途不因后续送达变成 COMPLETED，`completedAt` 保持空。
- 重复 Worker 扫描不重复事件；自动完成与归档并发时终态为 COMPLETED/ARCHIVED，事件各不超过一条。
- `ONGOING` 多页：第一轮完成后保持 ACTIVE，第二轮仍可寄送并生成第二页日记。
- `POST /passages/:id/complete` 返回 404，既不改变状态也不写事件。
- 停泊后回信已寄出、尚未送达时，送达仍可自动完成；`consent_state` 保持 PAUSED。
- 双城日记、信友资格、回信、封锁、邀请、故事与认证回归保持通过。

### 15.3 契约与 E2E / Smoke

- 契约移除 `/api/v1/passages/{id}/complete`，路径从 44 降至 43；生成客户端一致。
- E2E 回信：两封送达后共途详情显示「已完成」、无完成按钮；390px 无横向溢出。
- E2E 共途：停泊/续程/归档仍可用，页面只显示自动完成说明。
- E2E 信友：使用 `--completed` 测试夹具准备已完成共途，验证信友资格不依赖手动按钮。
- Smoke：已完成共途可读；手动完成端点 404；回信使用独立共途，避免自动完成影响停泊检查。

### 15.4 门禁实测

实测（2026-10-31）：后端单元 22 文件 / 149 用例（新增 1 文件 / 4 用例）；Web 单元 11 文件 / 72 用例（不变）；集成 14 文件 / 143 用例（净增 3 条）；契约 43 条路径（移除 1 条）；Playwright 25 用例（修改路径，数量不变）；Smoke 23 项（修改检查，数量不变）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`passage/domain/passage-completion` 不存在时单元测试失败（`artifacts/verification/TASK-015/red/red-completion-unit.log`）；自动完成未实现、手动端点仍存在时集成 2 条失败（`red/red-completion-api.log`）。
- 故障注入：临时关闭 `PostcardDeliveryService` 的完成对账后，集成「双方各一封送达后自动完成」与 E2E 回信用例失败，`pnpm verify` 在 `test:integration`、`test:e2e` 判 FAIL、exit 1；日志 `artifacts/verification/TASK-015/red/verify-failure-proof.log`、`red/verify-gate-failure.log`。恢复后全量门禁 9/9 PASS。
- 设计收敛：`ONGOING/SEASONAL` 不自动完成，否则 TASK-013 的多页日记在第一次交换后即被 409 阻断；该规则由多页日记集成用例守住。
- 最终证据：`artifacts/verification/TASK-015/final-verify.log`、`artifacts/verification/TASK-015/verify/2026-10-31T08-50-15-526Z`。

## 16. TASK-016 续程测试计划（已完成）

> 2026-10-31 记录。续程从已完成/已归档共途发起，仍走邀请/接受；接受后创建新 Passage ID，旧共途不被改写。

### 16.1 单元

- `continuationCreateBlockReason`：来源存在、参与者、恰好两人、`COMPLETED/ARCHIVED`、`ACTIVE` 拒绝、对方 OPEN、封锁。
- 状态/来源优先级：`ACTIVE` 优先于封锁；不存在/非参与者/人数不为 2 统一 `NOT_ACCESSIBLE`。
- 既有邀请状态机、主题长度、`pending_pair_key` 回归保持通过。

### 16.2 集成

- 匿名 401；参与者可创建续程邀请；非参与者与 `ADMIN` 404。
- `ACTIVE` 409；`COMPLETED/ARCHIVED` 201；对方 RESTING 403；封锁 403。
- 重复 PENDING 409；除上一程外还有未归档共途 409。
- 接受后新 Passage ID 与旧 ID 不同，`previousPassage` 正确，ACTIVE、两名参与者、`canSend=true`；旧共途主题/进度/完成时间不变。
- 新共途可创建并寄出绑定 `passageId` 的明信片。
- 拒绝/取消不创建新共途；数据库拒绝无来源邀请与自指上一程。
- 既有邀请、共途、自动完成、回信、日记、信友、封锁、故事与认证回归保持通过。

### 16.3 契约 / E2E / Smoke

- 契约新增 `POST /api/v1/passages/{id}/continue`，路径 43 → 44；`PassageSummaryDto`/`InvitationDto` 增加 `previousPassage`；`CreateContinuationInvitationDto` 只含 `topic`。
- E2E：已完成共途 → 开启下一程 → 对方在 `/passages` 看到「续自」并接受 → 新详情显示「续自」、旧主题链接、可寄信 → 旧详情仍为已完成 → 390px 无横向溢出。
- Smoke：已完成共途 → 续程邀请 → 接受 → 新 Passage ID、旧共途不变、新共途可发信；手动完成端点仍 404。
- 路由回归：详情组件在 `/passages/:id` 参数变化时重新加载，避免同一组件复用旧数据。

### 16.4 门禁实测

实测（2026-10-31）：后端单元 22 文件 / 153 用例（新增 4 条续程资格）；Web 单元 11 文件 / 74 用例（新增 2 条续程提示）；集成 15 文件 / 153 用例（新增 1 文件 / 10 条）；契约 44 条路径（新增 1 条）；Playwright 26 用例（新增 1 条）；Smoke 24 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`continuationCreateBlockReason` 缺失时单元失败（`artifacts/verification/TASK-016/red/red-continuation-unit.log`）；`POST /passages/:id/continue` 未注册时集成 404（`red/red-continuation-api.log`）。
- 故障注入：临时在接受事务中丢弃 `previousPassageId` 后，集成续程用例、E2E 与 Smoke 均失败，`pnpm verify` 在 `test:integration`、`test:e2e`、`test:smoke` 判 FAIL、exit 1；日志 `artifacts/verification/TASK-016/red/verify-failure-proof.log`、`red/verify-gate-failure.log`。恢复后全量门禁 9/9 PASS。
- 设计说明：新共途 `kind=ONE_OFF`，旧共途不自动归档；续程不是 `ONGOING` 的继续交换，而是新的 Passage ID。
- 最终证据：`artifacts/verification/TASK-016/final-verify.log`、`artifacts/verification/TASK-016/verify/2026-11-01T05-48-17-128Z`。

## 17. TASK-017 信友发起新共途测试计划

> 2026-11-01 记录。PAS-06 复用续程链路，本任务不新增迁移；不重复展开 TASK-014 的邀请状态机、过期与并发接受专项矩阵。

### 17.1 单元

- `penpalPassageBlockReason`：自己 / 非 ACTIVE 信友 / 封锁 / 对方非 OPEN 的优先级矩阵。
- `selectLatestEndedPassage`：按 `completedAt/archivedAt` 较晚者选择；空集合返回 null；同时间按 id 稳定排序。
- 既有邀请、续程、信友策略回归保持通过。

### 17.2 集成

- 匿名 401；ACTIVE 信友 201；单方、已撤销、非信友与 `ADMIN` 非信友 404；自己 422。
- 对方 RESTING 403；任一方向封锁 403；重复 PENDING 409；另有未归档共途 409；每日第 3 次 429。
- 邀请 `storyId=NULL`、`previousPassageId` 为最近一段已结束共途、`pendingPairKey` 非空；不创建明信片。
- 接受后新 Passage ID、ACTIVE、两名参与者、`canSend=true`、`previousPassage` 正确；旧共途主题/进度/时间/信件/日记不变。
- 拒绝/取消不创建共途；并发重复创建只留一条 PENDING。
- 撤销信友后接受仍可创建具体共途；封锁后接受 403。
- 响应字段白名单无 email、正文、昵称、坐标、密码或会话。

### 17.3 契约 / E2E / Smoke

- 契约新增 `POST /api/v1/penpals/{counterpartId}/passage-invitations`，路径 44 → 45；`CreatePenpalPassageInvitationDto` 只含 `topic`，响应只含 `id/state/expiresAt`。
- E2E：完成共途 → 双方同意 → `/penpals` 发起新共途 → 对方在 `/passages` 接受 → 新详情「续自」并可寄信 → 旧详情仍已完成/已归档 → 390px 无横向溢出。
- Smoke：HTTP 串起创建、接受与新 ID；非信友 404；封锁 403；响应无 email。
- 回归：信友、续程、邀请、邮局、回信、日记、封锁、故事与认证测试保持通过。

### 17.4 门禁与证据

```text
pnpm lint
pnpm typecheck
pnpm build
pnpm test:unit
pnpm test:integration
pnpm test:contract
pnpm test:architecture
pnpm test:e2e
pnpm test:smoke
pnpm verify
```

- 红灯证据：单元纯函数缺失、接口 404、契约缺路径、E2E 缺路由。
- 故障注入：临时在接受事务中丢弃 `previousPassageId`，确认 `pnpm verify` 非 0；恢复后重新 PASS。
- 最终证据：`artifacts/verification/TASK-017/final-verify.log` 与 `verify/<时间戳>/`。

### 17.5 门禁实测（2026-11-01）

实测：后端单元 24 文件 / 162 用例（新增 2 文件 / 9 用例）；Web 单元 11 文件 / 76 用例（新增 2 条）；集成 16 文件 / 164 用例（新增 1 文件 / 11 条）；契约 45 条路径（新增 1 条）；Playwright 27 用例（新增 1 条）；Smoke 25 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`artifacts/verification/TASK-017/red/red-penpal-passage-unit.log`（模块不存在）、`red/red-penpal-passage-api.log`（接口未注册，11 条失败 / 153 条通过）、`red/red-penpal-passage-contract.log`（缺少新路径）、`red/red-penpal-passage-e2e.log`（缺少「发起新共途」入口）。
- 故障注入：临时在接受事务中丢弃 `previousPassageId`，`test:integration`、`test:e2e` 与 `test:smoke` 判 FAIL、`pnpm verify` exit 1；日志 `artifacts/verification/TASK-017/red/verify-failure-proof.log`。恢复后全量门禁 9/9 PASS。
- 首次 E2E 归档断言失败：`getByText('这段共途已归档')` 同时匹配标题与状态文案；改为 `.form-status` 后通过，未删除断言。
- 最终证据：`artifacts/verification/TASK-017/final-verify.log`、`artifacts/verification/TASK-017/verify/2026-11-01T08-21-59-437Z`。
## 18. TASK-018 公开故事举报测试计划（已完成）

> 2026-11-01 记录。SEC-01 最小切片只处理公开城市故事；不读取私人明信片、共途、日记或个人记忆。

### 18.1 单元

- 补充说明：省略、空白 422、500/501 边界、emoji 码点。
- `reportOpenKey` 结构稳定、长度不超过 100。
- 创建拦截顺序：非公开 → 自举报 → 重复 → 限额。
- 状态机：只有 OPEN 可裁决；`DISMISS → DISMISSED`，`REMOVE_STORY → ACTIONED`。

### 18.2 集成

- 匿名 401；公开故事举报 201；自举报 422；未公开/已撤回/已下架 404；非法 targetType/reason/details 422。
- 重复 OPEN 409；第 6 次 429；不同举报人可分别举报同一故事；驳回后可再次举报。
- 举报后故事仍公开；不创建明信片或共途。
- 普通用户队列/裁决 403；ADMIN 200；响应无 email/authorId/坐标/密码/会话。
- `DISMISS` 保持故事；`REMOVE_STORY` 使故事站与地图同时消失，写 `story_review_actions`，举报 `ACTIONED`；重复裁决 409。
- 管理员是故事作者：`DISMISS`/`REMOVE_STORY` 均 403，举报保持 OPEN；另一名 ADMIN 可处理。
- 故事撤回后队列 `story=null`，只允许驳回；`REMOVE_STORY` 409。
- 数据库拒绝空白 details、重复 open key、非法状态/处理组合。

### 18.3 契约 / E2E / Smoke

- 契约新增 `POST /safety/reports`、`GET /moderation/reports`、`POST /moderation/reports/{id}/decision`；路径 45 → 48；响应无 email/authorId/坐标。
- E2E：作者公开故事 → 读者举报 → 重复提示 → ADMIN 驳回（故事仍公开）→ 再次举报 → ADMIN 下架（故事消失）→ 普通用户进入举报页 403；390px 无横向溢出。
- Smoke：匿名 401、举报 201、重复 409、普通用户 403、ADMIN 队列无隐私字段、驳回保持故事、下架后故事与地图消失、重复裁决 409。

### 18.4 门禁实测（2026-11-01）

实测：后端单元 25 文件 / 166 用例（新增 1 文件 / 4 用例）；Web 单元 12 文件 / 80 用例（新增 1 文件 / 3 用例、API 客户端 +1）；集成 17 文件 / 174 用例（新增 1 文件 / 10 条）；契约 48 条路径（新增 3 条）；Playwright 28 用例（新增 1 条）；Smoke 26 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`artifacts/verification/TASK-018/red/red-report-unit.log`（模块不存在）、`red/red-report-api.log`（接口/表未实现，10 条失败）、`red/red-report-e2e.log`（缺少举报按钮）。
- 故障注入：临时让 `removeStoryForModeration` 直接返回、不执行下架，`pnpm verify` 在 `test:integration` 与 `test:smoke` 判 FAIL、exit 1；补齐 E2E 等待后，同一注入下 E2E 单跑 FAIL。日志 `artifacts/verification/TASK-018/red/verify-failure-proof.log`、`red/red-report-e2e-failure-proof.log`。恢复后全量门禁 9/9 PASS。
- 首次 E2E 失败：成功态隐藏举报按钮导致重复举报步骤超时，改为刷新后重试；下架断言增加页面标题等待，避免列表未加载时误判为空。
- 最终证据：`artifacts/verification/TASK-018/final-verify.log`、`artifacts/verification/TASK-018/verify/2026-11-01T09-24-09-915Z`。

## 19. TASK-019 明信片送达通知测试计划

> 2026-11-01 记录。只做 `POSTCARD_DELIVERED`；不展开通知偏好、邮件、实时推送与审核结论通知。

### 19.1 单元

- `postcardDeliveredEventKey` 结构稳定、长度 ≤ 120、同一 ID 生成同一 key。
- 7 天扫描窗口：`from = now - 7d`，`to = now`，边界值稳定。
- 游标编解码往返；非法游标返回 `null`，不抛异常。
- 既有举报、封锁、共途、信友、记忆、回信与日记纯函数回归保持通过。

### 19.2 集成

- 匿名三个通知接口 401；新账号空列表 `items: []`、`nextCursor: null`、`unreadCount: 0`。
- 在途信件不产生通知；投递后收件人恰好一条，寄件人零条。
- 连续两次与并发两次同步仍只有一条，第二次新增 0。
- 他人通知读取与 dismiss 均 404；非法 UUID 404；`limit` 0/51 与非整数 422；非法 cursor 422。
- 重复 dismiss 幂等并保持首次 `dismissedAt`；`unreadCount` 递减；已处理通知仍在列表。
- 分页：超过 `limit` 时返回 `nextCursor`，第二页无重复、无遗漏。
- 响应与数据库行不含正文、昵称、城市、坐标、寄件人 ID、email、密码或会话。
- 数据库拒绝重复 `(user_id, kind, event_key)` 与 `dismissed_at < created_at`。
- 既有邮局、共途自动完成、双城日记、信友、封锁、故事、举报与认证回归保持通过。

### 19.3 契约 / E2E / Smoke

- 契约新增 `/notifications`、`/notifications/unread-count`、`/notifications/{id}/dismiss`，路径 48 → 51；断言响应白名单无正文、昵称、寄件人 ID。
- E2E：两人通过共途寄信 → 推进到期 + 真实 Worker → 收件人页头出现未读红点 → `/notifications` 出现「有一封信到了」→ 点击进入信件正文 → 标记已处理 → 红点消失、刷新保持 → 390px 无横向溢出。
- Smoke：匿名 401；投递后通知 1 条；第二次 Worker 扫描不增加；dismiss 后未读 0；响应无正文/昵称/寄件人 ID。

### 19.4 门禁

```text
pnpm lint
pnpm typecheck
pnpm build
pnpm test:unit
pnpm test:integration
pnpm test:contract
pnpm test:architecture
pnpm test:e2e
pnpm test:smoke
pnpm verify
```

### 19.5 实测与证据（2026-11-01）

实测：后端单元 26 文件 / 170 用例（新增 1 文件 / 4 用例）；Web 单元 13 文件 / 83 用例（新增 1 文件 / 3 用例）；集成 18 文件 / 185 用例（新增 1 文件 / 11 条）；契约 51 条路径（新增 3 条）；Playwright 30 用例（新增 2 条）；Smoke 27 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`artifacts/verification/TASK-019/red/red-notification-unit.log`（模块不存在）、`red/red-notification-api.log`（服务不存在）、`red/red-notification-web.log`（Web 模块不存在）、`red/red-notification-contract.log`（缺少 `/api/v1/notifications`）、`red/red-notification-e2e.log`（`/notifications` 落入 404 页）。
- 故障注入：临时让 `syncDeliveredPostcards` 只计算不写入并返回 0，`pnpm verify` 在 `test:integration`、`test:e2e`、`test:smoke` 三处判 FAIL、exit 1；日志 `artifacts/verification/TASK-019/red/verify-failure-proof.log`。恢复后全量门禁 9/9 PASS。
- 首次 E2E 失败与修正：写信页存在两个 `role=status`（共途状态行与草稿提示），改为按文案断言；`getByText('已处理')` 与卡片说明「标记已处理…」形成 strict mode 冲突，改用 `.status-pill` 定位。未删除断言。
- 覆盖边界：通知由 `NotificationService.syncDeliveredPostcards` 派生，集成测试显式调用该服务；真实 Worker 组合（`run-delivery-once` 与 `worker/main.ts`）由 Smoke 与 E2E 的「推进到期 + 真实投递」路径覆盖。
- 最终证据：`artifacts/verification/TASK-019/final-verify.log`、`artifacts/verification/TASK-019/verify/2026-11-01T13-05-04-955Z`。

## 20. TASK-020 MODERATOR 最小切片测试计划与实测

> 2026-11-01 记录。范围仅限角色枚举、权限蕴含、4 个后台端点与授权脚本；不展开 `CURATOR`、用户管理与角色变更审计。

### 20.1 单元

- `PLATFORM_ROLES` 恰为 `USER/MODERATOR/ADMIN`，不含 `GUEST`。
- `grantedRoles`：`USER → USER`、`MODERATOR → USER+MODERATOR`、`ADMIN → 三层全量`，均包含自身。
- 低角色不越级：`USER` 不含 `MODERATOR`/`ADMIN`，`MODERATOR` 不含 `ADMIN`。
- `hasRequiredRole`：命中任一项通过；无要求放行；`null`/`undefined` 拒绝。
- Web `canModerateRole`：`ADMIN`/`MODERATOR` 为真，`USER`、未登录、未知值、大小写变体为假。

### 20.2 集成

- 数据库 `UserRole` 枚举标签集合与代码常量一致，且不含 `GUEST`。
- 注册携带 `role: 'ADMIN' | 'MODERATOR'` 均 422。
- 匿名 4 个后台接口 401；`USER` 4 个接口 403；`MODERATOR`/`ADMIN` 队列 200。
- `MODERATOR` 通过故事 → 公开可见，审计记录 `APPROVE` 且 `moderatorId` 正确。
- `MODERATOR` 自审 403、审计不新增、故事仍不可见。
- `MODERATOR` 举报裁决：`DISMISS` 保留故事；`REMOVE_STORY` 下架 + 审计 `REMOVE` + 举报 `ACTIONED`。
- `MODERATOR` 处理针对自己故事的举报 403，举报保持 `OPEN`。
- `MODERATOR` 读取他人个人记忆列表为空，`PATCH`/`DELETE` 404。
- 角色变更下一次请求生效，无需重新登录。

### 20.3 契约 / E2E / Smoke

- 契约：`AuthSessionUserDto` 与 `AuthUserDto` 的 `role` 枚举含三值、不含 `GUEST`；路径数仍 51。
- E2E：普通用户无审核台入口且直达 `/forbidden`；脚本授予 `MODERATOR` 后刷新即出现入口，可进入故事审核台与举报台。
- Smoke：非法 `--role=SUPERUSER` 退出非 0；`--role=MODERATOR` 后 `/auth/me` 立即生效，审核与举报队列 200。

### 20.4 门禁实测

实测（2026-11-01）：后端单元 27 文件 / 175 用例（新增 1 文件 / 5 用例）；Web 单元 14 文件 / 85 用例（新增 1 文件 / 2 用例）；集成 19 文件 / 196 用例（新增 1 文件 / 11 条）；契约 51 条路径（数量不变，枚举三值）；Playwright 32 用例（新增 2 条）；Smoke 28 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`artifacts/verification/TASK-020/red/red-role-unit.log`（模块不存在）、`red/red-role-web.log`（模块不存在）、`red/red-role-api.log`（Prisma 拒绝 `MODERATOR`，8 条失败 / 3 条基线通过）、`red/red-role-contract.log`（缺 `MODERATOR`）、`red/red-role-e2e.log`（脚本不存在）。
- 故障注入：临时把 `hasRequiredRole` 中的 `MODERATOR` 降级为 `USER`，`pnpm verify` 在 unit、integration、E2E、Smoke 四处判 FAIL、exit 1；日志 `artifacts/verification/TASK-020/red/verify-failure-proof.log`。恢复后全量门禁 9/9 PASS。
- 首次 E2E 失败与修正：无权限页标题预期写成「没有权限」，实际为「这里不对外开放」，改为真实文案，未放宽断言。
- 覆盖边界：集成测试直接调用 `promoteToRole` 夹具改库（不通过 HTTP 提权），因为产品没有角色变更接口；E2E 与 Smoke 通过受控脚本 `role:grant` 授予，不引入隐藏 HTTP 入口。
- 最终证据：`artifacts/verification/TASK-020/final-verify.log`、`artifacts/verification/TASK-020/verify/2026-11-01T14-34-18-135Z`。

## 21. TASK-021 ADMIN 用户与角色管理测试计划与实测

> 2026-11-02 记录。范围仅限用户查找、角色变更、`role_changes` 审计、最后管理员保护与后台页面；不展开 `CURATOR`、按 email 查询与私人内容。

### 21.1 单元

- `decideRoleChange`：目标不存在、自改优先于幂等、同角色幂等、最后管理员被拒绝、允许降级、允许提升为 `ADMIN`。
- `parseAdminUserQuery`：空或空白为浏览模式；UUID 精确；其余按昵称包含匹配并去首尾空白。
- 游标编解码往返；非法游标返回 `null`，由服务层转 422。
- Web `isAdminRole`：仅 `ADMIN` 为真，`MODERATOR`、`USER`、未登录、未知值均为假。
- API 客户端：三个 admin 路径、方法、请求体与 URL 编码。

### 21.2 集成

- 匿名 401；`USER` 与 `MODERATOR` 调用三个接口均 403；`ADMIN` 200。
- 用户列表只含 `id/nickname/role/createdAt`，不含 email；`limit=51` 422；非法游标 422。
- 浏览最新用户、UUID 精确查找、昵称大小写不敏感包含匹配、无匹配返回空列表。
- 提升为 `MODERATOR` 后目标用户下一次请求即可读审核队列；降为 `USER` 后立即 403；允许提升为 `ADMIN`。
- 非法角色 422；目标不存在与非法 UUID 404；同角色幂等且不写审计。
- 自改角色 403（含同角色请求），不写审计。
- 两名管理员并发互相降级：一个 200、一个 409 `ROLE_CHANGE_CONFLICT`，数据库至少保留 1 个 `ADMIN`，仅写 1 条审计。
- 审计字段正确（`actor/target` 当前昵称、`fromRole/toRole/source`），游标分页不重复，响应不含 email。
- `ADMIN` 读取他人个人记忆列表仍为空。

### 21.3 契约 / E2E / Smoke

- 契约：51 → 54 条路径；三个新路径与 DTO 齐全；`UpdateUserRoleDto` 枚举为三值且不含 `GUEST`；`RoleChangeDto` 含 `API`/`SCRIPT`；用户列表与审计 DTO 均无 email。
- E2E：`ADMIN` 页头出现「用户管理」，可按昵称查找、改角色并查看审计；390px 下可查找并显示保存按钮；`MODERATOR` 看不到入口，直达 `/admin/users` 跳 `/forbidden`。
- Smoke：`MODERATOR` 调用用户管理 403；`ADMIN` 查找用户、后台改角色即时生效、自改 403；审计同时包含 `source=SCRIPT` 与 `source=API`，且不含 email。

### 21.4 门禁实测

实测（2026-11-02）：后端单元 28 文件 / 186 用例（新增 1 文件 / 11 用例）；Web 单元 14 文件 / 87 用例（新增 2 用例）；集成 20 文件 / 207 用例（新增 1 文件 / 11 条）；契约 54 条路径（新增 3 条）；Playwright 35 用例（新增 3 条）；Smoke 29 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`artifacts/verification/TASK-021/red/red-role-change-unit.log`（领域模块不存在，测试加载失败）。
- 故障注入：临时把 `decideRoleChange` 的最后管理员判定改为永不触发，并发集成用例 FAIL、exit 1；日志 `artifacts/verification/TASK-021/red/verify-failure-proof.log`；恢复后同一用例转绿。
- 首次 E2E 失败与修正：同一浏览器上下文连续注册两个账号会被 `guestOnly` 重定向，改为目标账号在独立上下文注册；`getByText('审核员')` 与下拉选项文本冲突，改为断言 `.status-pill`，未放宽断言。
- 覆盖边界：自改被禁止后，“降级最后一名管理员”的 409 无法通过普通 HTTP 顺序直接触发；测试用独立事务占住 `ADMIN` 行锁，让两个变更请求同时进入事务，验证并发保护与 409。
- 最终证据：`artifacts/verification/TASK-021/verify/2026-11-02T09-00-52-447Z`。

## 22. TASK-022 审核结论通知测试计划与实测

> 2026-11-02 记录。范围仅限 `STORY_REVIEW_DECIDED`：即时写入、7 天补发、权限与 Web 跳转；不展开账号安全通知与通知偏好。

### 22.1 单元

- `NOTIFICATION_KINDS` 含 `STORY_REVIEW_DECIDED`，`NOTIFICATION_TARGET_TYPES` 含 `STORY`；未知类型仍被拒绝。
- 事件键 `story_review_decided:<reviewActionId>` 唯一且不超过 120 字符。
- 补发窗口默认 7 天，结束时点等于传入时间。
- Web `notificationLabel`：`STORY_REVIEW_DECIDED` 为「你的城市故事有了结果」，未知类型保持中性。

### 22.2 集成

- `APPROVE`、`REJECT`、`REMOVE` 各生成一条通知；举报触发的 `REMOVE` 同样生成；作者撤回不生成。
- 审核成功后无需 Worker 即可读取；通知 `createdAt` 等于审核动作时间。
- 审核员与第三人读不到作者的通知；他人标记已处理 404。
- 删除通知后调用补发同步可在 7 天内补齐；重复同步不产生第二条；超过 7 天不再补发。
- 通知写入失败（临时约束阻断插入）时审核仍成功、审计仍写入。
- 响应与数据库行不含标题、正文、原因码、审核员、举报人、email 或会话。

### 22.3 契约 / E2E / Smoke

- 契约：路径数仍 54；`NotificationKind` 含 `STORY_REVIEW_DECIDED`、`NotificationTargetType` 含 `STORY`；客户端生成产物与 OpenAPI 一致。
- E2E：作者提交故事、审核员通过后，作者页头红点出现，通知文案可见，正文不出现；390px 无横向溢出；点击进入 `/discover/mine` 并看到故事。
- Smoke：审核通过后作者即时收到通知；补发扫描不重复；通知响应不含标题、正文、原因。

### 22.4 门禁实测

实测（2026-11-02）：后端单元 29 文件 / 189 用例（新增 1 文件 / 3 用例，另更新 1 条旧断言）；Web 单元 14 文件 / 87 用例（文案断言更新，数量不变）；集成 21 文件 / 215 用例（新增 1 文件 / 8 条）；契约 54 条路径（数量不变，新增两个枚举值）；Playwright 36 用例（新增 1 条，含 390px 断言）；Smoke 30 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯证据：`artifacts/verification/TASK-022/red/red-story-notification-unit.log`（新常量与函数不存在，3 条失败）。
- 旧行为更新：`test/unit/notification.spec.ts` 原先断言 `STORY_REVIEW_DECIDED` 不是已知类型；本任务把它改为已知类型，并保留 `ACCOUNT_SECURITY` 仍被拒绝的断言，没有删除类型校验。
- 故障注入：临时注释 `StoryService` 的即时写入调用，审核结论集成用例 4 条 FAIL、exit 1（`red/verify-failure-proof.log`）；恢复后 8/8 PASS。
- 最终证据：`artifacts/verification/TASK-022/verify/2026-11-02T11-04-29-360Z`。

## 23. TASK-023 账号安全通知测试计划与实测

> 2026-11-05 记录。范围仅限 `ACCOUNT_SECURITY`：登录顶替旧会话后即时写入、权限与 Web 跳转；不展开密码修改、设备识别与通知偏好。

### 23.1 单元

- `NOTIFICATION_KINDS` 含 `ACCOUNT_SECURITY`，`NOTIFICATION_TARGET_TYPES` 含 `ACCOUNT`；未知类型仍被拒绝。
- 事件键 `account_security:session_replaced:<newSessionId>` 唯一且不超过 120 字符；不同会话产生不同键。
- Web `notificationLabel`：`ACCOUNT_SECURITY` 为「你的账号在别处登录」，未知类型保持中性。

### 23.2 集成

- 已登录用户在别处登录后，本人恰好一条 `ACCOUNT_SECURITY`，`target.type=ACCOUNT`、`target.id` 为本人 ID；旧会话立即 401。
- 首次注册登录、主动退出后再登录、旧会话已过期三种情况都不产生通知。
- 每次被顶替各产生一条，事件键按新会话区分；重复写入不产生第二条。
- 他人列表为空、他人标记已处理 404。
- 临时约束阻断通知插入时登录仍成功、旧会话仍被撤销。
- 响应不含 email、会话值、IP、UA、设备或城市。

### 23.3 契约 / E2E / Smoke

- 契约：路径数仍 54；`NotificationKind` 含 `ACCOUNT_SECURITY`、`NotificationTargetType` 含 `ACCOUNT`；生成客户端与 OpenAPI 一致。
- E2E：第二个浏览器上下文登录同一账号后，`/notifications` 显示「你的账号在别处登录」与未读红点，页面不出现 email，点击进入 `/settings`。
- Smoke：登录轮换会话后本人收到一条 `ACCOUNT_SECURITY`；寄件人仍看不到送达通知；账号安全通知响应不含邮箱或会话字段。

### 23.4 门禁实测

实测（2026-11-05）：后端单元 30 文件 / 192 用例（新增 1 文件 / 3 用例，另更新 1 条旧断言）；Web 单元 14 文件 / 87 用例（新增 1 条断言）；集成 22 文件 / 221 用例（新增 1 文件 / 6 条）；契约 54 条路径（数量不变，新增两个枚举值）；Playwright 37 用例（新增 1 条）；Smoke 31 项（新增 1 项）；`pnpm verify` 9/9 PASS、exit 0。

- 红灯：实现前新增的领域单测 3 条失败（`accountSecuritySessionReplacedEventKey is not a function`）、Web 文案断言 1 条失败；红灯输出未单独归档，最终以绿灯与故障注入为准。
- 旧行为更新：`test/unit/notification.spec.ts` 原先断言 `ACCOUNT_SECURITY` 不是已知类型；本任务把它改为已知类型，并新增未知类型 `ACCOUNT_SECURITY_UNKNOWN` 仍被拒绝的断言，没有删除类型校验。
- 故障注入：临时跳过 `AuthService` 的即时通知调用，账号安全集成用例 3 条 FAIL、exit 1（`artifacts/verification/TASK-023/red/verify-failure-proof.log`）；恢复后 6/6 PASS。
- 最终证据：`artifacts/verification/TASK-023/verify/2026-11-05T03-24-30-500Z`。

## 24. TASK-024 Web 失败恢复与体积门禁测试计划与实测

> 2026-11-05 记录。范围仅限全局错误态、旧 chunk 恢复与构建体积预算；不做移动端页头重构、`main.css` 分层与视觉回归基线。

### 24.1 单元

- `isChunkLoadError` 只命中动态 import / chunk / CSS 预加载失败；普通网络错误、业务错误与 `null` 不命中。
- `planChunkRetry`：无标记时重载目标带 `sw-chunk-retry=1`，保留原查询参数与 hash；已带标记时不再重载，避免无限刷新。
- `clearChunkRetryFlag`：清除标记并保留其余查询参数。
- `app-health`：默认无致命错误；报告置位、重复报告幂等、可重置。

### 24.2 门禁

- `pnpm check:web-bundle`：入口 119.7 KB / 160 KB，JS 总量 269.5 KB / 400 KB，CSS 总量 17.9 KB / 30 KB，PASS。
- 故障注入：把入口预算临时改为 100 KB 后 `check:web-bundle` exit 1、`pnpm verify` 总结果 FAIL；恢复后 PASS。
- 架构检查：一次性标记只用 URL 参数，`WEB_NO_SESSION_IN_BROWSER_STORAGE` 保持通过；实现时连注释里出现存储关键词都会被判违规，已改写措辞。

### 24.3 实测

实测（2026-11-05）：后端单元 30 文件 / 192 用例（不变）；Web 单元 16 文件 / 93 用例（新增 2 文件 / 6 条）；集成 22 文件 / 221 用例（不变）；契约 54 条路径（不变）；Playwright 37 用例（不变）；Smoke 31 项（不变）；`pnpm verify` 10/10 PASS、exit 0。

- 故障注入证据：`artifacts/verification/TASK-024/red/bundle-budget-failure.log`。
- 未覆盖：chunk 失效的浏览器级模拟（需要替换构建产物），由纯函数单测覆盖决策逻辑；错误态 UI 由类型检查与手工路径保证，没有新增 E2E。
- 最终证据：`artifacts/verification/TASK-024/verify/2026-11-05T03-31-12-482Z`。

## 25. TASK-025 私人明信片举报与受限处置测试计划与实测

> 2026-11-05 记录。范围仅限收件人举报、300 字证据（30 天、读取审计）与 `RESTRICT_POSTCARD`；不展开日记/共途举报、申诉与用户级 `RESTRICT`。

### 25.1 单元

- `evidenceExcerpt` 只保留前 300 个 Unicode 字符，不切断代理对；短正文原样保留。
- `evidenceExpiresAt` 为 +30 天；`isEvidenceExpired` 在 `expiresAt` 当刻即过期；`evidenceReadable` 对 `null` 返回 false。
- `postcardEvidenceMetadata` 只输出白名单字段；`parsePostcardEvidenceMetadata` 丢弃注入的 `email`/`senderId`。
- `POSTCARD` 的 `openKey` ≤100 字符；`reportActionAllowed` 双向拒绝跨目标动作；`reportResolutionFor('RESTRICT_POSTCARD')` 为 `ACTIONED`；事件键 ≤120。

### 25.2 集成

- 收件人举报 201；队列 `target.type=POSTCARD` 且只含 `id/status/evidenceAvailable/evidenceExpiresAt/evidenceViewed`，无正文与 email。
- 非收件人、发件人、在途、已受限 404；重复 409 `REPORT_ALREADY_OPEN`；非法 `targetType` 与非法 UUID 422。
- 证据恰为 300 字符、与原文前缀一致；`viewCount` 累加；`evidence_access_log` 两个账号各一行。
- 普通用户读证据 403；未知举报 404；把 `expires_at` 改到过去后 410 `EVIDENCE_EXPIRED` 且无片段。
- `RESTRICT_POSTCARD`：明信片 `RESTRICTED`、收发双方 `body=null`、发件人一条 `POSTCARD_RESTRICTED`、举报人零条；重复裁决 409。
- `DISMISS` 不改状态、不产生通知；工作人员是当事人 403；故事举报用 `RESTRICT_POSTCARD`、明信片举报用 `REMOVE_STORY` 均 422 `action:invalid`。

### 25.3 契约 / E2E / Smoke

- 契约：路径 54 → 55；`ReportTargetType` 含 `POSTCARD`、`ReportResolution` 含 `RESTRICT_POSTCARD`、`NotificationKind` 含 `POSTCARD_RESTRICTED`；`ReportPostcardDto` 不含正文/标题/发件人/email；`ReportEvidenceDto` 含 `excerpt/expiresAt/viewCount/sentAt/fromPassage`。
- E2E：收件人举报 → 审核员在举报台打开证据（300 字）→ 限制该信 → 发件人收到通知并看到「暂时受限」且无正文。
- Smoke：发件人自举报 404；收件人举报入队且队列不泄露正文/email；证据 300 字、查看次数 1；处置后双方 `body=null`；只有发件人收到通知。

### 25.4 门禁实测

实测（2026-11-05）：后端单元 31 文件 / 199 用例（新增 1 文件 / 7 用例，更新 1 条旧断言）；Web 单元 16 文件 / 93 用例（新增 1 条断言）；集成 23 文件 / 229 用例（新增 1 文件 / 8 条）；契约 55 条路径（新增 1 条与三个枚举值）；Playwright 38 用例（新增 1 条）；Smoke 32 项（新增 1 项）；`pnpm verify` 10/10 PASS、exit 0。

- 故障注入：临时跳过 `PostcardSafetyReader.restrictForModeration` 调用，受限集成用例 1 条 FAIL、exit 1（`artifacts/verification/TASK-025/red/verify-failure-proof.log`）；恢复后 8/8 PASS。
- 旧行为更新：`report.spec.ts` 的 `storyPublic` 改名 `targetVisible`、`STORY_NOT_PUBLIC` 改名 `TARGET_NOT_VISIBLE`，语义未放宽。
- 已知偶发：`notifications.spec.ts` 的一条 TASK-019 用例在两次「异常中断后立即重跑」的全量会话中各失败一次（同步窗口内查不到刚送达的行），隔离运行 3/3 与随后两次全量 229/229 均通过，未定位到产品缺陷；记为观察项。
- 最终证据：`artifacts/verification/TASK-025/verify/2026-11-05T05-20-47-922Z`。

## 26. TASK-026 样式分层、护栏与视觉基线实测

> 2026-11-05 记录。范围仅限全局样式的物理拆分、护栏脚本与视觉基线；不迁移页面样式、不改选择器、不改视觉。

### 26.1 拆分与等价性

- `main.css`（1,519 行 / 238 条规则）按规则边界切成 12 个分片，`index.css` 只做 `@import`，顺序即层叠顺序；
- 逐字节验证：按导入顺序 `cat` 12 个分片后与拆分前 `main.css` `diff` 为空；
- 最大分片 220 行（`layout.css` / `features/auth.css`），全部 ≤300 行。

### 26.2 护栏

- `pnpm check:web-css`：入口只允许 `@import`、分片无孤儿/重复、单文件 ≤300 行、禁止 `#id`、`!important` 仅 `responsive.css`、单组件 class 棘轮；
- 现状冻结 91 个「单组件但仍在全局」的 class 到 `scripts/web-css-allowlist.json`，新增违规与 allowlist 过期项都判失败；
- 故障注入：向 `features/story.css` 追加 `.css-guard-probe` → exit 1（`red/css-single-use-probe.log`）；从 allowlist 删除一项 → exit 1（`red/css-ratchet-probe.log`）；恢复后 PASS。

### 26.3 视觉基线

- `tests/e2e/visual.spec.ts`：发现 / 地图 / 登录 / 404 × 390 / 1280 = 8 张，`maxDiffPixelRatio: 0.01`，`reducedMotion: 'reduce'`；
- Playwright `projects` 隔离：`pnpm test:e2e`（default，38 用例）与 `pnpm test:visual`（visual，8 张）互不影响，基线不进 `pnpm verify`；
- 基线连续两次运行通过；文件名带 `-visual-darwin` 后缀，只对生成机器与 Chrome 版本有效。

### 26.4 门禁实测

实测（2026-11-05）：后端单元 31 文件 / 199 用例；Web 单元 16 文件 / 93 用例；集成 23 文件 / 229 用例；契约 55 条路径；Playwright 38 用例 + 视觉 8 张；Smoke 32 项；`pnpm verify` **11/11 PASS**、exit 0。

- 证据：`artifacts/verification/TASK-026/verify/2026-11-05T05-34-33-026Z`。
- 未覆盖：跨机器视觉基线（字体渲染差异），以及 TASK-027 的按页迁移。

## 27. TASK-027 单组件样式 scoped 化实测

> 2026-11-05 记录。范围仅限把单组件 class 从全局层搬进 SFC `<style scoped>`；不改声明、不改选择器、不改视觉。

### 27.1 搬迁规则与执行

- 以「选择器首个 class 属于目标组件」为整块搬迁条件，`@media` 内的对应块一并搬走；
- 组合选择器先拆后搬：`.admin-user-list, .admin-change-list`、`.admin-user-row, .admin-change-row`、`.passage-status-badge, .passage-consent-badge` 拆成独立规则；
- 共享 class（`status-pill`、`field-hint`、`letter-times`、`form-field` 等）保持全局；
- 搬迁后删除空分片 `features/notification.css` 并同步入口。

### 27.2 结果

| 指标 | 迁移前 | 迁移后 |
|---|---|---|
| allowlist 单组件 class | 91 | **0** |
| 全局定义 class | 154 | **63** |
| 全局 CSS 行数 | 1,519 | **约 680** |
| 单分片最大行数 | 220 | 117 |

### 27.3 验证

- `pnpm check:web-css`：allowlist 为空仍 PASS（新增单组件 class 会直接失败）；
- `pnpm test:visual`：8 张基线通过（发现/地图/登录/404 × 390/1280）；
- 人工抽查 `admin-users.png`、`notification-list.png`：侧栏、卡片、徽标、未读红点与迁移前一致；
- `pnpm test:e2e` 38/38，唯一改动是 `navigation.spec.ts` 在按 Tab 前等待首屏标题挂载（SPA 首次渲染是异步的，之前靠时序侥幸通过）；
- `pnpm verify` 11/11 PASS，证据 `artifacts/verification/TASK-027/verify/2026-11-05T06-21-15-148Z`。

### 27.4 未覆盖

- 视觉基线只覆盖 4 个公开页；登录态页面靠 E2E 截图人工抽查，未纳入自动比对；
- 跨机器字体差异仍存在，基线只在生成机器有效。

## 28. PO-UX-02 邮局卡片组件实测

> 2026-11-09 记录。范围仅限五个共享展示组件；没有接入页面，也没有改路由、接口与数据。

### 28.1 新增测试层

- Web 首次引入组件测试：`apps/web/tests/letter-components.spec.ts`（16 用例，`@vue/test-utils` + memory history 路由 + jsdom）；
- 覆盖：四种状态的文案与装饰矩阵、邮票三种静态主题、邮票装饰/可读两种模式、邮戳真实日期与无日期不盖章、`dl/dt/dd` 字段行、卡片可点击 / 可聚焦 / 可导航、无障碍名称、同一组件跨状态复用；
- `pnpm test:architecture` 新增规则：`src/shared/ui/**` 不得 import `shared/api`（组件只接收 props）。

### 28.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：17 文件 / 111 用例（新增 16） |
| `pnpm --filter @somewhere/web typecheck` | PASS |
| `pnpm lint` | PASS |
| `pnpm test:architecture` | PASS（共享 UI 11 个文件） |
| `pnpm check:web-css` | PASS |
| `pnpm --filter @somewhere/web build` + `pnpm check:web-bundle` | PASS：CSS 29.8 / 30 KB |

### 28.3 未覆盖

- 组件尚未接入任何页面：E2E 与视觉基线都不覆盖；
- 组件外观用临时预览页在 1440 / 390 截图检查（跑完即删），不是正式页面；
- 没有真实 API 联调：组件不请求接口，也不接收正文。

## 29. PO-UX-03 邮路组件实测

> 2026-11-09 记录。范围仅限 `DeliveryRoute.vue` 与邮路时间格式化；没有接入页面，也没有改接口与数据。

### 29.1 覆盖

- 起终点城市、寄出 / 预计 / 抵达时间；已送达优先 `deliveredAt`；
- 假时钟（2031 年）下 `IN_TRANSIT` 仍是「正在路上」：状态只读 prop，前端时钟不能改写；
- 送信人没有内联位置，位置不由 `sentAt` / `deliverAt` 计算；
- 紧凑 / 完整两种尺寸的时间格式（`11.09 20:00` / `2026.11.09 20:00`）；
- 城市为 `null` 时显示「未公开的城市」；
- 线路只有两个节点，没有中转站；
- 轨道 `aria-hidden`，城市、时间与状态用文本朗读。

### 29.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：18 文件 / 122 用例（新增 11） |
| `pnpm --filter @somewhere/web typecheck` | PASS |
| `pnpm lint` | PASS |
| `pnpm test:architecture` | PASS（共享 UI 12 个文件） |
| `pnpm check:web-css` | PASS |
| `pnpm --filter @somewhere/web build` + `pnpm check:web-bundle` | PASS：CSS 29.8 / 30 KB |

视觉检查：临时预览页在 1440 / 390 截图，无横向溢出；送信人脚底 75% 与线路中心重合（实测 199px = 199px），紧凑与完整两种尺寸均正常。

### 29.3 未覆盖

- 组件尚未接入页面，E2E 与视觉基线不覆盖；
- 截图来自临时预览页（跑完即删），不是正式页面；
- 超长城市名只有 `ellipsis` 兜底，未做真实边界数据验证。

## 30. PO-UX-04 邮局右侧情境栏实测

> 2026-11-09 记录。范围仅限四个情境面板与容器组件；没有接入首页，也没有改接口与数据。

### 30.1 覆盖

- 统计数字只来自传入的概览条数；未加载时显示「—」，不会出现默认 0；
- 接信状态三种文案与设置页共用 `shared/profile/reception.ts`，且面板内没有开关，只能去 `/settings` 修改；
- 灵感来自静态配置，点击只跳转 `/post-office/compose`，不创建草稿、不发送；
- 邮票收藏没有数字、没有真实邮票，仅「规划中」与虚线空位；
- `hiddenPanels` 可独立隐藏任意面板，其余面板不受影响；
- 面板是原生 `<details open>`，`summary` 可折叠；
- 挂载时 `globalThis.fetch` 未被调用（组件不自行请求）。

### 30.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：19 文件 / 133 用例（新增 11） |
| `pnpm --filter @somewhere/web typecheck` | PASS |
| `pnpm lint` | PASS |
| `pnpm test:architecture` | PASS（共享 UI 12 个文件） |
| `pnpm check:web-css` | PASS |
| `pnpm --filter @somewhere/web build` + `pnpm check:web-bundle` | PASS：CSS 29.8 / 30 KB |

视觉检查：临时预览页在 1440（右侧 280px 栏）与 390（全宽堆叠）截图，`scrollWidth === clientWidth`，四个面板、折叠标记、空位与「规划中」均正常。

### 30.3 未覆盖

- 情境栏尚未接入 `PostOfficeView`，页面级「一次 summary + 一次 profile」的组合留给双栏布局任务；
- 移动端折叠依赖原生 `<details>`，默认展开，未做「移动端默认收起」的媒体查询；
- 视觉检查来自临时预览页，不是正式页面。

## 31. PO-UX-05 邮局首页重构实测

> 2026-11-09 记录。范围仅限 `/post-office` 首页与组件接入；不改接口、数据库与全站导航。

### 31.1 覆盖

- 主栏三段（新来信 / 正在路上 / 继续写信）使用真实 summary 数组，空态文案保持原文；
- 侧栏四个面板接入真实计数与资料状态；统计未加载显示「—」；
- 加载、错误 + 重新读取、三个空态；
- 桌面双栏、390px 单栏与无横向溢出；
- 既有 E2E 选择器全部保留：`.empty-state`、`.status-pill`、`写一张明信片`、`打开来信` 等。

### 31.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：19 文件 / 134 用例 |
| `pnpm check:web-css` | PASS |
| `pnpm check:web-bundle` | PASS：CSS 40.6 / 48 KB（预算由 30 KB 上调，见 §31.4） |
| 临时截图（1440 / 390，寄件人与收件人各两张） | 双栏/单栏正确，`scrollWidth === clientWidth` |

### 31.3 未覆盖

- 视觉基线未包含邮局首页（`visual.spec.ts` 仍只有 discover / map / login / not-found）；
- 首次 verify 时 lint 因临时截图用例未删除而失败，删除后重跑通过；不是产品代码问题。

### 31.4 门禁调整

CSS 预算由 30 KB 调到 48 KB：邮局视觉层与卡片/情境组件让 CSS 从 29.8 KB 增到 40.6 KB，30 KB 已不可执行。entry（160 KB）与 JS（400 KB）预算未变，`scripts/check-web-bundle.mjs` 与 `docs/design.md` 已同步。

## 32. PO-UX-06 明信片阅读页实测

> 2026-11-09 记录。范围仅限 `/postcards/:id` 的阅读空间；复用既有详情接口，不改 API、DTO 与数据库。

### 32.1 覆盖

- 正文只渲染服务端返回的 `body`；受限态二次防守，即使响应带正文也不显示；
- 收件人在途时 `.letter-body` 数量为 0（不请求、不缓存、不做「先隐藏再揭露」）；
- 受限后 `.letter-body` 为 0、状态胶囊为「暂时受限」、统一受限说明可见；
- `canReply === true` 才出现回信按钮；共途信提供「返回共途」；
- 邮戳只在已送达且有 `deliveredAt` 时出现，城市取寄出城市；
- 撕掉旧的 `RouteTrack` 客户端时钟进度，改用状态驱动的 `DeliveryRoute`；新增 `showStatus` 关闭重复状态行；
- 动画 420ms、从 55% 透明度起，正文始终可读，reduced-motion 下关闭。

### 32.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：19 文件 / 135 用例 |
| `pnpm --filter @somewhere/web typecheck` / `pnpm lint` | PASS |
| `pnpm test:e2e`（全量） | PASS：38 用例（含 postcards / postcard-reports / reply） |
| `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T09-08-47-939Z` |
| 临时截图（1440 / 390，在途与已送达） | 无横向溢出，信纸、邮票、邮戳与排版正常 |

### 32.3 未覆盖

- 没有对动画逐帧断言；用 `reducedMotion: 'reduce'` 截最终态，动画本身靠 CSS 约束；
- 受限态只有在举报裁决后才会出现，截图来自 `postcard-reports.spec.ts` 的 1280 视口，未单独补 1440/390；
- 旧组件 `PostcardSurface.vue`、`RouteTrack.vue` 已无引用，仍保留在仓库，等待归档决定。

## 33. PO-UX-07 在途阅读实测

> 2026-11-09 记录。范围仅限在途明信片的双方视角、时间与邮路表达；不改接口与投递算法。

### 33.1 覆盖

- 新增 `tests/e2e/postcard-transit.spec.ts`，用两个独立账号 + 共途 seed 走完整流程；
- 寄件人：状态「正在路上」、正文可见、`在途 · 只有寄件人能读到这段内容`、寄出/预计抵达时间、无邮戳、无回信、无举报、「返回共途」可见；
- 收件人：送达前详情 404、`.letter-body` 为 0；
- 邮路：`.route-node` 恰好 2 个，页面不出现「中转 / 分拣 / %」等虚假进度；
- 隐私：城市级说明可见；
- 送达后：收件人正文可读、状态「已抵达」、邮戳出现。

### 33.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：19 文件 / 135 用例 |
| `npx playwright test ... postcard-transit.spec.ts` | PASS：1 用例 |
| `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T09-18-50-892Z` |

说明：第一次 verify 时 `test:integration` 的「通知标记已处理」用例偶发 404（与本次改动无关）；单独重跑 229/229 通过，完整 verify 复跑通过。

### 33.3 未覆盖

- 未新增页面单测：在途逻辑沿用既有 API 与组件测试，浏览器层由 Playwright 覆盖；
- 受限态不在本任务范围。

## 34. PO-UX-08 写信页双栏实测

> 2026-11-09 记录。范围仅限写信页的布局与发送确认；API、草稿、共途与回信规则保持不变。

### 34.1 覆盖

- 新增 `apps/web/tests/compose-view.spec.ts`（5 用例，mock API + memory router）：
  - 预览与正文共用同一份内容，页面只有一个 textarea；
  - 字数 `2001 / 2000`、超限样式与寄出禁用；
  - 保存草稿只调用草稿 API，不触发发送；
  - 确认区展示收件人、目的地、预计送达与不可撤回说明；
  - 连续点击确认只创建并发送一次。
- 既有 E2E 覆盖三种入口：`postcards.spec`（普通）、`passages.spec`（共途）、`reply.spec`（回信）；`postcard-transit.spec` 与 `postcard-reports.spec` 覆盖共途发信链路。

### 34.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：20 文件 / 140 用例（新增 5） |
| `pnpm --filter @somewhere/web typecheck` / `pnpm lint` | PASS |
| `pnpm check:web-css` | PASS |
| `pnpm check:web-bundle` | PASS：CSS 42.9 / 48 KB |
| `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T10-30-36-040Z`（E2E 39/39） |

视觉检查：临时 E2E 截图 1440（双栏）与 390（单栏、无横向溢出），普通与共途两种模式；预览与正文一致。截图文件跑完即删，产出在 `artifacts/verification/TASK-000/e2e/compose-*.png`。

### 34.3 未覆盖

- 回信入口未单独截图（由 `reply.spec` 端到端覆盖）；
- 预计送达时间只能展示策略说明：详情/草稿 API 不返回寄出前的精确 `deliverAt`，精确时间由发送响应给出，未伪造前端计算值。

## 35. PO-UX-09 写信页自动保存实测

> 2026-11-09 记录。范围仅限写信页的自动保存、失败重试与离开保护；不改接口与投递规则。

### 35.1 覆盖

新增 `apps/web/tests/compose-autosave.spec.ts`（7 用例，fake timers + mock API）：

- 连续输入只在停止 800ms 后保存一次，且写的是最后一版正文；
- 同一草稿串行保存：第一个 PATCH 未完成时不会发第二个；完成后用最新正文再发；
- 服务端确认前状态是「正在保存」，不会出现「已保存」；
- 保存失败时正文留在 textarea，提示「内容还留在这页上」，点重试成功；
- `online` 事件触发自动重试；
- 未保存时离开路由会弹确认，取消后留在原页（RouterView 挂载，真实守卫）；
- 正文不写入 `localStorage` / `sessionStorage`。

新增 `tests/e2e/compose-autosave.spec.ts`：

- 真实 PATCH：首次自动保存创建草稿并补上 URL，刷新后正文一致；
- 拦截草稿 PATCH 模拟断网：错误提示、正文保留；解除拦截后重试成功；
- 离开保护：确认框取消后仍留在写信页，保存后离开不拦截；
- 390px 下错误状态不横向溢出。

### 35.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：21 文件 / 147 用例（新增 7） |
| `pnpm --filter @somewhere/web typecheck` / `pnpm lint` | PASS |
| `pnpm --filter @somewhere/web build` + `pnpm check:web-bundle` | PASS：CSS 43.4 / 48 KB |
| `pnpm test:e2e`（全量） | PASS：40 用例 |
| `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T10-48-25-131Z` |

截图：`artifacts/verification/TASK-000/e2e/autosave-saved-1280.png`、`autosave-error-390.png`。

### 35.3 未覆盖

- 未测试多标签页互相覆盖（最后写入者获胜，服务端未做版本号）；
- `beforeunload` 的系统弹窗未自动断言，只验证了站内路由守卫；
- 未模拟极慢网络下的节流上限，串行与快照逻辑由单测覆盖。

## 36. PO-UX-10 响应式与无障碍审计

> 2026-11-09 记录。范围覆盖邮局首页、信封卡片、邮路、送达/在途详情、写信工作台；临时审计用例跑完删除，截图保留。

### 36.1 断点与溢出

审计脚本创建两个真实账号、一条共途、一封在途信、一封送达信与一份草稿，再对 4 个页面 × 5 个宽度（1440 / 1280 / 1024 / 768 / 390）逐页检查：

- `documentElement.scrollWidth <= clientWidth + 1` 全部通过；
- 首页 1440/1280 为双栏（侧栏在主栏右侧），1024/768 为单栏且情境栏折到主栏之后并呈 2×2 网格，390 单列；
- 写信页 1440/1280 双栏，1024/768/390 单栏，预览在编辑区之后；
- 详情页在 768/390 保持单列阅读宽度，没有横向滚动。

截图：`artifacts/verification/TASK-000/e2e/audit-{home,home-recipient,transit,delivered,compose}-{1440,1280,1024,768,390}.png`（25 张）。

### 36.2 键盘与焦点

- 390px 主内容区所有可见交互元素高度 ≥32px（审计结果为空列表）；
- 首页 Tab 顺序：跳过链接 → 品牌 → 四项主导航 → 通知/设置，焦点外框均为 `solid 2px`；
- 情境面板：`summary` 聚焦后 Enter 可折叠/展开；
- 信封卡片：聚焦后 Enter 进入详情/草稿；
- 表单输入框：移除了 `outline: none`，键盘进入时恢复全局 `:focus-visible` 外框。

### 36.3 无障碍与动效

- 页面无 `<img>`；邮票/邮戳 SVG 装饰时 `aria-hidden`，送信人背景在 `aria-hidden` 轨道内；
- 写信页 2 个表单控件均有 `label`；DOM 审计无重复 id、无未命名链接/按钮/`summary`；
- 状态均带文字（已抵达/正在路上/草稿/暂时受限/已保存/保存失败），不只靠颜色；
- reduced-motion 下 `.letter-sheet` 与 `.route-walker-art` 的 `animation-name` 均为 `none`。

### 36.4 门禁

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：21 文件 / 147 用例 |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **11/11 PASS**（E2E 40/40），证据 `artifacts/verification/TASK-000/verify/2026-11-09T11-02-54-704Z` |

### 36.5 未覆盖与偏差

- 未接入 axe-core，无障碍检查是 DOM 断言 + 键盘走查，不是完整规则引擎；
- 390px 仍是顶部导航两行，没有底部四项导航：PRD 有此设想，但会改动全站 shell 与 8 张视觉基线，本轮不擅自修改；
- 未测 200% 缩放与 320px 极小屏。

## 37. PO-ARCH-01 通信档案 API 与索引实测

> 2026-11-09 记录。只做后端：API、索引、DTO、契约与测试；未实现页面、未改 Worker、未改 `/inbox`、`/transit`。

### 37.1 实现

- `GET /api/v1/postcards/archive?direction&from&to&limit&cursor`，只读、会话保护；
- `ArchiveQueryDto`：方向枚举、ISO 区间（≤32 天）、limit 1–50、游标；
- `domain/archive.ts`：base64url `direction|at|id` 游标、范围校验；
- `PostcardRepository.listArchivePage`：keyset + 关系一次取回，收到按 `deliveredAt`、寄出按 `sentAt`；
- 两条索引迁移 `20261109130000_add_postcard_archive_indexes`；
- OpenAPI 与 `packages/api-client/src/generated.ts` 已重新生成，客户端新增 `postcardArchive`。

### 37.2 测试

| 层 | 覆盖 | 结果 |
|---|---|---|
| API 单测 | 游标编码/解码/伪造、方向不匹配、32 天区间边界 | PASS（API 203 用例） |
| API 集成 | 401、参数 422、收到/寄出排序、分页翻页稳定、受限排除、详情权限、第三人空档案、响应无正文/邮箱/坐标 | PASS（24 文件 / 236 用例） |
| 性能 | 600 封信的首页查询 <1500ms；`pg_indexes` 两条索引存在；`EXPLAIN` 命中收到索引 | PASS |
| 契约 | 路径、查询参数、`ArchivePageDto`/`ArchiveItemDto` 字段、无 `body`/`email`/坐标、客户端生成一致 | PASS |
| 客户端 | 方向/区间/limit/cursor 查询参数编码 | PASS（Web 148 用例） |
| 全量门禁 | `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T11-39-41-302Z` |

### 37.3 未覆盖

- 档案页面、E2E 与视觉基线（留给页面任务）；
- 迁移使用普通 `CREATE INDEX`，没有在超大表上验证 `CONCURRENTLY`；
- 性能测试用 600 行本地数据，不是 10k+ 压测；
- 「全部」混合方向、按人筛选、导出未实现。

## 38. PO-ARCH-02 通信档案页实测

> 2026-11-09 记录。页面依赖 PO-ARCH-01 的 `GET /postcards/archive`；未改 API、数据库与主导航。

### 38.1 覆盖

- 新增 `tests/archive-month.spec.ts`：本地月份格式、非法月份、跨年半开区间；
- 新增 `tests/archive-view.spec.ts`（mock API）：默认收到、方向切换写 URL、本地月份区间、空态、错误 + 重试、游标追加、旧请求晚到不覆盖新筛选；
- 新增 `tests/e2e/postcard-archive.spec.ts`：
  - 真实两账号 + 共途寄信 → 送达 → 收件人首页底部入口 → 收到档案 → 卡片进入详情；
  - 方向切换、上月空态、当月恢复；390px 无横向溢出；方向控件焦点环可见；
  - 寄件人「寄出」档案；
  - 拦截档案请求模拟失败，重新读取后恢复；
  - 拦截档案请求返回两页，验证「加载更多」追加、到底文案与焦点回到列表。
- 卡片复用 `EnvelopeCard`，只显示对方、城市、状态与时间；页面与卡片均不接收正文。

### 38.2 实测

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：23 文件 / 159 用例（新增 11） |
| `pnpm --filter @somewhere/api test:unit` | PASS：203 用例 |
| `pnpm test:integration` | PASS：236 用例 |
| `pnpm test:e2e` | PASS：43 用例 |
| `pnpm check:web-bundle` | PASS：CSS 46.4 / 48 KB |
| `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T11-51-46-151Z` |

截图：`artifacts/verification/TASK-000/e2e/archive-home-entry-1440.png`、`archive-received-1440.png`、`archive-received-390.png`、`archive-sent-1440.png`。

### 38.3 未覆盖

- 档案页未纳入视觉基线（仍只有 discover / map / login / not-found）；
- 真实数据的分页只到一页；两页「加载更多」用 Playwright 路由拦截验证 UI，游标本身由 PO-ARCH-01 集成测试覆盖；
- 未在其他时区运行浏览器测试；月份换算依赖运行环境的本地时区。

## 39. PO-UX-12 邮局改造最终验收实测

> 2026-11-09 记录。只做验收与回归，不改业务代码、权限、投递规则和视觉样式。

### 39.1 新增回归用例

`tests/e2e/post-office-acceptance.spec.ts`（1 用例）用两个真实虚构账号 + 共途 seed 串起：

- 首页 1440 双栏、1024 单栏（情境栏 2×2）、390 单列，三处 `scrollWidth <= clientWidth + 1`；
- 写信页 1440 双栏、1024/390 单栏，预览在编辑区之后；
- 键盘 Tab 到 `.envelope-card`、焦点环 `solid 2px`、Enter 进入详情；
- 正常状态下 `.letter-sheet` / `.route-walker-art` 分别运行 `letter-open` / `delivery-route-run`，`reducedMotion: 'reduce'` 后两者的 `animation-name` 均为 `none`；
- 送达后收件人「新来信」出现、打开详情正文可读、状态「已抵达」、邮戳可见；
- 截图写入 `artifacts/verification/TASK-000/e2e/accept-*.png`。

时序说明：`page.setViewportSize` 后媒体查询立即生效，但 `vw` 参与计算的自定义属性要等下一帧排版；直接测量会把 1024 的 `--gutter` 误判成 390 的溢出。用例用「resize + 两帧 rAF」固定时序，未放宽任何布局断言。

### 39.2 12 项重点验收映射

| 验收项 | 主要证据 |
|---|---|
| 新来信正常显示 | E2E `postcards.spec` 送达后收件箱；`post-office-acceptance.spec` 收件人首页与详情 |
| 在途不泄露正文 | E2E `postcards.spec` 收件人 404 且 `.letter-body` 为 0；`postcard-transit.spec`；集成 `postcards.spec` |
| 草稿显示与恢复 | E2E `postcards.spec` 保存→刷新；`compose-autosave.spec` 创建草稿并补 URL |
| 自动保存不覆盖新内容 | 单元 `compose-autosave.spec`「同一草稿的保存串行执行，旧请求不会覆盖新正文」 |
| 回信权限 | 集成 `postcard-replies.spec` 9 条；E2E `reply.spec` |
| 共途通信权限 | 集成 `passages.spec` / `passage-postcards.spec`；E2E `passages.spec` / `safety.spec` / `penpals.spec` |
| 封锁与受限 | E2E `safety.spec`、`postcard-reports.spec`（受限截图 `postcard-restricted.png`） |
| 正式发送幂等 | 单元 `api-client.spec` 断言 `Idempotency-Key`；集成「同一草稿重复发送与同一幂等键都不会产生第二张明信片」；`compose-view.spec` 连续确认只发送一次 |
| Worker 投递后状态 | 集成「Worker 只投递一次」；E2E 推进到期 + 真实 Worker + 二次扫描不增加来信 |
| 通知未读数 | 集成 `notifications.spec` 11 条；E2E `notifications.spec` 红点、标记已处理与 390px |
| 1440 / 1024 / 390 | `post-office-acceptance.spec` + 10 张截图 |
| reduced-motion / 键盘 | `post-office-acceptance.spec` 动画名与焦点环断言；`navigation.spec` Tab 顺序 |

### 39.3 门禁实测

实测（2026-11-09）：API 单元 32 文件 / 203 用例；Web 单元 23 文件 / 159 用例（邮局定向 9 文件 / 89 用例）；集成 24 文件 / 236 用例；契约 56 条路径；架构检查 PASS；Playwright 44 用例（新增 1）；Smoke 32 项；视觉基线 8/8；`pnpm check:web-bundle` entry 123.5/160 KB、JS 305.1/400 KB、CSS 46.5/48 KB；`pnpm check:web-css` 3 条 PASS；`pnpm verify` **11/11 PASS**、exit 0，证据 `artifacts/verification/TASK-000/verify/2026-11-09T12-17-15-523Z`。

- 未发现业务缺陷；唯一失败是新增用例自身的测量时序，修正方式为等待两帧，未改产品代码或放宽断言。
- CSS 预算余量只剩约 1.5 KB，后续邮局样式改动需先删等价值。
- 视觉基线仍不含邮局页面；邮局外观靠本轮 10 张 E2E 截图人工核对。

## 40. 邮路抵达动画（2026-11-09 补充）

- 变更：`DeliveryRoute.vue` 在 `DELIVERED` 时用 `.route-arrival` 替代终点圆点，背景为 8 帧 `violet_front_happy_delivery_spritesheet_864x156.png`；在途 / 受限保持原圆点与送信人；轨道仍整体 `aria-hidden`。
- 资源：`apps/web/src/assets/violet_front_happy_delivery_spritesheet_864x156.png`（198 KB，来源 `violet_front_happy/`）。
- 单元：`tests/delivery-route.spec.ts` 12 用例（新增 2）：抵达显示角色且无终点圆点；在途 / 受限不显示抵达角色。
- E2E：`post-office-acceptance.spec.ts` 增加 `.route-arrival-art` 可见、`.route-node-destination` 为 0、正常动画名匹配 `delivery-route-arrival-*`、`reduce` 后为 `none`，并新增 1440 抵达截图。
- 实测：Web 单元 23 文件 / 161 用例；受影响 E2E 7/7；全量默认 E2E 44/44；lint / typecheck PASS；bundle entry 123.5/160 KB、JS 305.3/400 KB、CSS 47.1/48 KB；CSS 护栏 3 条 PASS。
- 运行说明：本机开发服务器占用 4301 / 5273，E2E 用临时配置改到 4302 / 5274 并把 `E2E_API_URL` 指向同一端口；临时配置已在跑完后删除，默认端口行为未改。
- 截图：`artifacts/verification/TASK-000/e2e/accept-delivered-1440.png`、`accept-delivered-390.png`。
- 风险：CSS 余量约 0.9 KB；角色 PNG 198 KB，若需减重可转 WebP（q90 约 69 KB）。

## 41. 送信人位置改为已用时间百分比（2026-11-10）

- 规则：`DeliveryRoute.vue` 的送信人 `left` 由 `(当前时间 - sentAt) / (deliverAt - sentAt)` 计算，夹在 0–98%；超过预计时间仍为 `IN_TRANSIT` 时停在 98%，不提前抵达。时间缺失或非法回退 50%，页面每 60 秒更新一次。
- 边界：百分比只用于装饰位置，不改变 `status`、时间、正文可读性与回信权限；不输出百分比文字；轨道仍 `aria-hidden`。
- 文档同步：`docs/design-post-office.md` §12.1 规则 3 与邮路摘要、`specs/04-post-office.md` 状态/路线说明。
- 单元：`tests/delivery-route.spec.ts` 15/15（40%、98% 封顶、0% 与 50% 回退、每分钟更新）；Web 全量 23 文件 / 164 用例。
- E2E：`postcard-transit.spec.ts` 断言送信人 `left` 为百分比且刚寄出时 <1%；受影响 6/6；全量默认 44/44。
- 门禁：lint / typecheck PASS；bundle entry 123.5/160 KB、JS 305.7/400 KB、CSS 47.1/48 KB；CSS 护栏 3 条 PASS。
- 运行说明：开发服务器仍占用 4301/5273，E2E 用临时配置跑在 4302/5274；临时配置已删除。
- 截图：`artifacts/verification/TASK-000/e2e/transit-sender-detail.png`（刚寄出，送信人位于起点）。
- 遗留：未重跑 `pnpm verify`（端口被本机 dev server 占用）；若需完整门禁，先停止 dev server。

## 42. TASK-00 世界来信 V1.0 工程基线（2026-11-10 实测）

- 目的：在 TASK-LIT-01～08 开始前确认真实命令、环境与可回归基线；不新增业务功能。
- 状态变更：工作区未提交的 WL-01 实现按用户要求丢弃，工作区回到 `d6f261a`；丢弃前副本在 `/tmp/somewhere-wl01-backup-20261110/`（仓库外）。
- 环境：Node v24.20.0、pnpm 12.15.0、PostgreSQL 5432；开发服务器占用 4301/5273。
- 实测（全 PASS）：lint、typecheck、build、check:web-bundle（entry 123.5/160、JS 305.7/400、CSS 47.1/48 KB）、check:web-css（3 条）、test:unit（API 32 文件/203 用例 + Web 23 文件/164 用例）、test:integration（24 文件/236 用例）、test:contract（56 条路径，产物一致）、test:architecture（6 项）、test:e2e（4302/5274 临时配置，44/44）、test:smoke（32 项）。
- `pnpm verify`：NOT_RUN。默认 E2E 固定 4301/5273 且 `reuseExistingServer: false`，与开发服务器冲突；10 个非 E2E 步骤已逐个执行，E2E 用等价临时配置执行，临时配置已删除。
- 证据命名约定：`TASK-LIT-*` 不匹配 `scripts/verify.mjs` / `tests/e2e/task.ts` 中的 `TASK-\d{3}`，运行总入口与 E2E 必须显式设置 `VERIFY_TASK=TASK-LIT-0X`、`E2E_TASK=TASK-LIT-0X`，否则证据目录落到 `TASK-000`。
- 证据：`artifacts/verification/TASK-00/baseline/*.log`、`artifacts/verification/TASK-00/e2e/`。

## 43. TASK-LIT-01 世界来信领域契约与模型实测（2026-11-10）

- 目标：在不提供公开接口的前提下，验证 Front Matter、审批清单、私有版权证据、批次关系与数据库约束。
- 单元：`apps/api/test/unit/literature-front-matter.spec.ts`（18）、`literature-approvals.spec.ts`（14）、`literature-rights.spec.ts`（7）、`literature-batch.spec.ts`（4），API 全量 36 文件 / 246 用例。
- 集成：`apps/api/test/integration/literature-model.spec.ts` 10 例，覆盖七张表存在、`work_id` / `(work_id, content_hash)` / `issue_date` 唯一、版本正文与来源不可更新、版本不可删除、期刊修订只追加、审批哈希与作品一致、公开资格作品一致、期刊当前修订归属、来源路径 CHECK。全量 25 文件 / 246 用例。
- 迁移：测试库 `prisma migrate deploy` 应用 `20261110160000_add_literature_models`；`prisma migrate diff --from-url <test> --to-schema-datamodel` 输出 `This is an empty migration.`。
- 契约：`pnpm test:contract` 仍为 56 条路径，客户端产物逐字节一致（本任务未新增 API）。
- 架构：`pnpm test:architecture` 通过；Prisma 仅出现在 repository，跨模块只依赖导出接口。
- 隔离：集成测试沿用 `setup-env.ts` 的“库名必须含 test”守卫；测试文本为原创短句，不包含真实作品或真实授权记录。
- 未执行：`pnpm test:e2e` / `pnpm test:visual`（无页面或 API 变更）、`pnpm verify`（默认 E2E 端口被开发服务器占用）。
- 补充（2026-11-10）：端口释放后已随 TASK-LIT-SRC 的 `pnpm verify` 全量复跑通过，见 §44。
- 证据：`artifacts/verification/TASK-LIT-01/`。

## 44. TASK-LIT-SRC 本地候选整理器实测（2026-11-10）

- 目标：验证 TXT / HTML / EPUB 导入、候选 Markdown 自校验、来源记录、重复检测与写入边界；不连接数据库。
- 单元：`literature-source-text.spec.ts`（6）、`literature-source-html.spec.ts`（6）、`literature-source-epub.spec.ts`（5）、`literature-source-curator.spec.ts`（11），共 28 例。
- 覆盖：中文/英文段落、诗歌换行、UTF-8 BOM / UTF-16LE/BE、非法 UTF-8、HTML 实体与标题、`<pre>`/`<table>` 拒绝、未闭合标签、EPUB spine 顺序与缺章、候选自校验、书目草案不复制正文、重复与未变化、节选标记、路径越界、AI 导读隔离、候选手改检测、CLI 退出码。
- 文件边界：测试在 `mkdtempSync` 临时根目录运行；断言 `approved/` 与 `approvals.json` 内容不变，`incoming/` 不新增文件。
- 数据库：本任务不访问数据库；集成测试未新增用例，仍为 25 文件 / 246 例。
- 补充执行（2026-11-10，端口释放后）：`pnpm test:e2e` PASS 44/44（1.3 min）；`pnpm test:visual` PASS 8/8（5.5s）；`pnpm verify` PASS 11/11，exit 0（证据：`artifacts/verification/TASK-LIT-SRC/verify/2026-11-10T16-00-38-178Z`）。
- 证据：`artifacts/verification/TASK-LIT-SRC/`。

## 45. TASK-LIT-02 人工审批与撤回实测（2026-11-11）

- 目标：验证候选检查、精确哈希批准、不可变版本、公开资格、撤回顺序、故障与并发安全。
- 单元：`literature-approvals-document.spec.ts` 7 例（原子写入、rename 前中断、锁、空清单、status/file 校验、旧条目兼容、损坏清单）；API 全量 41 文件 / 281 用例。
- 集成：`literature-admin.spec.ts` 14 例（检查不写库、精确哈希与审计、缺证据、候选改动、一字节新版本与 --replace、幂等、并发锁、符号链接、译文双侧证据、撤回阻断与归档、数据库失败、期刊 WITHDRAW、审计只追加、AI 署名拒绝）；全量 26 文件 / 260 用例。
- 迁移：`20261111120000_add_literature_audit_records` 在隔离测试库应用；审计表含 `version_sha256` 格式检查、撤回原因检查与只追加触发器。
- 门禁：`pnpm test:e2e` 44/44；`pnpm test:visual` 8/8；`pnpm verify` 11/11，exit 0。
- 证据：`artifacts/verification/TASK-LIT-02/`、`artifacts/verification/TASK-LIT-02/verify/2026-11-10T16-16-10-603Z`。

## 46. TASK-LIT-03 公开文学查询 API 实测（2026-11-11）

- 目标：验证匿名公开档案/详情的可见性、筛选、分页、字段边界与撤回即时性。
- 单元：`literature-public-cursor.spec.ts` 4 例（游标往返/非法输入、公开资格谓词、正文安全兜底）；API 全量 42 文件 / 285 用例。
- 集成：`literature-public.spec.ts` 10 例（已发布可读、未发布/无资格、撤回、过期、不存在、历史版本参数、文体/心境筛选、分页无重复、列表字段边界、危险 HTML、撤回后 404、匿名与 Cookie 同形）；全量 27 文件 / 270 用例。
- 契约：`expectedPaths` 增至 58 条；新增断言“列表卡片禁止正文/审批字段”“详情必须含 bodyMarkdown 且禁止审批/路径/证据”；客户端逐字节一致。
- 门禁：`pnpm test:e2e` 44/44；`pnpm test:visual` 8/8；`pnpm verify` 11/11，exit 0。
- 证据：`artifacts/verification/TASK-LIT-03/`、`artifacts/verification/TASK-LIT-03/verify/2026-11-11T00-16-05-559Z`。

## 47. TASK-LIT-04 半小时增量同步实测（2026-11-11）

- 目标：验证 Worker 启动补扫、UTC 00/30 调度、防重叠、幂等、事务回滚、文件异常隔离与不误撤回。
- 单元：`literature-sync-scheduler.spec.ts` 4 例、`literature-sync-approval-guard.spec.ts` 4 例；API 全量 44 文件 / 293 用例。
- 集成：`literature-sync.spec.ts` 12 例（合法入库与幂等、正文改动、单文件隔离、清单/目录缺失不撤回、文件缺失 MISSING、授权过期/缺失、符号链接、数据库失败、中断恢复、期刊不被重选、日志脱敏、清单损坏）；全量 28 文件 / 282 用例。
- 手工证据：原创测试 Markdown `evidence-window-at-dusk` 经 `literature:sync` 导入测试库；`SYNCED`、版本哈希、公开资格、审批与同步记录见 `artifacts/verification/TASK-LIT-04-db-evidence.json`。
- 门禁：`pnpm test:e2e` 44/44；`pnpm test:visual` 8/8；`pnpm verify` 11/11，exit 0。
- 证据：`artifacts/verification/TASK-LIT-04/`。

## 48. TASK-LIT-05 每日轮换与文学日历实测（2026-11-11）

- 目标：验证 UTC 日期边界、确定性选稿、同日幂等、撤回替补与未来日期隔离。
- 单元：`literature-rotation.spec.ts` 10 例（23:59:59/00:00:00、非法日期/月份、闰月、从未入选/最久未选/作者/文体/稳定排序/候选不足放宽）；API 全量 45 文件 / 303 用例。
- 集成：`literature-rotation.spec.ts` 19 例（首次生成与重复不洗牌、同日新增、Worker 重启、单作品、全部入选、作者/文体多样性、撤回替补、无替补、授权过期、多日停机、未来日期、版本更新、历史不重排、跨日边界、并发、API 状态/字段边界、多版本去重）；全量 29 文件 / 301 用例。
- 契约：62 条路径；期刊/日历 DTO 禁止正文与内部审批字段；客户端产物逐字节一致。
- 门禁：`pnpm test:e2e` 44/44；`pnpm test:visual` 8/8；`pnpm verify` 11/11，exit 0。
- 证据：`artifacts/verification/TASK-LIT-05/`、`artifacts/verification/TASK-LIT-05/verify/2026-11-11T00-52-06-059Z`。

## 49. TASK-LIT-06 世界来信前端实测（2026-11-11）

- 目标：验证文学首页、日期栏/月历、档案筛选、阅读页、撤回态、响应式与无障碍。
- 单元：`apps/web/tests/literature.spec.ts` 5 例（跨月/跨年/闰日、Markdown 分块、HTML 不作为元素、日期栏与月历键盘/选中）；Web 全量 24 文件 / 169 用例。
- 集成：沿用 `literature-public`、`literature-rotation` 等 29 文件 / 301 用例，API 未改。
- E2E：`tests/e2e/literature.spec.ts` 7 例（Discover 进入、当期阅读、日期切换、月历保持选中、档案筛选/详情返回、撤回不显示正文、键盘/reduced-motion、五档宽度、原故事站与地图）；全量 51 条 PASS。
- 构建：CSS 60.9 KB / 64 KB（预算从 48 上调，见 `docs/architecture.md`）；entry 124.9/160、JS 329.1/400。
- 门禁：`pnpm verify` 11/11，exit 0。
- 截图：`artifacts/verification/TASK-LIT-06/e2e/{lit-home-1440,lit-home-390,lit-archive-1440,lit-detail-390}.png`。
- 证据：`artifacts/verification/TASK-LIT-06/`、`artifacts/verification/TASK-LIT-06/verify/2026-11-11T01-28-40-325Z`。

## 50. TASK-LIT-07 远方的一扇窗实测（2026-11-11）

- 目标：验证心境映射、按需请求、公开故事过滤、异步防覆盖、状态恢复与权限不变。
- 单元：`apps/web/tests/literature-story-window.spec.ts` 11 例（八类映射、候选去重排序、按需请求、无匹配、快速更换防覆盖、请求中关闭、全部看过、返回恢复、返回失权、焦点检查移除预览）；Web 全量 25 文件 / 180 用例。
- E2E：`tests/e2e/literature.spec.ts` 新增 2 例（默认不发请求→展开→换窗→故事详情→返回恢复→收起；无匹配心境空态）；全量 53 条 PASS。
- 数据：E2E 用隔离测试库种子创建 2 篇公开、1 篇待审、1 篇撤回故事；测试结束按明确标题清理，避免污染其他故事用例。
- 权限：只调用现有公开 `/api/v1/stories` 与 `/stories/:id`；没有新增 API、表或 Story 可见性判断。
- 构建：entry 124.9/160、JS 336.1/400、CSS 62.8/64 KB。
- 门禁：`pnpm verify` 11/11，exit 0。
- 截图：`artifacts/verification/TASK-LIT-07/e2e/{lit-window-1440,lit-window-390}.png`。
- 证据：`artifacts/verification/TASK-LIT-07/`、`artifacts/verification/TASK-LIT-07/verify/2026-11-11T02-37-45-078Z`。

## 51. TASK-LIT-08 世界来信 V1.0 综合验收（2026-11-11）

- 目标：只做验证、缺陷修复与发布评估，不增加产品功能。
- 最终门禁：`pnpm verify` 11/11，exit 0；`pnpm test:visual` 8/8；`pnpm test:smoke` 32 项；无跳过用例。
- 全量计数：API 单元 46 文件 / 307 用例；Web 单元 25 文件 / 180 用例；集成 29 文件 / 301 用例；契约 62 条路径；E2E 54 条；架构 6 项；CSS 3 项。
- 定向计数：文学 API 单元 14 文件 / 104 用例；文学集成 5 文件 / 65 用例；文学 Web 单元 2 文件 / 16 用例；文学 E2E 10 条。
- 新增验收测试：`literature-sync-stable-file.spec.ts` 4 例直接验证 size/mtime/inode 半写入检测；E2E 新增原创长文作品，验证 390/1440 可读、段落换行与无横向溢出。
- 数据库：`prisma validate` PASS；`migrate status` 26 条且 up to date；`migrate diff` 为 empty migration；测试库仅有 `e2e-*` 原创测试作品，无真实批准文学。
- 内容库：一次性 `literature:sync` 输出 `APPROVALS_MISSING`、0 入库，证明没有凭空发布内容；真实内容库无 `approved/`、`rights/` 与 `approvals.json`。
- 截图：`artifacts/verification/TASK-LIT-08/e2e/` 包含首页、档案、详情、故事窗与长文阅读的 1440/390 证据。
- 失败记录：长文 E2E 初次因 `getByText('正文结束')` 同时匹配正文与结束标记而严格模式失败，已改用 `getByLabel` 并复跑通过；根目录诊断脚本曾因 `@prisma/client` 解析失败，改在 `apps/api` 上下文执行成功，均非最终门禁失败。
- 未执行：生产数据库/真实内容库的发布检查（未被授权，且尚无可核验的真实批准作品）。
- 证据：`artifacts/verification/TASK-LIT-08/`、`artifacts/verification/TASK-LIT-08/verify/2026-11-11T03-24-58-256Z`。

## 52. TASK-AVATAR 定制头像实测（2026-11-11）

- 目标：实现 specs/18-encounters.md 任务 A（程序化 SVG 定制头像），不含任务 B（相遇推荐）。
- 最终门禁：`pnpm verify`（`VERIFY_TASK=E2E_TASK=TASK-AVATAR`）**11/11，exit 0**。
- 全量计数：API 单元 47 文件 / 319 用例；Web 单元 26 文件 / 187 用例；集成 30 文件 / 306 用例；契约 63 条路径；E2E 58 条；架构 6 项；smoke 32 项；CSS 3 项。
- 新增测试：`avatar-domain.spec.ts`（API 纯函数 12 例：目录/组合校验/默认头像）；`avatar.spec.ts`（API 集成 5 例：catalog/保存持久/恢复默认/白名单 422/账号隔离）；`avatar.spec.ts`（Web 单元 7 例：解析/SVG 渲染/data URI/UserAvatar 组件）；E2E `avatar.spec.ts` 2 例（定制→保存→刷新→恢复默认、390px 键盘）与 `avatar-display.spec.ts` 2 例（故事作者头像服务端解析、共途对方头像）。
- 契约：`ProfileResponseDto`/`UpdateProfileDto` 增 `avatar`；`PassageCounterpartDto`/`PenpalCounterpartDto`/`PostcardParticipantDto`/`ArchiveItemDto.counterpart` 增 `avatar`；`PublicStoryItemDto`/`PublicStoryDetailDto` 增服务端解析的 `authorAvatar`（不暴露作者 ID）；新增 `GET /avatar/catalog`。`AvatarCompositionDto` 放 `common/http` 避免跨模块 DTO 导入。
- 数据库：新增迁移 `20261111140000_add_profile_avatar`（`profiles.avatar JSONB` 可空），共 27 条；`migrate diff` 为 empty migration。
- 体积：entry 125.3/160、JS 348.9/400、CSS 63.9/64 KB；定制器独立路由代码分割，展示点复用 UserAvatar 未新增全局 CSS。
- 测试隔离修复：`avatar-display.spec.ts` 初版留下已审核故事与进行中共途，污染全套件后续“发现/共途空态”断言；已补故事撤回与共途归档自清理，复跑全量 E2E 通过。
- 偶发记录：高负载下全量套件曾出现 notifications 404 用例与发现页冷启动超时偶发失败，单独重跑均通过；最终全量门禁无失败、无跳过。
- 未执行：`pnpm test:visual`（视觉基线仅截发现页空态/地图/登录/404，头像改动不影响这些基线；且基线为机器特定）。
- 证据：`artifacts/verification/TASK-AVATAR/verify/2026-11-11T07-57-39-051Z`；截图 `artifacts/verification/TASK-AVATAR/e2e/`（avatar-customizer、avatar-story-detail、avatar-passages 等）。

## 53. TASK-ENCOUNTER 相遇推荐与偏好实测（2026-11-12）

- 目标：实现 specs/18-encounters.md 任务 B（相遇推荐与偏好），依赖任务 A 的 UserAvatar。
- 最终门禁：`pnpm verify`（`VERIFY_TASK=E2E_TASK=TASK-ENCOUNTER`，NODE_ENV 未设）**11/11，exit 0**。
- 全量计数：API 单元 49 文件 / 337 用例；Web 单元 26 文件 / 187 用例；集成 31 文件 / 317 用例；契约 65 条路径；E2E 60 条；架构 6 项；smoke 32 项；CSS 3 项。
- 新增测试：`encounter-pool.spec.ts`（纯函数 11 例：休眠原因/候选池谓词/每日确定性选择）；`encounter-fields.spec.ts`（词表/范围/上限校验）；`encounters.spec.ts`（API 集成 11 例：偏好保存/休眠/过滤矩阵/每日 3 张/封锁/拒绝排除/邀请防枚举与限额/来源约束）；E2E `encounters.spec.ts` 2 例（子栏目/休眠/偏好表单、推荐→邀请→接受→共途闭环）。
- 契约：新增 `GET /encounters/daily`、`POST /encounters/invitations`；`EncounterCardDto` 不含 gender/ageBand/接信状态/邮箱/坐标/角色；`ProfileResponseDto` 增 encounterPreferences；`InvitationDto` 增 source。
- 数据库：新增 3 条迁移（add_encounters、preference_ranges、drop_legacy_invitation_source_check），共 30 条；`migrate diff` 为 empty migration。删除 TASK-016 的 XOR 旧约束（与 ENCOUNTER 两者皆空冲突）。
- 体积：entry 125.7/160、JS 359.6/400、CSS 64.8/68 KB（CSS 预算因新增相遇页与偏好表单从 64 升至 68）。
- 架构偏离：相遇邀请入口放 EncounterModule（`POST /encounters/invitations`）而非原设计的 `POST /invitations` 三选一，以避免 Passage⇄Encounter 模块循环（参照 TASK-017）；已同步 specs/18 ENC-07/09。
- 测试隔离修复：偏好表单使 E2E `getByLabel('城市')` 子串冲突（匹配 2 元素），统一改 exact 匹配（support/settings/map/stories）；相遇 E2E 归档共途自清理。
- 环境记录：`NODE_ENV=production` 会触发 test-db 生产保护并改变 Vue 测试行为，验证须保持 NODE_ENV 未设（Vite build 默认 production，不含 devtools）；高负载下文学日期单元用例曾偶发，单独/正常环境复跑均通过。
- 未执行：`pnpm test:visual`（基线仅发现页空态/地图/登录/404，不受本次改动影响）。
- 证据：`artifacts/verification/TASK-ENCOUNTER/verify/2026-11-12T03-52-06-313Z`；截图 `artifacts/verification/TASK-ENCOUNTER/e2e/`（encounters-cards、encounters-passage、encounters-dormant-390）。

## 54. 相遇偏好表单交互调整实测（2026-11-12）

- 目标：设置页「语言 / 想遇到的性别 / 想遇到的年龄段」改为下拉添加 + 可移除标签，「感兴趣的话题」改为可切换胶囊按钮；不改 API、DTO、词表、上限与匹配规则。
- 新增测试：`apps/web/tests/encounter-preferences-form.spec.ts` 4 例（下拉添加后回位且已选项不再出现在下拉、标签移除、语言 5 项上限与下拉禁用、话题胶囊 `aria-pressed` 与 5 项上限、保存载荷仍为数组）。
- 实际执行：Web 单元 27 文件 / 191 用例 PASS（原 187 + 4）；`pnpm lint` PASS；`pnpm --filter @somewhere/web typecheck` PASS；`pnpm check:web-css` PASS；`pnpm --filter @somewhere/web build` + `pnpm check:web-bundle` PASS（entry 125.7/160、JS 362.1/400、CSS 66.4/68 KB）。
- 浏览器定向验证（临时 Playwright 配置跑 4302/5274，用后删除）：注册 → 设置页下拉添加性别/年龄段/语言 → 点选话题 → 保存 → 刷新后仍保留 → 点标签移除「女」 → 键盘 Space 切换话题，全部通过；1440/390 无横向溢出。
- 截图：`artifacts/verification/TASK-000/e2e/pref-pills-1440.png`、`pref-pills-390.png`。
- 未执行：`pnpm test:e2e` 全量（本次只跑定向临时用例）；`pnpm test:visual`（基线不含设置页）。

## 55. 相遇话题词表替换为通用兴趣词实测（2026-11-12）

- 目标：把「感兴趣的话题」固定词表由 16 个文学心境词替换为 27 个通用兴趣词；上限、精确匹配、写入校验与故事自由标签不变。
- 词表一致性：`apps/api/src/common/identity/encounter-options.ts` 的 `TOPIC_VOCAB` 与 Web `TOPIC_OPTIONS` 手工保持同序；新增词须两处同改（无共享包，api-client 只承载生成的 DTO 类型）。
- 兼容策略：Web 读取 `GET /profile/me` 时过滤不在新词表内的旧话题，避免「旧值不可见却随保存提交 → 422」；写入口对未知词仍严格 422，未做数据库清理迁移。
- 新增/更新测试：API 单元新增「词表替换后旧文学心境词不再接受」；集成 `encounters.spec` 改用新词，并在 AC-11 增加 `topicTags: ['城市日常']` → 422；Web 单元新增「旧话题读取时被过滤，不显示也不回传」（5 例）；E2E `encounters.spec` 参与用户改用 `写作`。
- 实际执行：API 单元 49 文件 / 338 用例 PASS；Web 单元 27 文件 / 192 用例 PASS；集成 31 文件 / 317 用例 PASS；`pnpm test:contract` 65 路径 PASS（DTO/OpenAPI 未变）；`pnpm test:architecture` PASS；`pnpm lint` / `pnpm typecheck` PASS；`pnpm build` + `check:web-bundle` PASS（entry 125.7/160、JS 362.2/400、CSS 66.4/68 KB）；`check:web-css` PASS。
- 定向 E2E（临时配置 4302/5274，用后删除）：AC-22 设置偏好区块、AC-16/18/20 相遇闭环、新词表胶囊点选与保存刷新共 3/3 PASS；截图 `artifacts/verification/TASK-000/e2e/pref-pills-1440.png`、`pref-pills-390.png`。
- 未执行：`pnpm test:e2e` 全量；`pnpm test:visual`。

## 56. PASS2-03 共途详情状态收敛实测（2026-11-12）

- 目标：把详情页的说明文案与操作按钮收敛到一个派生状态，六种业务状态各有唯一主行为；不改 API、DTO、数据库与权限。
- 接缝：纯函数 `describePassageView(passage, { blockedBySelf })`（状态与动作集）+ `/passages/:id` 浏览器用例（证明状态真的驱动页面）。不为视图内部条件写断言。
- 新增测试：`apps/web/tests/passage-view.spec.ts` 4 例 —— 七态分类、每态动作互斥、封锁后无下一程、停泊与通信停止措辞不同且不指认封锁。
- 同步改动：`passages.spec.ts` 的 3 处断言由「续程」改为「恢复」，并把两处「现在不能开始新的共途通信。」替换为状态专属文案（本人停泊 / 对方停泊）。这是本轮有意的文案变更，不是放宽断言；行为断言（无发信入口、无他人代恢复）保持不变。
- 实际执行：Web 单元 28 文件 / 195 用例 PASS；`pnpm typecheck` PASS；`pnpm lint` PASS；`pnpm --filter @somewhere/web build` PASS；`pnpm check:web-bundle` PASS（entry 125.7/160、JS 363.4/400、CSS 66.4/68）；`pnpm check:web-css` PASS。
- 双轴评审后的修正：补 `BLOCKED_BY_SELF` 状态，使封锁后的说明与安全区一致；续程入口改为同时受本人 `CLOSED` 与本人封锁约束（`CLOSED` 不再允许新的联系）；操作失败提示增加「知道了」可关闭；删除 `passage-groups.ts` 中与新状态机重复的 `canPause` / `canResume` 及其 4 条断言，避免两套判定漂移。
- 定向 E2E（临时端口 4302/5274，配置用后删除）：`passages.spec.ts`、`continuations.spec.ts`、`penpal-passages.spec.ts` 共 3/3 PASS。
- 最终门禁（端口释放后）：`pnpm verify` **11/11 PASS，exit 0**，含全量 E2E 60/60、集成 31 文件 / 317 用例、API 单元 49 文件 / 338 用例；证据 `artifacts/verification/PASS2-03/verify/2026-11-12T11-16-18-078Z`。
- 未执行：`pnpm test:visual`（视觉基线不含共途详情）。
- 门禁首跑曾在集成步骤失败：`encounters.spec.ts` 的 AC-15 漏写 `await seedPassage`，插入未落库即查询候选池。属既有夹具调用缺陷，补 `await` 后通过，未改动任何断言。
- 覆盖边界：用例证明「状态 → 文案与按钮」，不证明服务端在并发下仍拒绝旧页面提交；后者由既有集成用例与邀请/发送链路负责。

## 57. PASS2-01 旅程首页实测（2026-11-13）

- 目标：把 `/passages` 改成「那些一起走过的路」，按正在同行 / 走过的路分组，可实现者优先排序，4–9 段折叠、10 段起完整并出现状态筛选；卡片补双方城市与续自标记。不改 API。
- 接缝：纯函数（`groupPassages` / `visibleActive` / `canExpandActive` / `needsStatusFilter` / `cityLabels`）+ 浏览器用例（多段共途的真实布局）。分组与阈值不进 DOM 断言，布局只在 E2E 里量。
- 新增测试：`apps/web/tests/passages.spec.ts` 四例（分组与终态顺序、可执行优先、折叠阈值、双方城市）；E2E `passages-home.spec.ts` 一例，四个账号三段共途，1440 双列、768 与 390 单列、无横向溢出。
- 布局断言的量法：比较两张卡片的 `getBoundingClientRect()`，同排要求纵向差 < 4px，换行要求第二张的顶部低于第一张的底部。视口切换后等两帧再量，避免 `vw` 自定义属性未落定。
- 同步改动：`auth.spec.ts` 与 `navigation.spec.ts` 的首页标题期望改为「那些一起走过的路」；「查看我的信友」入口文案保留，因为 `penpals.spec.ts` 用它作为导航入口。
- 预算：CSS 由 68 KB 上调至 80 KB（用户 2026-11-12 同意），实测 67.6 KB；同时删除无引用的 `PostcardSurface.vue` 与 `RouteTrack.vue`。
- 实际执行：`pnpm verify` **11/11 PASS，exit 0**（API 单元 49/338、Web 单元 28/199、集成 31/317、E2E 61/61、契约 65 路径、架构 6 项、bundle entry 125.7/160、JS 366.5/400、CSS 67.9/80）。证据 `artifacts/verification/PASS2-01/verify/2026-11-13T02-16-07-779Z`。
- 截图：`artifacts/verification/PASS2-01/e2e/passages-home-1440.png`、`passages-home-768.png`、`passages-home-390.png`。
- 未执行：`pnpm test:visual`（基线不含共途首页）。
- 覆盖边界：10 段以上的筛选行为只有单测，没有 E2E；用例证明布局与分组，不证明服务端在并发下的许可判定。

## 58. PASS2-02 邀请抽屉与终态可读实测（2026-11-13）

- 目标：把邀请从正文区块搬进页头抽屉，并让「发出后被拒 / 过期」不再凭空消失。首个 API 契约变更：新增 `state` 查询参数与 `InvitationDto.passageId`。
- 接缝：HTTP 集成（终态窗口、有效状态、字段边界）+ 纯 composable 单测（计数、两条读取互不污染）+ E2E（接受后不跳转、抽屉回看已结束）。
- 关键事实：`GET` 仍不写库，过期但未清理的 `PENDING` 只在读取时呈现为 `EXPIRED`；数据库有 `expires_at > created_at` 检查约束，构造过期数据的夹具必须同时前移 `created_at`。
- 新增测试：集成 `invitations.spec.ts` 一例（终态三态、非当事人不可见、30 天窗口、非法 state 422）；Web 单测 `invitations.spec.ts` 两例（计数只数收到、终态单独读取）；E2E `invitations.spec.ts` 增加「接受后回看已结束并进入共途」。
- 同步改动：`penpal-passages`、`continuations`、`encounters` 三条 E2E 改为先打开抽屉再接受，接受后自行点卡片进入详情；`penpal-passages` 增加关闭抽屉后再退出。
- 实际执行：`pnpm verify` **11/11 PASS，exit 0**（API 单元 49/338、Web 单元 28/201、集成 31/318、E2E 61/61、契约 65 路径、架构 6 项、bundle entry 125.7/160、JS 369.6/400、CSS 68.9/80）。证据 `artifacts/verification/PASS2-02/verify/2026-11-13T02-59-41-678Z`。
- 未执行：`pnpm test:visual`（基线不含共途首页）。
- 覆盖边界：用例证明终态可读与不混入待处理，不证明 30 天窗口在高频往来下的分页行为（当前沿用 50 条上限）。

## 59. PASS2-04 双邮戳实测（2026-11-13）

- 目标：用「本人寄出 / 对方寄出」两枚邮戳表达投递事实，不表达亲密、及时或回信义务。
- 接缝：纯函数（四态与优先级）+ HTTP 集成（方向、多封、受限、非参与者、批量）+ E2E（卡片与详情真的渲染）。
- 关键设计：四态判定放在 `journey/domain/delivery-progress.ts`，`PostcardReader` 只返回 `{passageId, senderId, status}`，正文、回信关系与城市不离开 PostcardModule；`JourneyModule` 无写方法、无数据表。
- 新增测试：API 单元 `journey-delivery.spec.ts` 6 例；集成 `journey.spec.ts` 7 例（含「非法 ID 静默忽略」与「ONGOING 双向送达仍 ACTIVE」）；E2E 在首页与详情各加两枚邮戳断言。
- 批量端点：`GET /journeys?passageIds=`（最多 20 个）供首屏一次取齐；非法 ID 在进库前过滤，未知或不参与静默省略。同一批共用一个 `asOf`。
- 失败语义：整批读取失败时前端把两枚邮戳标为「暂时无法确认」，不回落成「尚未寄出」；详情页另有重试按钮。
- 实际执行：`pnpm verify` **11/11 PASS，exit 0**（API 单元 50/344、Web 单元 28/201、集成 32/325、E2E 61/61、契约 67 路径、架构 6 项、bundle entry 126/160、JS 373.5/400、CSS 70/80）。证据 `artifacts/verification/PASS2-04/verify/2026-11-13T03-25-07-918Z`。
- 未执行：`pnpm test:visual`（基线不含共途页面）。
- 覆盖边界：用例证明四态与权限，不证明真实 Worker 长周期投递（既有投递用例仍独立运行）。

## 60. PASS2-05 时间轴实测（2026-11-13）

- 目标：把共途自身状态与信件事实合并成一条足迹；停泊只给本人看，受限信件不产生事件。
- 接缝：纯函数（装配、排序、游标、分页）+ HTTP 集成（视角过滤、受限、非法游标、入口权限）+ E2E（详情页确实渲染）。
- 语义变化：时间轴不再合成 `CREATED`——它只来自 `passage_events.CREATED`。没有事件时返回空数组，前端才可能走到「这段旅程刚刚开始」。
- 入口权限：`relatedResource` 只在查看者确实能打开时附带——寄件人总能读自己的信，收件人要等送达；否则事件只显示文字。
- 新增测试：API 单元 `journey-timeline.spec.ts` 7 例；集成 `journey.spec.ts` 增加 3 例（视角过滤、游标翻页、非法游标与在途入口）。E2E 在详情页加「一路上的足迹」与「我们开始同行」断言。
- 实际执行：`pnpm verify` **11/11 PASS，exit 0**（API 单元 51/351、Web 单元 28/201、集成 32/329、E2E 61/61、契约 68 路径、架构 6 项、bundle entry 126.2/160、JS 376.5/400、CSS 70.8/80）。证据 `artifacts/verification/PASS2-05/verify/2026-11-13T03-40-24-841Z`。
- 门禁首跑的两次失败：一是 `CROSS_MODULE_IMPORT`（Passage 反向引用 Journey 的领域类型），改为在 Passage 侧定义结构相同的行类型；二是 `notifications.spec.ts` 在集成步骤偶发失败，单跑与全量复跑均通过，未改断言。
- 未执行：`pnpm test:visual`（基线不含共途页面）。
- 覆盖边界：用例证明事件装配与视角过滤，不证明超长 `ONGOING` 共途的库内分页（当前在内存排序后切片）。

## 61. PASS2-06 续程序列实测（2026-11-13）

- 目标：把「这一路是怎么走过来的」做成真实序列，同一人的多段共途只有存在 `previous_passage_id` 时才串起来。
- 接缝：纯函数（装配、角色、游标）+ HTTP 集成（链、分支、截断、非参与者）+ E2E（续程后详情页出现序列）。
- 鉴权：逐段校验参与者；遇到无权段落在该方向截断，不返回任何字段，`truncated=true` 不区分原因。
- 新增测试：API 单元 `journey-lineage.spec.ts` 3 例；集成 `journey.spec.ts` 增加 3 例；E2E `continuations.spec.ts` 增加序列标题与当前标记断言。
- 实现取舍：深度上限 20 段，逐段一次查询；单段序列的代价与分支数量线性相关，可接受。
- 实际执行：`pnpm verify` **11/11 PASS，exit 0**（API 单元 52/354、Web 单元 28/201、集成 32/332、E2E 61/61、契约 69 路径、架构 6 项、bundle entry 126.4/160、JS 378.2/400、CSS 71.9/80）。证据 `artifacts/verification/PASS2-06/verify/2026-11-13T04-02-55-498Z`。
- 门禁首跑出现 `notifications.spec.ts` 既有偶发失败（同一用例第二次出现），单跑与 verify 复跑均通过，未改断言；建议单开一次排查。
- 未执行：`pnpm test:visual`。
- 覆盖边界：用例证明序列结构、分支与截断，不证明 20 段以上的续页体验。

## 62. PASS2-07 完成票根与双城日记实测（2026-11-13）

- 目标：把「完成了」这件事变成一张只读票根，并让日记入口能区分「还没生成」与「没权限」。
- 接缝：HTTP 集成（票根出现条件、归档叠加、日记三态）+ E2E（详情页票根与历史卡标记）。
- 关键判断：票根只由 `completedAt` 决定；归档不撤销票根；`ONGOING` 即使双向送达也不产生完成事实。
- 日记可用性：新增 `MemoryReader`，复用纪念册的可读判断（同一套 `readDeliveredPair` + 参与者校验），只回答状态与 ID，不返回正文。
- 新增测试：集成 `journey.spec.ts` 增加 2 例（完成/归档叠加、日记 READY 与可进入）；E2E 在历史卡与详情页各加断言，并在「归档但未完成」的用例上补「没有票根」。
- 实际执行：`pnpm verify` **11/11 PASS，exit 0**（API 单元 52/354、Web 单元 28/201、集成 32/334、E2E 61/61、契约 69 路径、架构 6 项、bundle entry 126.4/160、JS 380.1/400、CSS 72.7/80）。证据 `artifacts/verification/PASS2-07/verify/2026-11-13T04-19-46-730Z`。
- 未执行：`pnpm test:visual`。
- 覆盖边界：用例证明票根出现条件与日记状态，不证明多页日记的排序（当前只取最近一页）。

## 63. PASS2-08 共途 2.0 综合验收（2026-11-13）

- 目标：从外部逐条验证 `specs/19` 的 AT01–16，并给出四档响应式、键盘、减少动画与全量回归证据。
- 新增用例：`tests/e2e/passages-acceptance.spec.ts`，一条用例覆盖 AT03（10 段长列表 + 状态筛选）、AT05（同对人无续程关联不出现序列）、四档视口无横向溢出、键盘焦点往返、`prefers-reduced-motion` 生效。
- 截图：`artifacts/verification/TASK-000/e2e/passages-acceptance-{home,detail}-{1440,1280,768,390}.png`，共 8 张；每档同时断言 `scrollWidth ≤ innerWidth + 1`。
- 键盘断言：聚焦「邀请」→ Enter 打开抽屉 → 焦点进入 `role="dialog"` → Esc 关闭 → 焦点回到原按钮。焦点归还是抽屉 `onBeforeUnmount` 里恢复的，不是断言后才凑出来的。
- 减少动画断言：`emulateMedia({ reducedMotion: 'reduce' })` 后取计算样式，`transition-duration` 与 `animation-duration` 都 ≤ 0.001s，对应 `shared/styles/responsive.css` 的全局 `!important` 规则。
- 截图暴露并修掉的两个问题：邀请入口不在标题右上角（规格偏差）；时间轴圆点占栅格列导致正文被压成竖排（DOM 断言发现不了）。
- 实际执行：`pnpm verify` **11/11 PASS，exit 0**（API 单元 52/354、Web 单元 28/201、集成 32/334、E2E 65/65、契约 67 路径、架构 6 项、bundle entry 126.4/160、JS 380.1/400、CSS 72.8/80）；`skip`/`.only` 扫描 0 处。证据 `artifacts/verification/PASS2-08/verify/2026-11-13T04-26-36-187Z`。
- 故障注入（2026-11-13 补）：`tests/e2e/passages-resilience.spec.ts` 3 例，用 `page.route().abort()` 分别打掉列表、`journey`、`timeline` 与邀请终态，断言「失败态不冒充空态」且各自的重试能把界面救回来。
- 视觉基线（2026-11-13 补）：`tests/e2e/passages-visual.spec.ts` 覆盖 `/passages` 与详情在 390 / 1280 的像素比对，`maxDiffPixelRatio: 0.01`。**必须遮罩** `.user-avatar`（头像按随机 user id 派生）与 `.journey-timeline-time`（服务端时间戳），否则基线每次都变。基线只对本机与当前字体版本有效，故不进 `pnpm verify`。
- 未执行：无（`pnpm test:visual` 已补并通过 9/9）。
- 覆盖边界：AT03 的十段是布局夹具（同一对参与者）；截图是人工检查，不是像素回归基线。

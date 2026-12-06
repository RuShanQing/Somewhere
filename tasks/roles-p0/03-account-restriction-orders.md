# 03: 前台用户脱敏治理与能力限制单管控

**What to build:** 在 `A-01` 物理隔离后台框架上落地不可篡改的「用户能力限制单（`AccountRestrictionOrder`）」，替代简单的全有或全无封号：管理员可对前台用户正交签发 `POSTING_RESTRICTED`（禁投故事与寄信）、`INVITE_RESTRICTED`（禁发共途邀请与相遇推荐）或 `LOGIN_SUSPENDED`（限制登录态访问）限制单并填写规范原因码与有效期，期满自动恢复或留痕提前解除；签发 `INVITE_RESTRICTED` 或 `LOGIN_SUSPENDED` 时同事务作废该用户待回应发出邀请并解锁退回托管草稿，但不中断限制单生效前已进入邮路的普通在途明信片。

**Blocked by:** 02: 单仓双壳与前后台认证域四重物理隔离；`tasks/passages-3/03b-invitation-async-closure.md`

**Status:** done（2026-12-05；全量 `pnpm verify` 11/11 PASS）

- [x] 规范依据：`docs/roles_dev_spec.md`（`A-01`、`U-04`、`U-05`、`U-07`、`U-08`、`U-11`）
- [x] 数据模型与迁移：新增不可篡改 `AccountRestrictionOrder` 模型（`id`, `user_id`, `type`, `reason_code`, `starts_at`, `expires_at`, `lifted_at`, `lifted_reason`, `actor_admin_id`, `lifted_by_admin_id`, `created_at`）；`pnpm verify:migrations` 重放通过（演练脚本预期表清单同步 +1）
- [x] 后台限制单接口与审计：`AdminUsersController` 挂载 `AdminAuthGuard`，保留脱敏 `GET /api/v1/admin/users`（不含 `emailNormalized` / `passwordHash`），新增 `GET/POST /api/v1/admin/users/:id/restrictions` 与 `POST /api/v1/admin/restrictions/:id/lift`；支持三类限制正交叠加、到期自动失效与留痕提前解除（留痕由不可变限制单行承担，不落账号池审计表）
- [x] 全链路能力拦截与同步清退：在 `UserAuthGuard`、`OptionalUserAuthGuard`、`AuthService.login`、`PostcardService.sendDraft`、`StoryService.submitStory`、`EncounterService`（含候选池过滤）、`PassageInvitationService`（故事 / 续程 / 相遇）与 `PassageStartService.startForPair`（信友直开）接入实时有效限制单检查；签发 `INVITE_RESTRICTED` / `LOGIN_SUSPENDED` 时同事务调用 `PASS3-03B` 失效接口将待回应发出邀请置为 `CANCELLED_BY_RESTRICTION` 并释放托管草稿；集成测试验证限制前已入邮路的普通在途信件照常到期投递
- [x] 前端治理抽屉：升级 `AdminUsersView.vue` 为脱敏用户列表 + 能力限制单签发 / 解除与历史只读抽屉；键盘可达（Escape 关闭、焦点圈定与归还）、`overflow-x: hidden` 防横向溢出；组件测试覆盖，实测体积 entry 136.7 / JS 854.1 / CSS 118.7 KB（预算 160 / 860 / 120，未放宽）
- [x] OpenAPI 与客户端类型同步（104 条路径）；`VERIFY_TASK=ROLES-P0-03 E2E_TASK=ROLES-P0-03 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` **11/11 PASS（exit 0）**（`lint`、`typecheck`、`build`、`check:web-bundle`、`check:web-css`、API 单元 69 文件 / 481 用例、Web 单元 49 文件 / 379 用例、集成 63 文件 / 512 用例、`test:contract` 104 路径、`test:architecture` 6 项、`test:e2e` 84/84、`test:smoke` 31/31；证据 `artifacts/verification/ROLES-P0-03/verify/2026-12-04T16-52-19-062Z/summary.json`）

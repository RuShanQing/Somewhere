# 12: 多维度只读审计日志检索中心

**What to build:** 按 `A-05` 升级后台审计能力：在 `AdminAuthGuard` 保护下新建 `AdminAuditController`（`@Controller('admin/audit')`），替代旧版单表角色变更接口 `GET /api/v1/admin/role-changes`，统一开放六类只追加只读检索端点（后台账号运维、用户能力限制单、城市故事审核/巡检、私人取证查阅留痕、世界来信上下架，以及供后续词表配置挂载的词表变更检索）；其中私人取证查阅审计严格隐藏 `postcardId`、`reporterId`、用户邮箱与取证摘要以防反推举报链路。前端将原 `RoleChangesView.vue` 重构为六选项卡分页检索中心 `AdminAuditView.vue`（`/admin/audit`）。

**Blocked by:** 03: 前台用户脱敏治理与能力限制单管控；11: 世界来信公有领域声明式种子库与上下架管控

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`A-05`）
- [ ] 六类只读审计后端：`AdminAuditController`（`@Controller('admin/audit')` `@UseGuards(AdminAuthGuard)`）废弃/替代旧 `GET /api/v1/admin/role-changes`，开放分页与时间范围/操作人/动作/目标过滤端点：`admin-accounts`（`AdminAccountAuditLog`）、`restrictions`（`AccountRestrictionOrder`）、`story-reviews`（`StoryReviewAction`）、`evidence-access`（`ReportEvidenceAccess`）、`literature`（`LiteratureAuditRecord`）及 `taxonomy`（为 `ROLES-P1-09` `PlatformTaxonomyAudit` 预留只读空降级/查询接口）；严禁提供任何修改、删除或私人文本导出能力
- [ ] 隐私反推红线校验：`GET /api/v1/admin/audit/evidence-access` 响应严格仅含脱敏 `reportId`、查阅管理员 ID 与查阅时间戳，测试断言绝对不含 `postcardId`、`reporterId`、email 或 300 字取证摘要；C 端 `user_token` 访问全审计接口被 `AdminAuthGuard` 拒绝
- [ ] 前端审计检索中心：将原 `RoleChangesView.vue` 升级改造为 `AdminAuditView.vue`（路由 `/admin/audit`，置于 `AdminShell` 懒加载），提供六类审计选项卡及时间范围/操作人/类型检索条；`1440×900` 与 `390×844` 键盘可达且无横向溢出
- [ ] OpenAPI 与客户端类型同步；`VERIFY_TASK=ROLES-P0-12 E2E_TASK=ROLES-P0-12 pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内

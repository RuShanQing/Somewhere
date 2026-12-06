# 09: 兴趣话题与语言词表动态配置

**What to build:** 按 `A-07` 将当前硬编码的 27 个兴趣话题与 12 种语言词表升级为可动态治理的平台配置中心：新增 `PlatformTaxonomy` 与 `PlatformTaxonomyAudit` 表（迁移预置既有词表），新建 `TaxonomyModule` 向访客/C 端公开只读启用词表，向 `AdminAuthGuard` 开放增改与软停用（`isActive = false`）接口并同步写入不可篡改审计（衔接 `A-05` 第 6 类审计中心）；软停用保证老用户已选历史词条平滑回显不报错，前端名片引导、设置页偏好与标签选择器改为从 `/api/v1/taxonomy` 动态加载启用项。

**Blocked by:** `tasks/roles-p0/12-admin-audit-log-center.md`

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`A-07`、`A-05`、`U-03`）
- [ ] 数据模型与预置迁移：新增 `PlatformTaxonomy`（`id`, `kind: TOPIC | LANGUAGE`, `code`, `label`, `is_active`, `sort_order`, `updated_at`）与 `PlatformTaxonomyAudit`（`id`, `taxonomy_id`, `action`, `actor_admin_id`, `before_json`, `after_json`, `created_at`），迁移幂等预置既有 27 个话题与 12 种语言；`pnpm verify:migrations` 重放通过
- [ ] 词表服务与软停用兼容：新建 `TaxonomyModule`（公开只读 `GET /api/v1/taxonomy`；管理台写接口 `@UseGuards(AdminAuthGuard)` `POST /api/v1/admin/taxonomy`、`PATCH /api/v1/admin/taxonomy/:id`，同事务写 `PlatformTaxonomyAudit` 并打通 `A-05` `GET /api/v1/admin/audit/taxonomy` 检索）；`ProfileService` 改读动态有效词表校验新增选择，同时兼容保留老用户既有已停用词条的读取与保留；C 端调用写接口被 `AdminAuthGuard` 拒绝
- [ ] 前端管理面板与动态加载：在 `AdminShell` 下新增词表配置面板；更新 `OnboardingView.vue`、`EncounterPreferencesForm.vue` 与 `TopicTagPicker.vue` 从 `/api/v1/taxonomy` 加载启用词表；`VERIFY_TASK=ROLES-P1-09 E2E_TASK=ROLES-P1-09 pnpm verify` 11/11 PASS 且构建体积在预算内

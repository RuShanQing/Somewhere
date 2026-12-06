# 11: 世界来信公有领域声明式种子库与上下架管控

**What to build:** 按 `A-04` 落地世界来信「公有领域声明式种子库 + 后台极简一键上下架」闭环：以静态声明式公有领域种子包（30–60 篇经典书信，含 `author`、`public_domain_basis`、`license_ref`、`publish_date` 与离线预计算静态向量）配合幂等脚本 `pnpm seed:world-letters` 导入 `LiteraryWork / LiteraryVersion / LiteraryPublicGrant / DailyIssue`，彻底替换遗留的 `LiteratureSyncService` 与 `apps/api/src/tools/sync-literature.ts`；在独立管理台提供 `LiteratureModerationController` 与极简视图 `LiteratureModerationView.vue`（`/admin/moderation/literature`），支持一键下架与恢复上线并同步写入只追加 `LiteratureAuditRecord`。

**Blocked by:** 07: 统一 pgvector 向量引擎与每日相遇语义推荐

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`A-04`、`U-10`、第三章 §2）
- [ ] 数据模型与迁移：`literary_versions` 新增 `static_embedding Unsupported("vector(dim)")?` 列；`pnpm verify:migrations` 重放通过
- [ ] 声明式种子库与幂等导入：在 `apps/api/prisma/seeds/world-letters/` 维护 30–60 篇声明式公有领域作品（标注完整公有领域依据、许可与预计算静态向量），新增 `apps/api/scripts/seed-world-letters.ts` 并在根 `package.json` 注册 `seed:world-letters` 脚本（重复执行幂等、零外部 Embedding API 调用），同时清理替换遗留 `LiteratureSyncService` 与 `apps/api/src/tools/sync-literature.ts`
- [ ] 后台一键上下架与审计：新建 `LiteratureModerationController`（`@Controller('admin/literature')` `@UseGuards(AdminAuthGuard)`），提供 `GET /api/v1/admin/literature`、`POST /api/v1/admin/literature/:workId/takedown`、`POST /api/v1/admin/literature/:workId/restore`；下架撤回当前公开授权、恢复上线重新授予授权并均写入只追加 `LiteratureAuditRecord`；验证下架后公开档案与阅读详情即时不可见（`404`）
- [ ] 管理台极简视图：在 `apps/web/src/features/moderation/views/LiteratureModerationView.vue` 新增 `/admin/moderation/literature`（置于 `AdminShell` 懒加载），展示标题、作者、公有领域依据、上下架状态与一键切换按钮；`1440×900` 与 `390×844` 键盘可达且无横向溢出
- [ ] OpenAPI 与客户端类型同步；`VERIFY_TASK=ROLES-P0-11 E2E_TASK=ROLES-P0-11 pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内

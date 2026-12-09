# 11: 世界来信公有领域声明式种子库与上下架管控

**What to build:** 按 `A-04` 落地世界来信「公有领域声明式种子库 + 后台极简一键上下架」闭环：以静态声明式公有领域种子包（30–60 篇经典书信，含 `author`、`public_domain_basis`、`license_ref`、`publish_date` 与离线预计算静态向量）配合幂等脚本 `pnpm seed:world-letters` 导入 `LiteraryWork / LiteraryVersion / LiteraryPublicGrant / DailyIssue`，彻底替换遗留的 `LiteratureSyncService` 与 `apps/api/src/tools/sync-literature.ts`；在独立管理台提供 `LiteratureModerationController` 与极简视图 `LiteratureModerationView.vue`（`/admin/moderation/literature`），支持一键下架与恢复上线并同步写入只追加 `LiteratureAuditRecord`。

**Blocked by:** 07: 统一 pgvector 向量引擎与每日相遇语义推荐

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（`A-04`、`U-10`、第三章 §2）
- [x] 数据模型与迁移：`literary_versions` 新增 `static_embedding Unsupported("vector(1536)")?` 列，`literary_works` 补充 `public_domain_basis`/`license_ref`/`publish_date`，`LiteratureAuditAction` 补充 `TAKEDOWN`/`RESTORE`；`pnpm verify:migrations` 重放通过（2026-12-09，56/56 迁移 + 恢复演练 0 mismatch，证据 `artifacts/verification/MEM2-12/migration/2026-12-09T03-37-47-078Z`）
- [x] 声明式种子库与幂等导入：`apps/api/prisma/seeds/world-letters/` 36 篇声明式公有领域作品（全部 `PD-old-100` 无争议，含完整公有领域依据、许可与 1536 维离线预计算静态向量），`apps/api/scripts/seed-world-letters.mts` + 根 `package.json` `seed:world-letters`（重复执行幂等、零外部 Embedding API 调用、不复活已下架作品）；遗留 `LiteratureSyncService` 与 `apps/api/src/tools/sync-literature.ts` 已清理替换
- [x] 后台一键上下架与审计：`LiteratureModerationController`（`@Controller('admin/literature')` `@UseGuards(AdminAuthGuard, AdminRolesGuard)`），`GET /api/v1/admin/literature`、`POST .../takedown`、`POST .../restore`；下架撤回当前公开授权、恢复上线重新授予并均写入只追加 `LiteratureAuditRecord`；下架后公开档案、阅读详情与当日期刊即时失效（集成 + E2E 证据）
- [x] 管理台极简视图：`apps/web/src/features/moderation/views/LiteratureModerationView.vue`（`/admin/moderation/literature`，`AdminShell` 懒加载），标题、作者、公有领域依据、上下架状态与一键切换；0 B 新增 scoped CSS（仅 Tailwind `break-words` 工具类 +0.1 KB，CSS 实测 118.9 / 120 KB）；`tests/e2e/literature.spec.ts` 实测 `1440×900` 与 `390×844` 键盘可达且无横向溢出
- [x] OpenAPI 与客户端类型同步（107 条路径，契约测试 PASS）；`VERIFY_TASK=ROLES-P0-11 E2E_TASK=ROLES-P0-11 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS（证据 `artifacts/verification/ROLES-P0-11/verify/2026-12-09T04-38-53-117Z`）、`pnpm test:architecture` 通过且实测构建体积在预算内（entry 138.2 / JS 884.3 / CSS 118.9 KB）

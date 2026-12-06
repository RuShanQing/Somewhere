# 08: 脱敏运行态势与慢邮时效统计看板

**What to build:** 按 `A-06` 为独立管理台新增「脱敏运行态势与慢邮时效统计看板」（`/admin/dashboard`）：在 Worker 中增加小时级 / T+1 离线脱敏聚合任务定时刷新运营计数与城际时效分布快照表，后台看板只读离线快照而不直连业务明细表做在线实时扫描；当单一城市或时效区间样本量低于安全阈值（`< 5`）时自动执行小样本脱敏归并，防止低活跃场景下的计数跳变反推个体通信行为。

**Blocked by:** `tasks/roles-p0/02-dual-shell-and-auth-isolation.md`

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`A-06`）
- [ ] 离线聚合模型与 Worker：`schema.prisma` 新增离线统计快照表（`DailyOperationalMetric` / `CityDeliveryBucketSnapshot`），在 `apps/api/src/worker/main.ts` 增加小时级 / T+1 聚合任务刷新指标，严禁读取文本正文或按邮箱分组；`pnpm verify:migrations` 重放通过
- [ ] 看板接口与小样本防差分归并：新建 `AdminMetricsController`（`@Controller('admin/metrics')` `@UseGuards(AdminAuthGuard)`：`GET /api/v1/admin/metrics/overview`、`GET /api/v1/admin/metrics/delivery-distribution`），严格只读快照表（即时发信或下架不引起实时跳变），样本量 `< 5` 时在序列化层强制归并至「其他」或隐匿精确值
- [ ] 轻量看板视图：`apps/web/src/features/admin/views/AdminDashboardView.vue`（`/admin/dashboard`，置于 `AdminShell` 懒加载）使用轻量纯 CSS/SVG 展示指标并严格遵守 `scripts/check-web-bundle.mjs` 体积预算；`VERIFY_TASK=ROLES-P1-08 E2E_TASK=ROLES-P1-08 pnpm verify` 11/11 PASS

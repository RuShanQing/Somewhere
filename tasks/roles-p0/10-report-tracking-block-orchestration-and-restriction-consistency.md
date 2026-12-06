# 10: 举报追踪、封锁全链路防探测编排与受限处置一致性

**What to build:** 收口 `U-20` 安全举报与双向封锁闭环，以及 `A-03` P0 级后台举报处理核心合规能力：① 用户可在「设置」查看本人提交的举报摘要与最终处置结论（`GET /api/v1/safety/reports/mine`，不含私人证据或操作管理员）；② 统一修订 `SafetyController` 过时文档描述并打通 `SafetyService.block` 跨模块编排（即时取消发起方 `PENDING` 邀请并清退未决书房单方合册确认）；③ `ReportsModerationController` 切至 `AdminAuthGuard`，确保裁决 `RESTRICT_POSTCARD` 后与邮局档案（`U-06`）、双城日记（`U-14`）、双人书房（`U-16`）及延迟脱敏通知（`U-19`）全链路一致，私人取证维持 30 天有效期（`410`）与只追加查阅审计。

**Blocked by:** 06: 邮局写寄抗探测、在途封锁抑止与档案受限占位；09: 双人书房定向候选发起与合册/期满/封锁态收口；`tasks/passages-3/03b-invitation-async-closure.md`；`tasks/passages-3/04a-async-notifications-and-delayed-restriction.md`；`tasks/passages-3/04b-passage-transit-isolation-and-degradation.md`

**Status:** done（2026-12-07 全量 `VERIFY_TASK=ROLES-P0-10 E2E_TASK=ROLES-P0-10 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS）

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-20`、`A-03` P0 核心部分、第三章 §3）
- [x] 我的举报状态追踪：`SafetyController` 新增 `GET /api/v1/safety/reports/mine`（仅返回本人 `id / targetType / reason / status / resolutionAction / createdAt / resolvedAt`，不返回证据正文或操作管理员），修正 `SafetyController` 支持 `STORY` 与 `POSTCARD` 的 Swagger 描述；`SettingsView.vue` 新增「我提交的举报」只读状态列表
- [x] 单向封锁全链路编排与验证：`SafetyService.block` 联动取消发起方待回应邀请（`PASS3-03B`）与清理未决书房单方合册确认（`09`）；全链路集成 + E2E 验证单向封锁在写寄（`U-04`）、在途抑止（`U-05`）、邀约隐匿/即撤（`U-11`）、共途伪装停泊（`U-12`）与书房降级 `CLOSED_UNSEALED`（`U-16`）上均呈中性防探测降级态，严禁向被封锁方泄露原因
- [x] `A-03` P0 举报裁决与全视图一致性：`ReportsModerationController` 升级 `@UseGuards(AdminAuthGuard)`；`ReportService.decide` 裁决后触发 `REPORT_RESOLVED` 通知举报人，且 `RESTRICT_POSTCARD` 严格写入随机延迟脱敏 `POSTCARD_RESTRICTED` 通知；端到端验证 `RESTRICT_POSTCARD` 后档案占位（`U-06`）、日记隐藏且不重配（`U-14`）、书房合册前排除与合册后占位（`U-16`），以及私人证据 30 天过期返回 `410` 与 `evidence_access_log` 递增记录
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=ROLES-P0-10 E2E_TASK=ROLES-P0-10 E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS（证据 `artifacts/verification/ROLES-P0-10/verify/2026-12-06T17-07-27-601Z`）、`pnpm test:architecture` 通过且实测构建体积在预算内（entry 137.6/160 KB、JS 877.6/900 KB、CSS 118.8/120 KB）

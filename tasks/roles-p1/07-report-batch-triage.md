# 07: 同目标未决举报聚合分诊与批量裁决

**What to build:** 在 `A-03` P0 举报处理能力之上补齐 P1「同目标聚合分诊」增强：当多名用户先后举报同一篇公开故事或相关目标时，管理员可在举报队列开启分组聚合模式（`grouped=true`）按 `(targetType, targetId)` 查看折叠聚合计数与关联详情，并通过单次事务批量裁决（`POST /api/v1/moderation/reports/batch-decision`）一次性完结同目标所有未决 `OPEN` 举报并逐条向每位举报人推送 `REPORT_RESOLVED` 通知。

**Blocked by:** `tasks/roles-p0/10-report-tracking-block-orchestration-and-restriction-consistency.md`

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`A-03` P1 聚合分诊增强、`U-19`）
- [ ] 聚合查询与批量裁决端点：`ReportsModerationController`（`AdminAuthGuard`）扩展 `GET /api/v1/moderation/reports` 支持可选 `grouped=true` 返回按 `(targetType, targetId)` 聚合的未决举报计数与批次摘要；新增 `POST /api/v1/moderation/reports/batch-decision` 在单一事务内原子裁决同目标所有 `OPEN` 举报、复用既有动作生效与审计规则并向每位举报人异步写 `REPORT_RESOLVED` 通知
- [ ] 前端分组分诊 UI：更新 `ReportsView.vue` 支持展示聚合折叠徽章与同目标批量裁决操作（仍维持私人明信片证据单条按举报 ID 查阅与 30 天过期防线）；`VERIFY_TASK=ROLES-P1-07 E2E_TASK=ROLES-P1-07 pnpm verify` 11/11 PASS 且构建体积在预算内

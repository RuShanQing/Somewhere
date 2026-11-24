# DOC-AUDIT-01 · 全仓文档巡检

## 0. 本次任务：DOC-AUDIT-01 全仓文档巡检（DONE）

- 授权范围：对照代码修正过期文档、删除失效文档、在不丢协作规则与组件规范的前提下精简；不碰业务代码、DTO、schema、迁移、契约、权限与投递规则。
- 事实核对：`apps/api/openapi.json` **91 条路径**、`prisma/migrations/` **40 条业务迁移 / 44 个 model**、`prisma/data/cities.json` **49 条城市**、34 条前端路由、17 个 Nest 模块；体积预算 entry 160 / JS 720 / CSS 80 KB。
- 删除：`docs/handoff-20261115-143935.md`（一次性会话交接，票据 05 尚未领取时的快照，已过期且非事实源）。
- 重写 / 精简：`README.md`、`AGENTS.md`、`docs/architecture.md`、`docs/testing.md`、`specs/00-index.md`。
- 修正状态与术语：`docs/PRD.md`、`docs/design.md`、`docs/design-post-office.md`、`docs/agents/issue-tracker.md`、`GLOSSARY.md`。
- 修正实现偏差：`specs/02-auth.md`（角色枚举与审核守卫）、`03-profiles.md`（移除不存在的公开资料端点）、`05-postcards-delivery.md`（送达通知、`templateId`）、`06-city-stories.md`（审核角色）、`09-shared-passage.md`（共同手帐已实现）、`10-penpals.md`（响应含 `avatar`）、`11-memories.md`（隐藏附页 / 路径数 / 命名）、`12-safety-and-moderation.md`（明信片举报、权限列、裁决动作）、`13-notifications.md`（历史路径数）、`17-world-literature.md`（`SUPERSEDED` 是错误码不是状态）、`18-encounters.md`（CSS 实测口径）、`19-passages-2.md`（补 `GET /journeys`）、`20-memories-2.md`（票据 12 已完成、预算）。
- 修正决策记录：`docs/adr/0003`、`0006`、`0007`、`0008`、`0009`、`0010`、`0011`（端点、行号、预算与「当时 / 当前」口径）；ADR 是决策快照，不当作当前实现清单。
- 配置示例：`apps/api/.env.example` 的 `admin:grant` 更正为实际脚本 `role:grant`。
- 实测：Markdown 相对链接检查 **44 个文件 / 0 断链**；仓库路径引用检查仅剩花括号示例与章节引用（非断链）；`git status` 未新增密钥或 `.env`。
- **未执行**：`pnpm verify` 与任何应用测试（本次只改文档，按 `docs/testing.md` 不得声称跑过应用测试）。


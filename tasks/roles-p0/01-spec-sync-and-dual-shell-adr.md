# 01: 前置架构规范与四重隔离 ADR 同步

**What to build:** 在开启「单仓双壳 + 物理分表四重隔离 + 统一 pgvector」代码改造前，先行同步项目高层规范与架构决策文档：将 `AGENTS.md` §4.11、`docs/architecture.md` 与 `specs/15-roles-and-permissions.md` 从旧版单表 `User.role` 模型迁移为 `users` / `admins`（`SUPER_ADMIN | CONTENT_MODERATOR`）四重物理隔离口径；同步在 `specs/18-encounters.md`、`specs/12-safety-and-moderation.md` 与 `docs/adr/0014-open-letters-and-ranked-discovery.md` 标注公开信路线已废弃，并新增四重物理隔离与统一 `pgvector` 决策 ADR。纯文档修订，不改写业务代码或数据迁移。

**Blocked by:** None (can start immediately)

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（首部规范同步提示与第三章 §1–§2）、`docs/proposal_roles_final.md`
- [x] 角色与权限基线同步：更新 `AGENTS.md` §4.11、`docs/architecture.md` 与 `specs/15-roles-and-permissions.md`，明确 `users` 与 `admins` 物理分表、`SUPER_ADMIN | CONTENT_MODERATOR` 细分角色、独立 JWT Secret / Cookie / Guard 隔离及管理员禁止参与前台社交与读取私人正文
- [x] 废弃规范收口：在 `specs/18-encounters.md`（ENC-14.3）、`specs/12-safety-and-moderation.md`（SAFETY-12）与 `docs/adr/0014-open-letters-and-ranked-discovery.md` 明确标注「公开信与主动探索」已由 `docs/roles_dev_spec.md` `U-07`（`pgvector` 日级快照）与 `G-02` 取代
- [x] 新增 ADR：在 `docs/adr/` 新增记录「单仓双壳 + 前后台认证域物理隔离」与「统一 `pgvector` 向量引擎及公私域隔离底线」的架构决策文档，并在 `docs/architecture.md` ADR 索引登记
- [x] 一致性核验：检查所有新增/修改 markdown 链接与代码路径存在且术语统一；本票仅改文档，报告中明确写明未运行应用测试

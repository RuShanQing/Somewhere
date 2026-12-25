# 02: 公开信（Open Letter）池、可审计规则预审、信纸卡片与举报下架（已废弃）

**Status:** dropped（2026-12-03 依据 `docs/roles_dev_spec.md` 废弃，不再执行）

**Superseded by:** `docs/roles_dev_spec.md`（`G-02`、`U-07`、`U-20`、`A-01`～`A-03`）

**Drop reason:**
- `docs/roles_dev_spec.md` 已正式移除「公开信池」功能路线；`G-02` 明确要求清理全站已移除入口与「公开信池」「公开信与主动探索」旧引导文案（DoD #3）。
- `U-20` 与 `A-03` 举报目标范围限定为 `STORY` 与 `POSTCARD`，不再新增 `open_letters` / `open_letter_replies` / `open_letter_audit_logs` 表、不新增 `OpenLetterModule` / `OpenLetterSafetyModule` 及 `ReportTargetType.OPEN_LETTER` / `ReportResolution.REMOVE_OPEN_LETTER`。
- 后台权限模型已演进为 `users` 与 `admins`（`SUPER_ADMIN | CONTENT_MODERATOR`）四重物理隔离（`A-01`），不再沿用本票原定单表 `MODERATOR / ADMIN` 自审 403 规则。
- 关联文档同步说明：本票标记废弃后，`specs/18-encounters.md`（ENC-14.3）、`specs/12-safety-and-moderation.md`（SAFETY-12）与 `docs/adr/0014-open-letters-and-ranked-discovery.md` 中的公开信设计已过期，相关需求以 `docs/roles_dev_spec.md` `U-07` 与 `G-02` 为准。

# Issue tracker

本仓库不使用 GitHub Issues。工作项以文件形式记录，与 `AGENTS.md` 的「`tasks/current.md` 是唯一当前任务」规则并存。

## 位置与现状

| 用途 | 位置 | 当前状态 |
|---|---|---|
| 当前正在执行 | `tasks/current.md` | **无进行中任务**；`PASS3-02`、`OL-01`、`PASS3-01`、`RELEASE-01` 与 `MEM2-12` 已 DONE 并归档（产品发布 NO-GO）；MEM2-10 完整验收 PARTIAL |
| 票据目录 | `tasks/passages-3/`、`tasks/open-letters/`、`tasks/roles-p0/`、`tasks/roles-p1/`、`tasks/memories-2/`、`tasks/release-gate/` | 共途 3.0 的 `01`（`PASS3-01`）与 `02`（`PASS3-02`）已 `done` 并归档，`03a` / `03b` / `04a` / `04b` 为 `ready-for-agent`；相遇 2.0 的 `01`（`OL-01`）已 `done` 并归档，`02` / `03` 为 `dropped`；`roles-p0`（`01`～`12`，对应 `docs/roles_dev_spec.md` P0 未覆盖项）与 `roles-p1`（`01`～`09`，对应 P1 答辩加分项）全部 `ready-for-agent`；纪念册 2.0 的 `01`～`12` 与 `patch-01` 全部 `done`（10 为完整验收 PARTIAL）；release-gate 为只读调查报告 |
| 已完成并归档 | `tasks/archive/<TASK-ID>.md` | 历史任务（含 `PASS3-02`、`OL-01`、`PASS3-01`、`MEM2-01`～`MEM2-12`、`MEM2-08-PATCH`、`RELEASE-01`）；实测证据另在 `artifacts/verification/` |

`<feature-slug>` 用功能域短名（如 `passages-2`），编号从 `01` 起按依赖顺序排列。

## 工作项格式

```md
# <NN>: <标题>

**What to build:** 端到端行为，从用户视角写，不写分层实现清单。

**Blocked by:** 阻塞它的票据编号与标题，或 "None (can start immediately)"。

**Status:** ready-for-agent

- [ ] 验收条件
```

状态词：`ready-for-agent`（可被代理领取）、`in-progress`（已写入 `tasks/current.md`）、`done`（实现已交付并归档）、`dropped`（因业务口径变更已废弃，不再执行，保留原因与替代口径）。不使用 `needs-triage` / `needs-info` / `wontfix`。

**工作流状态与验收结论分开**：`done` 只表示实现已交付并归档，不等于所有 AC 都 PASS；完整验收结论按 `AGENTS.md` §8 记 `DONE / PARTIAL / BLOCKED`。已有先例：MEM2-10 实现 `done`、完整验收 `PARTIAL`（AC-3「历史修订」因无修订历史表未验收），缺口独立保留、不得通过删除或缩减 AC 掩盖。

## 领取规则

先看 `tasks/current.md`；为空或已完成时，从 `tasks/<feature-slug>/` 挑阻塞项已全部完成的票据，把标题、范围与验收条件写进 `tasks/current.md` 后再动手。不要把多张票据合并到一次执行。

## 与其他文档的关系

- 需求事实源 `specs/`（索引 `specs/00-index.md`）；架构与测试约定 `docs/architecture.md`、`docs/testing.md`。
- 票据只描述交付物与验收，不复制规范正文，也不追加任务流水账；冲突时以 `specs/` 为准。

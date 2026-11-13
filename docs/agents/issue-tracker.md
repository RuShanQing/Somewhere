# Issue tracker

本仓库不使用 GitHub Issues。工作项以文件形式记录在仓库内，与 `AGENTS.md` 的「`tasks/current.md` 是唯一当前任务」规则并存。

## 位置

| 用途 | 位置 |
|---|---|
| 当前正在执行的任务 | `tasks/current.md`（只有一个，含授权范围与实测结果） |
| 已切分、尚未开始的工作项 | `tasks/<feature-slug>/<NN>-<slug>.md`，一票一文件 |
| 已完成并归档的任务 | `tasks/archive/<TASK-ID>.md` |

`<feature-slug>` 用功能域短名，例如 `passages-2`。编号从 `01` 起，按依赖顺序排列，被依赖的在前。

## 工作项格式

每个文件遵循：

```md
# <NN>: <标题>

**What to build:** 端到端行为，从用户视角写，不写分层实现清单。

**Blocked by:** 阻塞它的票据编号与标题，或 "None (can start immediately)"。

**Status:** ready-for-agent

- [ ] 验收条件
```

## 状态词

- `ready-for-agent`：已有足够上下文，可被代理直接领取。
- `in-progress`：已在 `tasks/current.md` 中登记并执行中。
- `done`：验收条件有证据，且已归档到 `tasks/archive/`。

不使用 `needs-triage` / `needs-info` / `wontfix`：本仓库的工作项由设计访谈直接产出，不经过外部报送队列。

## 领取规则

先看 `tasks/current.md`。为空或已完成时，从 `tasks/<feature-slug>/` 里挑阻塞项已全部完成的票据，把它的标题、范围与验收条件写进 `tasks/current.md` 后再动手。不要把多张票据合并到一次执行。

## 与其他文档的关系

- 需求事实源：`specs/`，索引进 `specs/00-index.md`。
- 架构与测试约定：`docs/architecture.md`、`docs/testing.md`。
- 票据只描述交付物与验收，不复制规范正文；冲突时以 `specs/` 为准。

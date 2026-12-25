# 世界来信 · 人工审批与撤回工具（TASK-LIT-02 · 已归档废弃）

> **历史归档说明（2026-12-24）**：本文件记录的离线文件审批 CLI 与目录流程已随 `ROLES-P0-11`（`A-04` 36 篇公有领域声明式种子库）与 `GOV-P2-01` 移除，现行规则见 `specs/17-world-literature.md` §4.6。

> 这是**人类维护者**的受控工具，不是自动化审批器。
> AI 不得对真实文学作品执行 `approve` / `withdraw`；只允许运行只读的 `check` 与分析。

## 1. 权限要求

| 操作 | 谁可以执行 | 前置 |
|---|---|---|
| `check` | 任何人（只读） | 候选稿与来源记录存在 |
| `approve` | 人类维护者 | 已人工核验作品、译文与授权；`--by` + `--confirm` |
| `withdraw` | 人类维护者 | 有明确撤回决定与原因；`--by` + `--reason` + `--confirm` |

代码层拒绝 `--by` 为 `AI` / `Codex` / `Automated` / `Model` / `GPT`，并要求 `--confirm`；但这只是最后一道提示，真正的边界是工作流程：**AI 不替人做版权判断，也不替人按下批准。**

## 2. 命令

```bash
pnpm --filter @somewhere/api build

# 只读检查：候选、来源记录、Markdown 契约、原文/译文证据
pnpm --filter @somewhere/api literature:check -- \
  --root content/literature --work-id example-window-at-dusk

# 正式批准（必须人类署名）
pnpm --filter @somewhere/api literature:approve -- \
  --root content/literature --work-id example-window-at-dusk \
  --by "维护者姓名" --confirm

# 内容已变化、需要替换现有批准文件时
pnpm --filter @somewhere/api literature:approve -- \
  --root content/literature --work-id <id> --by "维护者姓名" --replace --confirm

# 正式撤回
pnpm --filter @somewhere/api literature:withdraw -- \
  --root content/literature --work-id <id> \
  --by "维护者姓名" --reason "授权复核" --confirm
```

退出码：`0` 成功；`1` 检查/数据库/写入失败；`2` 参数或授权缺失。

## 3. 批准前检查

`check` 与 `approve` 共用同一套检查：

1. `review/<workId>.candidate.md` 存在且不是符号链接；
2. `review/<workId>.source.json` 存在，且其 `candidate.contentSha256` 等于候选文件当前字节的 SHA-256；
3. 候选 Markdown 通过 TASK-LIT-01 的 Front Matter / 正文契约；
4. 按语言判断需要的 scope：
   - 同语言：仅 `ORIGINAL_TEXT`；
   - 原文与展示语言不同：`ORIGINAL_TEXT` + `TRANSLATION`；
5. 每个 scope 必须有 `rights/<workId>/<sha256>/<original|translation>.json`：
   - `workId` / `versionSha256` / `scope` 必须与候选完全一致；
   - 授权必须在有效期内（`validFrom ≤ now < validUntil`）；
   - 证据文件通过私有 rights Schema 校验。
6. 候选在整理后被编辑过一个字节，哈希即失配，必须重新整理，不能沿用旧批准。

## 4. 批准写入顺序

```text
检查通过
  → 写 approved/.staging/<workId>.<sha256>.md（fsync）
  → 数据库事务：版本 + 审批 + 公开资格 + 当前版本指针 + 审计
  → 原子发布 approved/<workId>.md（旧版本先移入 approved/.archive/）
  → 原子写 approvals.json
```

- 版本正文只创建、不更新；重新批准产生新 `contentHash` 的新版本，旧版本保留但公开资格被撤销。
- 数据库失败：删除暂存文件，本地文件与审批清单不变，退出码 1。
- 发布失败：撤销数据库公开资格并恢复旧批准文件。
- 清单写入失败：撤销数据库公开资格并恢复旧文件，不报告成功。

## 5. `approvals.json` 字段映射

TASK-LIT-01 冻结的字段保持不变，TASK-LIT-02 追加 `file` 与 `status`（旧条目缺少它们仍可读）：

| 需求字段 | 实际字段 | 说明 |
|---|---|---|
| workId | `workId` | 稳定作品 ID |
| file | `file` | `approved/<workId>.md` |
| sha256 | `versionSha256` | 候选 Markdown 原始字节 SHA-256 |
| approvedBy | `approvedBy` | 人类维护者署名 |
| approvedAt | `approvedAt` | UTC ISO 8601 |
| rightsEvidence | `evidenceKey` + `rightsType` | 私有证据相对路径与权利类型 |
| status | `status` | `APPROVED`（批准数组）/ `WITHDRAWN`（撤回数组） |

撤回条目额外记录 `withdrawnAt`、`reason` 与 `file`；数组本身仍保证只追加。

## 6. 撤回顺序与故障恢复

正式顺序（不可颠倒）：

1. 接收人类撤回决定与原因；
2. **数据库事务**：撤销公开资格（`revokedAt`）、撤回审批记录、清空当前版本指针；若当期期刊引用该版本，追加 `WITHDRAW` 修订；写追加式审计；
3. 本地归档：`approved/<workId>.md` → `approved/.archive/<workId>.<sha256>.md`；
4. 追加撤回条目到 `approvals.json`（原子写）。

| 故障点 | 状态 | 工具行为 | 恢复 |
|---|---|---|---|
| 数据库失败 | 未阻断 | 抛 `APPROVAL_DB_FAILED`，本地不变 | 修复数据库后重跑撤回 |
| 归档失败 | 已阻断 | 抛 `APPROVAL_ARCHIVE_FAILED`，清单未写 | 重跑撤回（归档幂等） |
| 清单写入失败 | 已阻断 | 抛 `APPROVAL_LOCAL_WRITE_FAILED`，文件已归档 | 重跑撤回（DB 幂等，只补写清单） |

规则：

- 数据库失败时**绝不报告撤回成功**，也不会移动已批准文件。
- 文件缺失、挂载异常、扫描失败不等于正式撤回；只有数据库公开资格被撤销才算下架。
- 历史期刊修订不会被删除；撤回会追加新的 `WITHDRAW` 修订并把 `currentRevisionId` 指向它。

## 7. 并发与中断

- 审批/撤回共用 `review/.approvals.lock`（`wx` 独占创建）；第二个操作会得到 `APPROVAL_LOCKED`。
- 超过 30 秒的锁视为残留并回收。
- `approvals.json` 写入使用同目录临时文件 + `fsync` + `rename`；中断只会留下临时文件，正式文件保持原内容。
- 数据库事务保证版本、审批、公开资格、审计要么全部生效，要么全部不生效。

## 8. 测试覆盖（2026-11-11）

集成 14 例（隔离测试库）+ 单元 7 例：

| 安全要求 | 用例 |
|---|---|
| 未批准文件不能发布 | `候选检查通过但不会写数据库或批准文件` |
| 审批匹配精确 SHA-256 | `正式批准写入精确哈希、公开资格与审计` |
| 修改一字节后不能公开 | `一个字节变化生成新版本，旧批准不自动继承` |
| 重复作品 ID / 覆盖 | 同上 + `重复执行批准是幂等的` |
| 清单写入中断可恢复 | `rename 前中断时原文件不变、临时文件被清理` |
| 路径越界 | `路径穿越与符号链接被拒绝` |
| 并发审批不损坏清单 | `另一个审批正在写清单时拒绝并发操作` |
| 撤回立即失效 | `撤回先阻断数据库，再归档文件并写清单` |
| 撤回数据库失败不报成功 | `数据库失败时撤回不报告成功，也不移动本地文件` |
| 旧期刊不绕过撤回 | `撤回同时登记当期期刊替补需求` |
| 缺少证据不能批准 | `缺少私有使用权限证据时不能批准` / 译文双侧证据 |
| 审计只追加 | `审计记录只允许追加` |
| AI 不得署名批准 | `AI 署名不能执行正式批准` |

## 9. 已知限制

1. 同一哈希被撤回后不能再次批准同一内容；必须修改内容生成新版本（符合“重新审批生成新版本”）。
2. 数据库补偿不会删除不可变版本（版本不可删除属于不变量），只会撤销其公开资格；可能出现“未公开的孤儿版本”。
3. 期刊只登记 `WITHDRAW` 修订，不自动挑选替补；替补选择属于后续任务。
4. 文件锁只覆盖本机单实例；多台机器同时审批需要数据库唯一约束与人工协调。
5. 工具不判断版权是否合法，只校验维护者提供的证据是否完整、匹配且在有效期内。

# 世界来信 · 每半小时增量同步（TASK-LIT-04 · 已归档废弃）

> **历史归档说明（2026-12-24）**：本文件记录的文件增量同步与 `LITERATURE_LIBRARY_DIR` 配置已随 `ROLES-P0-11`（`A-04` 36 篇公有领域声明式种子库）与 `GOV-P2-01` 移除，Worker 仅保留 UTC 00/30 `ensureCurrentIssue` 调度，现行规则见 `specs/17-world-literature.md` §4.6。

> Worker 只做“文件 → 数据库”的增量同步；它不批准作品、不判断版权、不抓取网络内容，也不重选当天期刊。

## 1. 配置

| 变量 | 说明 |
|---|---|
| `LITERATURE_LIBRARY_DIR` | 文学根目录（含 `approvals.json`、`approved/`、`rights/`）。生产建议绝对路径；相对路径按 API/Worker 进程工作目录解析。缺省 `../../content/literature`。 |

目录要求：

- 根目录必须存在且可读；
- `approvals.json` 必须是普通文件（拒绝符号链接）；
- `approved/` 必须是非符号链接目录；
- 只枚举 `approved/*.md`，忽略隐藏文件、临时文件、子目录与非 `.md` 文件；
- 单文件上限 1 MiB；符号链接文件跳过并记录 `SYMLINK_SKIPPED`。

## 2. 调度

- Worker 启动时立即补扫一次。
- 之后按 **UTC 每小时的 00 / 30 分**执行（以 Unix 纪元 30 分钟步长计算，不受本地时区影响）。
- 同一进程内用 `running` 标志防止重叠；扫描结束后才安排下一次。
- 单实例设计：不引入 Redis、消息队列、文件监听或分布式锁。
- Worker 退出/休眠期间不产生“同步成功”日志；恢复后启动补扫会覆盖遗漏。
- 关闭时清理定时器。

## 3. 扫描流程

1. 解析并校验 `LITERATURE_LIBRARY_DIR`，确认目录可访问。
2. 读取并解析完整 `approvals.json`；缺失/损坏时整轮跳过，不做任何撤回。
3. 枚举 `approved/` 下合法 `.md`。
4. 排除临时文件、非法文件名、目录外符号链接、超过 1 MiB 的文件。
5. 读取前后比较 `size`、`mtime`、`inode`；变化则记录 `FILE_UNSTABLE` 并跳过。
6. 对原始字节计算 SHA-256。
7. 与审批清单精确匹配 `workId + sha256`；无匹配记录 `NOT_APPROVED`，有撤回记录 `APPROVAL_WITHDRAWN`。
8. 校验 Markdown（Front Matter、正文、来源版本）。
9. 校验每个 scope 的私有 rights 证据：路径、哈希、scope、有效期、结构。
10. 检查该哈希是否为该作品“最新的正式批准版本”，否则记录 `SUPERSEDED`，避免回退。
11. 写入前重新读取审批清单；若条目被替换/移除/撤回，记录 `APPROVALS_CHANGED` 并跳过。
12. 数据库事务：创建不可变版本、对齐审批与公开资格、更新当前版本指针。
13. 写 `literature_sync_records`（状态、错误码、扫描时间、来源路径，不写正文）。
14. 输出计数汇总（文件数、同步、未变化、拒绝、缺失、失败、错误码）。

## 4. 幂等与事务

- 唯一键 `(workId, contentHash)` 保证同一文件只对应一个版本。
- 重复扫描返回 `UNCHANGED`，不会新建版本。
- 事务失败整体回滚；`DB_WRITE_FAILED` 时不会留下半成品版本或公开资格。
- 已有版本但缺少公开资格（上次中断）时，下一次扫描会补齐审批/资格/当前指针，版本不重复创建。
- 同步新版本会撤销同作品旧版本的公开资格，但**不触碰** `literary_daily_issues` 与既有期刊修订。
- 正式撤回与授权过期仍由公开读取的资格谓词即时生效，不依赖本轮扫描。

## 5. 故障处理

| 情况 | 行为 |
|---|---|
| 文学目录缺失/不可读 | 整轮 `LIBRARY_MISSING`；不写库、不撤回 |
| `approvals.json` 缺失/损坏 | `APPROVALS_MISSING` / `APPROVALS_INVALID`；整轮跳过，不撤回 |
| `approved/` 缺失 | `APPROVED_DIR_MISSING`；不撤回 |
| 文件缺少审批 | `NOT_APPROVED`，单文件跳过 |
| SHA-256 不匹配 | `NOT_APPROVED`，单文件跳过 |
| YAML / Markdown 非法 | `INVALID_MARKDOWN`，单文件跳过 |
| 正文为空 / 超限 | `INVALID_MARKDOWN` / `FILE_TOO_LARGE` |
| 读取期间文件变化 | `FILE_UNSTABLE` |
| 符号链接文件 | `SYMLINK_SKIPPED` |
| rights 缺失/不匹配/过期 | `RIGHTS_MISSING` / `RIGHTS_MISMATCH` / `RIGHTS_EXPIRED` |
| 审批被替换或撤回 | `APPROVALS_CHANGED`，跳过写入 |
| PostgreSQL 暂不可用 | 事务失败 `DB_WRITE_FAILED`；同步记录写入也可能失败，计入 `failed` |
| Worker 中途退出/重启 | 事务原子回滚或完成；重启启动补扫恢复 |
| 文件突然消失 | 记录 `MISSING`；**不触发撤回** |
| 单文件错误 | 隔离处理，其他合法文件继续 |

## 6. 本地运行与排障

```bash
pnpm --filter @somewhere/api build

# 一次性同步（使用当前 DATABASE_URL 与配置目录）
pnpm --filter @somewhere/api literature:sync

# 指定目录
pnpm --filter @somewhere/api literature:sync -- \
  --library-dir=/absolute/path/to/content/literature

# Worker（启动补扫 + UTC 00/30）
pnpm --filter @somewhere/api worker
```

日志：`literature_sync` 结构化事件，只包含计数与错误码，不含正文、权利证据或绝对文件内容。

排障顺序：

1. 看 `literature_sync_records` 最近记录的状态与 `detail`；
2. 检查 `LITERATURE_LIBRARY_DIR`、`approved/`、`approvals.json` 是否存在且不是符号链接；
3. 用 `shasum -a 256 approved/<workId>.md` 对照审批清单的 `versionSha256`；
4. 检查 rights 证据的 `workId`、`versionSha256`、`scope`、有效期；
5. 重新运行 `literature:sync`，确认 `synced/unchanged/rejected` 计数。

## 7. 测试与证据（2026-11-11）

- 单元 8 例：UTC 00/30 计算、启动立即扫描、扫描中不重叠、stop 清理、审批清单并发替换保护。
- 集成 12 例：合法导入、幂等、正文改动未重批、单文件隔离、清单/目录缺失不撤回、文件缺失 `MISSING`、授权过期/缺失、符号链接、数据库失败、中断恢复、期刊不被重选、日志不含正文。
- 手工证据：一条原创测试 Markdown 通过 `literature:sync` 导入测试库，版本、公开资格、审批与 `SYNCED` 记录见 `artifacts/verification/TASK-LIT-04-db-evidence.json`。

## 8. 非目标

每日轮换、文学首页、外部网站抓取、自动版权判断、分布式锁/队列、修改明信片投递 Worker 的业务规则。

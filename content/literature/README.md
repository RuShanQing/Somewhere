# 世界来信 · 本地文学目录

这个目录是「世界来信」的本地材料区。**整理器不是审批工具，也不是发布工具。**

## 目录边界

| 目录 / 文件 | 谁可以写 | 说明 |
|---|---|---|
| `incoming/` | 维护者 | 原始材料（TXT / HTML / EPUB）与整理清单 |
| `review/` | 整理器 | 候选稿、来源记录、书目草案、AI 建议导读；全部待人工核验 |
| `approved/` | 仅维护者 | 正式批准内容；整理器不得写入 |
| `rights/` | 仅维护者 | 版权证据；整理器不得写入 |
| `approvals.json` | 仅维护者 | 审批清单；整理器不得写入 |

整理器不连接数据库、不调用审批命令、不访问网络。

## 示例文件

`incoming/example.txt` 与 `incoming/example.manifest.json` 是**虚构的测试材料**，不是真实文学作品，也不代表任何授权。

```bash
pnpm --filter @somewhere/api build
pnpm --filter @somewhere/api literature:curate -- \
  --root content/literature \
  --manifest content/literature/incoming/example.manifest.json
```

输出只出现在 `content/literature/review/`：

- `<workId>.candidate.md`：候选 Markdown（仅在元数据完整时生成）
- `<workId>.source.json`：来源记录与提取报告
- `<workId>.bibliography.md`：缺字段时的书目草案（不含正文）
- `<workId>.intro-suggestion.md`：AI 建议导读（永不并入正文）

完整说明见 `tasks/archive/literature-curator.md`。

## 正式审批（仅人类维护者）

整理器生成的候选稿在 `review/`，**不会自动进入公开链路**。正式批准必须由人类维护者执行：

```bash
pnpm --filter @somewhere/api literature:check -- \
  --root content/literature --work-id example-window-at-dusk

pnpm --filter @somewhere/api literature:approve -- \
  --root content/literature --work-id example-window-at-dusk \
  --by "维护者姓名" --confirm
```

批准前必须在 `rights/<workId>/<sha256>/` 放入原文/译文的私有证据；批准会写入 `approved/`、`approvals.json` 与数据库公开资格。撤回使用 `literature:withdraw`，必须先通过数据库阻断公开读取。

AI 不得执行 `approve` / `withdraw`；操作说明与故障恢复见 `tasks/archive/literature-approval.md`。

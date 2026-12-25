# 世界来信 · 本地候选整理器（TASK-LIT-SRC · 已归档废弃）

> **历史归档说明（2026-12-24）**：本文件记录的本地候选整理器 CLI 与目录流程已随 `ROLES-P0-11`（`A-04` 36 篇公有领域声明式种子库）与 `GOV-P2-01` 移除，现行规则见 `specs/17-world-literature.md` §4.6。

> 整理器只做资料准备：读取维护者提供的本地材料，生成 `review/` 下的候选 Markdown 与来源记录。
> 它**不批准、不发布、不写数据库、不访问网络**，也不修改 `approved/`、`rights/` 与 `approvals.json`。

## 1. 命令

```bash
# 先生成 API 构建（CLI 运行 dist）
pnpm --filter @somewhere/api build

# 导入一批材料
pnpm --filter @somewhere/api literature:curate -- \
  --root content/literature \
  --manifest content/literature/incoming/example.manifest.json

# 把候选稿与原始材料做段落对照；被手改会报告 candidateModified
pnpm --filter @somewhere/api literature:curate:verify -- \
  --root content/literature \
  --work-id example-window-at-dusk
```

退出码：`0` 全部成功；`1` 有失败或重复；`2` 参数错误。标准输出是 JSON 摘要，不包含正文。

## 2. 目录与写入权限

| 路径 | 读写 | 说明 |
|---|---|---|
| `incoming/` | 只读 | 原始材料与清单 |
| `review/` | **唯一可写** | 候选稿、来源记录、书目草案、AI 建议 |
| `approved/` | 禁止 | 正式批准内容 |
| `rights/` | 禁止 | 版权证据 |
| `approvals.json` | 禁止 | 审批清单 |
| 数据库 | 禁止 | 整理器不导入 Prisma |

所有输入路径必须位于 `--root` 内，输出路径必须位于 `--root/review/`；越界直接失败。

## 3. 支持格式

### TXT

- 严格解码：UTF-8、UTF-8 BOM、UTF-16LE/BE BOM；其他编码直接失败，不用替换字符吞内容。
- 保留空行段落与诗歌换行；仅把 CRLF 归一为 LF、去掉行尾空白与首尾空行。
- 正文上限沿用 TASK-LIT-01 的 50 000 字符；长书请用 `excerpt` 截取。

### HTML

- 支持：`h1`–`h3` → `##` 标题、`p/div/section/article/blockquote/li` 等块级段落、`<br>` 换行、常见命名实体与数字实体。
- 移除：注释、`doctype`、`script/style/template/head`。
- **直接失败**：`<pre>`、`<table>`、未闭合标签、非法数字实体、空正文。
- 已知限制：HTML 行首缩进会被折叠（HTML 本身不保留排版空白）；需要保留空白时请用 TXT。

### EPUB

- 读取 `META-INF/container.xml` → OPF → 按 `spine` 顺序拼接 XHTML。
- ZIP 支持 stored / deflate；**拒绝对 ZIP64、加密条目、未知压缩方法**。
- 章节缺失、spine 引用未知条目、单章解析失败 → 整体失败，不跳过。
- 空章节会记录 `issues` 并继续；全部章节为空 → 失败。
- 不处理 DRM；受 DRM 保护的 EPUB 会失败。

## 4. 清单格式

```json
{
  "schemaVersion": 1,
  "items": [
    {
      "workId": "example-window-at-dusk",
      "input": "incoming/example.txt",
      "format": "TXT",
      "textRole": "ORIGINAL",
      "excerpt": { "startMarker": "第一节", "endMarker": "第二节" },
      "metadata": {
        "title": "黄昏的窗（示例）",
        "author": "示例写作者（虚构）",
        "originalTitle": "A Window at Dusk",
        "originalLanguage": "zh-Hans",
        "displayLanguage": "zh-Hans",
        "form": "essay",
        "mood": "ordinary-days",
        "sourceEdition": "示例选集 2003",
        "summary": "一句话简介",
        "translator": "译者（仅记录在来源记录中）"
      },
      "source": {
        "sourceUrl": "https://example.test/text",
        "retrievedAt": "2026-11-10T00:00:00.000Z",
        "bibliographicEdition": "示例出版社 2003 年版",
        "publisher": "示例出版社",
        "year": 2003,
        "note": "维护者补充说明"
      },
      "aiIntroSuggestion": "可选：AI 建议导读，单独成文件"
    }
  ]
}
```

- `format`：`TXT | HTML | EPUB`；`textRole`：`ORIGINAL | TRANSLATION`。
- `source.retrievedAt` 必须是 UTC ISO 8601；`sourceUrl` 只允许 `https`。
- `excerpt` 起止标记必须在正文中各出现一次，否则失败。
- 未知字段一律拒绝（避免把业务字段混进清单）。
- `workId` 可省略：优先用标题的 ASCII slug，其次文件名；都不可用时用 `work-<sha256 前 12 位>`。

## 5. 输出

| 文件 | 何时生成 | 内容 |
|---|---|---|
| `review/<workId>.candidate.md` | 元数据完整且正文可解析 | 符合 TASK-LIT-01 Schema 的候选稿 |
| `review/<workId>.source.json` | 每次运行 | 输入哈希、来源信息、字段来源、提取报告、心境建议、重复报告 |
| `review/<workId>.bibliography.md` | 缺少标题/语言/文体/心境 | 仅书目信息，**不含正文** |
| `review/<workId>.intro-suggestion.md` | 清单提供 `aiIntroSuggestion` | AI 建议导读，永不并入候选正文 |

### 字段来源

每个字段记录 `origin`：

- `MANIFEST`：维护者在清单中提供（唯一可以进入候选稿的来源）。
- `DOCUMENT`：从材料中的 `##` 标题提取（仅标题）。
- `PENDING`：未知；作者显示为 `待人工核验`，其余保持 `null` 或阻止生成候选。

心境只做**建议**：`moodSuggestions` 最多 3 条，全部 `verified: false`；候选稿中的 `mood` 必须来自清单。

## 6. 重复检测

- 同 `workId` + 同文件哈希：`UNCHANGED`，不覆盖。
- 同 `workId` + 不同哈希：`DUPLICATE`，拒绝写入（避免覆盖已有候选）。
- 不同 `workId` + 同文件哈希：`DUPLICATE`，拒绝写入。
- 同标题 + 同作者（非“待人工核验”）：仅报告 `SAME_TITLE_AND_AUTHOR`，不阻断。

## 7. 示例输出

候选 Markdown（由 `content/literature/incoming/example.*` 生成）：

```markdown
---
schemaVersion: 1
workId: example-window-at-dusk
title: 黄昏的窗（示例）
author: 示例写作者（虚构）
originalLanguage: zh-Hans
displayLanguage: zh-Hans
form: essay
mood: ordinary-days
summary: 虚构示例，仅用于演示候选稿格式。
---

窗边的灯在傍晚亮起。

风从走廊尽头吹过来，带着一点雨的味道。
```

来源记录（节选，完整结构见 `source-types.ts`）：

```json
{
  "curatorSchemaVersion": 1,
  "workId": "example-window-at-dusk",
  "input": {
    "path": "incoming/example.txt",
    "format": "TXT",
    "textRole": "ORIGINAL",
    "byteLength": 90,
    "fileSha256": "619bb788875936c36bbc1739faf6c829be178dc5ecad83ed98304e034b59b99c",
    "excerpt": null
  },
  "source": {
    "sourceUrl": null,
    "retrievedAt": "2026-11-10T00:00:00.000Z",
    "bibliographicEdition": "示例材料，未出版"
  },
  "metadata": {
    "author": { "value": "示例写作者（虚构）", "origin": "MANIFEST" },
    "translator": { "value": null, "origin": "PENDING" },
    "form": { "value": "ESSAY", "origin": "MANIFEST" }
  },
  "extraction": { "status": "EXTRACTED", "chapters": 1, "paragraphs": 2, "lines": 3 },
  "moodSuggestions": [
    { "mood": "SEASONS_AND_WEATHER", "label": "四季与天气", "evidence": "雨", "verified": false }
  ],
  "candidate": { "path": "review/example-window-at-dusk.candidate.md" }
}
```

## 8. 对照校验

`--verify` 会重新读取原始材料、应用同一节选边界，并与候选稿正文做段落级比较：

- 逐段比较，忽略行首尾空白与连续空行；
- 最多报告 5 处差异，只输出 60 字摘要；
- 候选文件被手改时报告 `candidateModified: true`；
- 不匹配或手改都会返回退出码 1。

## 9. 已知限制（需要人工处理）

1. **译文署名**：TASK-LIT-01 的 Front Matter 没有译者字段，译者只记录在来源记录中；正式展示译者需要后续 Schema 决策。
2. **HTML 结构**：`<pre>`、`<table>` 会失败而不是近似转换；多栏/脚注结构暂不支持。
3. **EPUB**：不支持 ZIP64、DRM、非 XHTML spine 项（会记录 `SOURCE_SPINE_NON_TEXT`）。
4. **编码**：不自动猜测 GBK/Big5；请先转成 UTF-8。
5. **长篇**：超过 50 000 字符必须使用 `excerpt`。
6. **无法核验的字段**：不会从模型记忆补齐作者、译者、书目版本或正文。

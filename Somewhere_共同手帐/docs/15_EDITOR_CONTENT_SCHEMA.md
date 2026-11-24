# 15 · V17 Tiptap 内容 JSON 协议（原创书页、音频卡、隐藏附页）

**状态**：设计协议；实际 `schemaVersion` 由 Codex 对照仓库已有内容协议评审后确定。本文件以示例 `schemaVersion: 2` 表示相对原文包含 `songCard` 的旧语义的升级，**不是宣布生产数据库已迁移至 2**。

## 1. 基本规则

- 每条 `DIARY | NOTE | ECHO` 正文为受约束 `doc` JSON；`kind`、`authorId`、`parentEntryId`、`eventDate`、`revision`、`placedAt`、`orderKey` 属于**Entry/Placement 元数据**，不藏在 `doc` 根节点。
- 正文以标准可选择的 DOM/文字为主，纸张主题、章节和书封作为独立装帧属性（LOCKED 后不可修改）。
- 新创作只允许白名单节点/marks；后端逐节点验证深度、字段、大小、有效媒体关联和作者权限。
- 私有对象存储 URL、上传凭证、`blob:`、`data:`、JS、任意 HTML/iframe 不允许持久化在正文 JSON。
- `surpriseRef` 只保存安全引用 ID 与无害属性；秘密正文在独立受保护对象中，未解锁时普通 Entry/GetRevisions 不得返回秘密。

## 2. 标准文本与装饰节点

| 节点或 mark | 规则 |
|---|---|
| `doc`,`paragraph`,`text`,`hardBreak` | 必须支持，光标/输入法/复制正常 |
| `heading` | 仅 `level=1/2/3` |
| `blockquote`,`bulletList`,`orderedList`,`listItem` | 受约束列表与引用，不允许任意 HTML |
| `horizontalRule` | 安全分割线 |
| `bold`,`italic`,`strike`,`link` | link 仅白名单协议/合理长度/安全目标 |
| `decoration`（可选） | 轻装饰纸签、邮戳、贴纸，预设 ID/位置枚举，不允许任意 CSS/JS |

`paperTheme`、书名、题词、封面、Chapter.label 推荐存独立 Volume/Chapter 元数据，不作为每篇内容的任意编辑节点。

## 3. 媒体节点

### 3.1 `imageCard`

```json
{"type":"imageCard","attrs":{"assetId":"ast_img_123","alt":"海边的灯塔","displayWidth":"wide"}}
```

`displayWidth=normal|wide`；真正的优化图和缩略图仅经当前安全上下文授权读取。画作可按图片素材处理，是否内建画板在后续阶段评审。

### 3.2 `audioCard`（V17 正式音频节点）

```json
{"type":"audioCard","attrs":{"assetId":"ast_audio_123","caption":"雨天的声音","displayDurationSeconds":42}}
```

- 组件允许**上传现有音频文件**或**直接通过浏览器麦克风录音**；两者最终都使用同一安全 AUDIO 资产。
- `displayDurationSeconds` 仅用于可选展示，不能作为合法时长、权限或配额的判断依据；以 Worker 真实探测结果为准。
- 不存作者、歌曲标题、音乐平台链接、自动播放标志、长效媒体 URL；`caption` 是用户自定义的语音说明，不是必填歌名。
- 麦克风被拒绝或浏览器不兼容时提供音频文件上传；草稿上传进度属于 UI 状态，不应假作已发布 READY。
- 本轮沿用原稿单段 ≤300 秒的验证基线，真实上限/浏览器格式必须由产品/部署配置核实。

### 3.3 `videoCard`（预留后续阶段）

```json
{"type":"videoCard","attrs":{"assetId":"ast_video_123","caption":"晚霞","aspectRatio":"16:9"}}
```

视频时长 ≤180 秒为原文基线，原片尺寸/转码参数待定。不能公开海报或强制自动播放。

### 3.4 `songCard`（旧版兼容策略）

原稿的 `songCard { title, provider, href }` **不再用于新书页创建**。不可把新音频节点简化为外部链接，也不能在用户未授权情况下把旧外链内容自动下载存成本地音频。

如果真实仓库有既有 `songCard` 数据，必须通过受控迁移、只读 legacy renderer 或明显的兼容占位安全展示，保留原始 JSON 的可追溯性；不允许新 API 用任意旧节点绕过白名单。

## 4. 隐藏附页 `surpriseRef`

```json
{"type":"surpriseRef","attrs":{"surpriseId":"sup_123","style":"ENVELOPE","genericLabel":"一份留给未来的心意","showUnlockDate":false}}
```

attrs 白名单只有 `surpriseId/style/genericLabel/showUnlockDate`；`payload`、`content`、`secretText`、真实媒体文件名、poster URL、signed URL、秘密编辑状态不可出现。普通 Entry 含它只意味着有一个安全引用，**不能通过隐藏 DOM 代替后端时间锁**。

秘密 payload 使用独立 `Surprise.payloadJson`，内部可有 `audioCard`，但其 MediaUse 绑定 SURPRISE 而非普通 ENTRY；同一 asset 不得通过换上下文达到提前播放。第一版不允许嵌套 Surprise。

## 5. 可用的 V17 正文完整样例（NOTE + AUDIO + SURPRISE）

以下 JSON 是**被 JSON 解析器接受**的 `content` 样例，不包含真实存储 URL 或秘密正文：

```json
{
  "type": "doc",
  "content": [
    {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"一张留笺"}]},
    {"type":"paragraph","content":[{"type":"text","text":"今天路过旧书店，录下窗外的雨声。"}]},
    {"type":"audioCard","attrs":{"assetId":"ast_audio_123","caption":"雨声","displayDurationSeconds":42}},
    {"type":"surpriseRef","attrs":{"surpriseId":"sup_123","style":"FOLD","genericLabel":"以后再打开","showUnlockDate":false}}
  ]
}
```

相应 Entry 元数据示意：

```json
{"kind":"NOTE","state":"PUBLISHED","eventDate":"2026-10-02","publishedAtUtc":"2026-11-08T10:00:00Z","placedAtUtc":"2026-11-08T10:00:00Z","orderKey":"pk_001","schemaVersion":2}
```

`eventDate` 可以比 placedAt 早，但不改变章节、顺序和书册年份；`schemaVersion` 仅是版本示例。ECHO 采用相同 schema，但 Entry 的 `kind=ECHO` 和 `parentEntryId` 不改变它的正式排序。

## 6. 服务端验证矩阵

| 检查 | 必需结果 |
|---|---|
| 根/节点/marks/attrs 白名单 | 未知节点与敏感属性一律拒绝新写入 |
| 媒体资产 | assetId 必须同书房，READY，并通过精确 Entry/Surprise MediaUse 授权 |
| 秘密引用 | Surprise 必须绑定同一作者/Entry，不把 payload 存普通 JSON |
| 年度阶段 | 只有书房 ACTIVE+年册 OPEN/GRACE 可普通修改/发布/添加媒体 |
| 作者身份 | 仅从会话得到，不允许正文自造作者或 `placedAt` |
| 撤回内容 | WITHDRAWN 的修订历史、缩略图与媒体仍然不得越权读 |
| 兼容读取 | 已有合法旧数据不得静默丢失，迁移可回滚 |

## 7. 迁移与 fixtures

先扫描实际仓库是否已有编辑器及旧 JSON。如果不存在任何 `songCard` 生产数据，则不必发明一项虚假的大迁移；如果存在，先保存真实 fixture 和兼容审计报告，按用户批准阶段迁移。更新 `16_TRACEABILITY_FIXTURES.md` 与 `09_QA_ACCEPTANCE.md`，用 `NOTE/ECHO/audioCard` 取代旧 `LETTER/REPLY/songCard` 新创作样例。

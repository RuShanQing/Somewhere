# 世界来信 · 公开查询 API（TASK-LIT-03）

> 匿名只读；不包含每日推荐、月历、Web 页面或任何写接口。

## 1. 路由清单

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/literature` | 已发布作品档案，支持文体、心境筛选与游标分页 |
| GET | `/api/v1/literature/{workId}` | 公开作品详情（当前有效公开版本） |

没有 `/api/v1/literature/{versionId}`、没有历史版本参数、没有写接口。未知查询参数不会改变读取结果（详情只按 `workId` 查当前公开资格）。

## 2. 查询参数

| 参数 | 取值 | 说明 |
|---|---|---|
| `form` | `essay` / `poem` / `letter` / `excerpt`（也接受大写机器值） | 文体 |
| `mood` | 8 个 kebab-case 心境（也接受大写机器值），如 `ordinary-days` | 心境 |
| `cursor` | 上一页的 `nextCursor` | 稳定游标；非法返回 422 |
| `limit` | 1–50，默认 12 | 每页数量 |

排序固定为 `grantedAt DESC, versionId DESC`，游标由 `(grantedAt, versionId)` 组成，翻页不会重复。

## 3. 响应

列表：

```json
{
  "items": [
    {
      "workId": "example-window-at-dusk",
      "versionId": "3fba1c0f-6a3e-4a0f-9f3d-0f3d7f2f9a11",
      "title": "黄昏的窗",
      "authorName": "作者",
      "form": "ESSAY",
      "mood": "ORDINARY_DAYS",
      "displayLanguage": "zh-Hans",
      "sourceEdition": "示例版本"
    }
  ],
  "nextCursor": null
}
```

详情额外包含 `originalTitle`、`originalLanguage`、`bodyMarkdown`、`publishedAt`。

永久不返回：`approvals.json` 内容、`approvedBy`、证据路径与内容、绝对路径、未公开正文、历史版本、内部错误堆栈。列表查询在 SQL 层就不选择正文。

## 4. 公开判定

唯一谓词在 `modules/literature/domain/literature-visibility.ts`：

- `literary_public_grants.revokedAt IS NULL`
- 且 `expiresAt IS NULL OR expiresAt > now`

只有具备有效公开资格的版本可读；`workId` 与 `versionId` 分开：URL 只用 `workId`，`versionId` 只作为响应中的不可变标识。

| 状态 | 行为 |
|---|---|
| 已发布且资格有效 | 200 |
| 未批准 / 未发布（无公开资格） | 404 |
| 已撤回（`revokedAt`） | 404 |
| 授权失效（`expiresAt` 已过） | 404 |
| 不存在 | 404 |

统一使用 `RESOURCE_NOT_ACCESSIBLE`，不区分“存在但不可读”，避免枚举。

## 5. 缓存与撤回

- 两个端点都返回 `Cache-Control: no-store, max-age=0`。
- 服务端不做响应缓存、不生成 ETag/304，也不依赖 CDN 配置；每次请求直接查询数据库。
- 撤回在数据库事务中写 `revokedAt`；下一次请求立即走不到公开资格，返回 404。
- 因此“旧缓存继续分发旧正文”的窗口为 0；宁可牺牲命中率，也不牺牲撤回即时性。

如果未来引入缓存，必须满足：撤回事务提交后主动失效对应 key，且无法失效时不得缓存正文。当前 V1.0 不启用缓存。

## 6. 正文安全

- 批准链路已拒绝原始 HTML（`parseLiteratureDocument`）。
- 读取侧再做一次兜底：正文含 HTML 标签或 NUL 时，该作品详情返回 404，不返回可疑正文。
- API 返回 Markdown 文本；渲染方必须按纯文本 + 受限 Markdown 处理，不得直接注入 HTML。

## 7. 测试

- 单元：游标往返/非法输入、公开资格过滤器、正文安全兜底。
- 集成 10 例：已发布可读、未发布/无资格、撤回、授权失效、不存在、历史版本参数、筛选、分页、列表字段边界、危险 HTML、撤回后立即 404、匿名与带 Cookie 同形。
- 契约：58 条路径；卡片禁止正文/审批字段；详情必须含 `bodyMarkdown` 且禁止审批/路径/证据字段；客户端逐字节一致。

## 8. 非目标

每日推荐、完整月历、档案分页以外的聚合、Web 页面、文学社交行为、Story 可见性策略修改、读取私人内容。

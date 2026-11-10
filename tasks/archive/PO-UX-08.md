# 当前开发任务 · PO-UX-08

状态：**DONE · PASS**（等待用户确认）

任务名称：**重构明信片写信页**

任务类型：P1 页面重构

变更授权：用户 2026-11-09 指定；PO-UX-07 归档到 `tasks/archive/PO-UX-07.md`。

## 1. 目标

现代编辑器 + 复古明信片预览的双栏写信页，复用全部既有规则：

```text
左侧：收件人 → 正文 → 字数 → 保存草稿 / 寄出
右侧：明信片预览（同一份 body）
寄出：确认区（收件人 / 目的地 / 预计送达说明 / 不可撤回）
```

## 2. 交付

| 类型 | 文件 | 说明 |
|---|---|---|
| 修改 | `features/post-office/views/ComposeView.vue` | 双栏布局、确认区摘要、角色解析、预览接入 |
| 新增 | `features/post-office/components/ComposePreview.vue` | 只接收同一个 body，不复制、不截断 |
| 新增 | `apps/web/tests/compose-view.spec.ts` | 5 个组件用例（mock API） |
| 同步 | `docs/design-post-office.md`（§12.5）、`docs/testing.md`（§34）、`specs/04-post-office.md` | 文档同步 |

未改：API/DTO、数据库、路由、投递算法、详情页、全站导航。

## 3. 关键实现

| 要求 | 实现 |
|---|---|
| 复用草稿 API | 仍用 `postcardDraft/create/update/send`，无新接口 |
| 收件人解析 | 仍用 `api.postcardRecipients(passageId?)`；无改选 |
| passageId | 路由 query、草稿、回信目标三处来源保持原逻辑，创建后不可改绑 |
| replyToPostcardId | 仍先取详情并校验 `canReply` |
| 服务端上下文 | 共途 / 回信时 `recipientId` 由服务端返回列表决定，select 禁用 |
| 双栏 | ≥1200px 编辑在左、预览在右；以下单栏 |
| 预览不复制正文 | `ComposePreview` 只接收同一个 `body`，页面只有一个 textarea |
| 字数与上限 | `countPostcardCharacters(body.trim())` + `n / 2000` + 超限禁用 |
| 保存 / 寄出分离 | 草稿按钮只走草稿 API；寄出先进入确认区 |
| 发送前摘要 | 收件人、目的地、预计送达说明、不可撤回文案 |
| 防重复 | `isSending` 同步置位 + `Idempotency-Key` |
| 不新增业务 | 无模板、标题、多媒体字段 |

## 4. 验收与证据

| 验收项 | 证据 | 结果 |
|---|---|---|
| 三种入口 | E2E：`postcards.spec`（普通）、`passages.spec`（共途）、`reply.spec`（回信） | PASS |
| 收件人权限 | 共途选择框禁用、由服务端返回；回信校验 `canReply`；E2E 通过 | PASS |
| 预览一致 | 单测：预览文本 === textarea 文本；只有 1 个 textarea | PASS |
| 重复发送阻止 | 单测：连续两次点击确认，create/send 各 1 次 | PASS |
| API 契约 | `pnpm test:contract` PASS | PASS |
| 全量门禁 | `pnpm verify` **11/11 PASS**（E2E 39/39） | PASS |

## 5. 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web test:unit` | PASS：20 文件 / **140 用例**（新增 5） |
| `pnpm --filter @somewhere/web typecheck` / `pnpm lint` | PASS |
| `pnpm check:web-css` | PASS |
| `pnpm check:web-bundle` | PASS：CSS 42.9 / 48 KB |
| 相关 E2E（普通/共途/回信/受限/在途） | PASS：7/7 |
| `pnpm verify` | **11/11 PASS**，证据 `artifacts/verification/TASK-000/verify/2026-11-09T10-30-36-040Z` |

视觉：1440 双栏（编辑 + 预览）与 390 单栏均正常，无横向溢出；普通与共途两种模式截图在 `artifacts/verification/TASK-000/e2e/compose-*.png`。

## 6. 风险与遗留

1. 寄出前的精确送达时间无法展示：API 在发送时才计算 `deliverAt`，确认区展示策略说明（同城最快 12 小时、最远约 5 天），不伪造前端计算值。
2. 预览对读屏隐藏，正文以 textarea 为唯一来源；视觉上预览会随正文变长。
3. `PostcardSurface.vue` / `RouteTrack.vue` 仍无引用，等待归档决定。
4. 写信页未纳入视觉基线。

## 7. 下一步

等待确认。确认后再执行下一个任务。

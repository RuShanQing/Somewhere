# 世界来信 · 确定性每日轮换与文学日历（TASK-LIT-05）

> 期刊只由 Worker 生成一次；公开 API 只读。刷新、重启、同步新增作品都不会重新洗牌。

## 1. 日期与唯一性

- 期刊日期 = UTC 自然日（`00:00:00.000Z`），数据库 `literary_daily_issues.issue_date` 唯一。
- 每个日期最多一条期刊记录；修订只追加到 `literary_daily_issue_revisions`。
- 期刊引用不可变 `literary_versions.id`，不保存正文副本。
- Worker 只在“当前 UTC 日期”调用 ensure；不会为停机期间遗漏的日期补造期刊。
- 当前日期没有作品时返回 `EMPTY`，不伪造历史。

## 2. 候选资格（硬约束，永不 relax）

一个版本必须同时满足：

1. 存在未撤销、未过期的 `literary_public_grants`；
2. 审批条目完整：`ORIGINAL_TEXT` / `TRANSLATION` 按语言要求齐全，未撤回、未过期；
3. Markdown 正文非空且无原始 HTML（读取侧安全兜底）；
4. 同一作品只保留一个候选（最新公开资格对应的版本）；
5. 没有撤回记录把该版本排除。

公开资格、审批或有效期任一不满足，作品直接不在候选池；不会因为候选不足而放宽。

## 3. 确定性排序

固定顺序：

1. 从未入选的作品优先；
2. 其余按最近入选日期升序（最久未推荐优先）；
3. 候选充足时，避开最近三期同作者；
4. 候选充足时，优先选择最近三期未出现的文体；
5. 仍相同则按 `workId` 字典序。

软约束（重复冷却、作者、文体）只在仍有候选时生效。冷却默认 **30 天**，配置项：

```bash
LITERATURE_ROTATION_COOLDOWN_DAYS=30
```

冷却窗口只影响“优先”，不会把候选池清空；候选不足时自动放宽。

## 4. 生成与幂等

- `LiteratureRotationService.ensureCurrentIssue(now)` 是唯一写入口，由 Worker 在启动与每次半小时同步后调用。
- 已存在有效期刊时返回 `UNCHANGED`，不新增修订。
- 并发调用依赖 `issue_date` 唯一约束与事务；后到者回读同一期刊。
- 同日期新增作品、Worker 重启、页面刷新都不会重选。
- 历史日期不会被新算法重排；历史期刊只读。

## 5. 撤回与替补

1. 当前期刊版本被撤回/失权/过期后，公开详情立即 404（公开资格谓词无需等待 Worker）。
2. Worker 下一次 ensure 会尝试替补：
   - 有合法替补：追加 `REPLACE` 修订，更新 `current_revision_id`；
   - 无替补：追加一次 `WITHDRAW` 修订（`version_id = NULL`），期刊状态变为 `UNAVAILABLE`。
3. 修订只追加，旧 `SELECT` 保留，可用于审计。
4. 历史期刊不做替补或重排；当前修订失效时仅返回 `UNAVAILABLE`。
5. 替补仍须通过完整公开资格与版权有效期校验。

## 6. 公开 API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/literature/issues/current` | 当前 UTC 日期期刊 |
| GET | `/api/v1/literature/issues/recent?limit=7` | 最近期刊（1–30） |
| GET | `/api/v1/literature/issues/calendar?month=YYYY-MM` | 指定月份日历 |
| GET | `/api/v1/literature/issues/:date` | 指定历史日期（YYYY-MM-DD） |

状态：

- `PUBLISHED`：当前修订指向有效公开版本；
- `UNAVAILABLE`：期刊存在，但当前版本不可公开且无替补；
- `EMPTY`：该日期没有期刊记录；
- `FUTURE`：仅日历使用，未来日期。

规则：

- 所有响应 `Cache-Control: no-store`；服务端不缓存。
- 未来日期直接 404；日历对未来日期返回 `FUTURE`。
- 任何期刊响应都不含 `bodyMarkdown`；正文只能通过 `/literature/{workId}` 获取，并受公开资格约束。
- 日期/月格式非法返回 422。

## 7. Worker 集成

半点半调度每次执行：

1. 增量同步 `approved/*.md`；
2. 调用 `ensureCurrentIssue`。

同步失败不会阻止轮换尝试；轮换失败单独记录 `literature_rotation_failed`。日志只包含 `issueDate / status / action`，不含正文。

## 8. 测试与证据（2026-11-11）

- 单元 10 例：UTC 23:59:59/00:00:00、非法日期/月份、闰月天数、从未入选/最久未选/作者/文体/稳定排序/候选不足放宽。
- 集成 19 例：首次生成、重复不洗牌、同日新增作品、Worker 重启、单作品、全部入选、作者/文体多样性、撤回替补、无替补、授权过期、多日停机、未来日期、版本更新不变、历史不重排、跨日边界、同日并发、API 字段边界与状态、多版本去重。
- 契约：62 条路径，期刊/日历 DTO 禁止正文与内部审批字段；客户端逐字节一致。
- 证据：`artifacts/verification/TASK-LIT-05/`。

## 9. 非目标

用户画像推荐、阅读量/点赞排行、签到奖励、前端随机选稿、修改人工审批规则、文学日历页面。

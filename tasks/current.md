# 当前开发任务 · TASK-025

状态：**DONE（TASK-025 已完成并通过门禁，等待下一任务指令）**

任务名称：**SAFETY-11 切片：私人明信片举报、证据快照与受限处置**

任务类型：P0 安全

优先级：P0

变更授权：用户于 2026-11-05 明确确认 6 项设计决策后授权本任务；TASK-024 已归档到 `tasks/archive/TASK-024.md`。

## 1. 背景与目标

公开故事举报（TASK-018）已经闭环，但私人明信片没有任何举报入口；同时 `PostcardStatus.RESTRICTED` 只有枚举与读取拒绝，**没有写入口**，平台无法处置真正的骚扰内容。

本任务只做这一条链路：

```text
收件人打开已送达的明信片 → 举报（原因 + 可选说明）
→ 同事务冻结「正文前 300 字 + 白名单元数据」为证据（30 天）
→ MODERATOR/ADMIN 在举报台单条打开证据（写审计）
→ 裁决 DISMISS 或 RESTRICT_POSTCARD
→ 明信片置为 RESTRICTED：双方都读不到正文
→ 发件人收到一条匿名通知（不含举报人、原因、正文）
```

## 2. 已确认决策（2026-11-05，用户逐项确认）

| 编号 | 决策 | 结论 |
|---|---|---|
| R25-D1 | 举报人范围 | **只允许收件人**；发件人、第三人、在途、已受限一律 404 |
| R25-D2 | 证据范围 | **正文前 300 个 Unicode 字符** + 白名单元数据（寄出/送达时间、是否共途、举报前是否已封锁） |
| R25-D3 | 证据有效期 | **30 天**；过期返回 410 `EVIDENCE_EXPIRED`，不再返回片段，审计与行保留 |
| R25-D4 | 证据权限 | **MODERATOR 与 ADMIN 都可**读取与裁决；每次读取写 `evidence_access_log` |
| R25-D5 | 裁决动作 | **只做 `RESTRICT_POSTCARD`**（另有 `DISMISS`）；不做日记页、申诉、附件 |
| R25-D6 | 通知 | **通知被举报人（发件人）**：`POSTCARD_RESTRICTED`，只指向明信片 ID，不含举报人与原因；举报人不通知 |

## 3. 与既有规范的关系

| 来源 | 要求 | 本任务处理 |
|---|---|---|
| `AGENTS.md` §4 不变量 11 | 后台角色不得直通私人内容 | 证据只来自举报时冻结的 300 字，不提供列表/搜索/导出；每次读取审计 |
| `specs/12` SAFETY-02 | 私人明信片「举报后可进入安全处理流程」 | 实现该流程 |
| `specs/12` SAFETY-04 | `POST /moderation/targets/:id/restrict` 未实现 | 以举报裁决形式提供受限写入口，不新开裸端点 |
| `docs/architecture.md` §4 | 模块单向依赖，禁止 `Safety ⇄ Postcard` 循环 | 新增只依赖 Prisma 的 `PostcardSafetyModule` |
| `specs/13` NOTICE-03 | 通知最小化、事件去重 | `postcard_restricted:<postcardId>` 唯一键 |
| `specs/15` ROLE-04 | MODERATOR 不能读私人内容 | 例外只限「举报证据」，且受审计与时效约束 |

## 4. 功能范围

### 4.1 数据库（第 22、23 次迁移）

- `ReportTargetType` 增加 `POSTCARD`；`ReportResolution` 增加 `RESTRICT_POSTCARD`；`NotificationKind` 增加 `POSTCARD_RESTRICTED`。
- 新增 `report_evidence`（`report_id` 唯一、`excerpt` ≤300、`metadata` JSONB、`expires_at`、`first_viewed_at`、`view_count`）与 `evidence_access_log`（只追加）。
- 重建 `reports_status_resolution_check`，允许 `ACTIONED + RESTRICT_POSTCARD`。
- 无回填、无新表外其他结构变更。

### 4.2 后端

- `PostcardSafetyModule`：`findReportableForReceiver` / `findModerationTarget` / `restrictForModeration`，只依赖 Prisma。
- `ReportService.create`：`POSTCARD` 分支校验收件人、`DELIVERED`、已到点；举报与证据同事务；沿用 5 次/24h 限流、自举报与重复举报规则。
- `GET /moderation/reports/:id/evidence`：`MODERATOR` 可读，写审计并累加查看次数，过期 410。
- `POST /moderation/reports/:id/decision`：新增 `RESTRICT_POSTCARD`；工作人员是收发双方时 403；动作与目标类型不匹配 422。
- 通知：`NotificationWriter.createPostcardRestricted`，失败只记日志不影响裁决。

### 4.3 契约与 Web

- 路径数 54 → 55；`ReportPostcardDto` / `ReportEvidenceDto` 与客户端生成一致。
- 明信片详情：收件人可见「举报这张明信片」；受限后不再显示举报入口。
- 举报台：私人举报卡片显示状态与证据有效期；「查看证据（会记录）」展开 300 字与元数据；裁决按钮「限制这封信」。
- 通知文案「一张明信片因安全处理已受限」，点击进入该明信片详情。

## 5. 明确不做

- 双城日记、共途、个人记忆的举报 target；
- 举报申诉、附件、图片、自动审核、批量导出或全文检索；
- 向被举报人披露举报人、原因或证据内容；
- 恢复已受限内容、删除历史；
- 封锁后隐藏历史、`RESTRICT` 之外的用户级处置。

## 6. 工作拆分

- [x] `T25-01` 归档 TASK-024，确认 R25-D1～D6。
- [x] `T25-02` 数据模型、两次迁移与 Prisma Client。
- [x] `T25-03` 领域规则、证据仓储与 `PostcardSafetyModule`。
- [x] `T25-04` 举报创建、队列 DTO、证据读取与审计。
- [x] `T25-05` `RESTRICT_POSTCARD` 裁决与被举报人通知。
- [x] `T25-06` 契约、客户端与 Web 三处界面。
- [x] `T25-07` 单元 / 集成 / 契约 / E2E / Smoke 覆盖。
- [x] `T25-08` 全量 `pnpm verify`、故障注入、文档同步。

## 7. 验收条件

### AC-01 · 举报入口与权限

只有收件人可对已送达且已到点的明信片发起举报；发件人、第三人、在途、已受限、非法 UUID 统一 404；重复举报 409；自举报与说明非法返回 422；匿名 401。

### AC-02 · 证据最小化与时效

证据只含前 300 个 Unicode 字符与白名单字段，不含 email、发件人 ID、城市、会话；`expires_at = created_at + 30 天`；过期读取返回 410 且不含片段；每次读取写审计并累加次数。

### AC-03 · 受限处置

`RESTRICT_POSTCARD` 使 `postcards.status = RESTRICTED`，收发双方详情都返回 `body: null`；发件人收到一条 `POSTCARD_RESTRICTED`，举报人零条；重复裁决 409；工作人员是当事人时 403；动作与目标类型不匹配 422。

### AC-04 · 契约

路径数 55；`ReportTargetType` 含 `POSTCARD`、`ReportResolution` 含 `RESTRICT_POSTCARD`、`NotificationKind` 含 `POSTCARD_RESTRICTED`；证据 DTO 不含完整正文、发件人、email；生成客户端与 OpenAPI 一致。

### AC-05 · Web

收件人在明信片详情可提交举报并看到确认；受限后正文与举报入口都消失；举报台可打开证据并看到 300 字与元数据，可限制该信；发件人在通知中心看到文案并跳到受限详情。

### AC-06 · 回归与门禁

TASK-001～024 既有测试通过；`pnpm lint`、`typecheck`、`build`、`check:web-bundle`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行 exit 0。

### AC-07 · 文档

`specs/12` SAFETY-11、`specs/13` 通知类型、`specs/00-index`、`docs/architecture`、`docs/testing`、`README`、任务卡同步。

## 8. 执行记录

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-11-05（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 决策 | R25-D1～D6 全部按第 2 节执行；收件人-only、300 字、30 天、MODERATOR/ADMIN 可读并审计、只做 `RESTRICT_POSTCARD`、通知发件人 |
| 代码变更 | 第 22 次迁移（三个枚举值 + `report_evidence` + `evidence_access_log` + `EvidenceAccessAction`）与第 23 次迁移（重建 `reports_status_resolution_check`）；`safety/domain/report.ts` 证据规则；`ReportEvidenceRepository`；`postcard/safety/PostcardSafetyModule`（只依赖 Prisma，避免 `Safety ⇄ Postcard` 循环）；`ReportService` 举报/队列/证据/裁决；`GET /moderation/reports/{id}/evidence`；`NotificationWriter.createPostcardRestricted`；Web 明信片举报入口、举报台证据面板、通知文案与受限提示 |
| 新增 / 更新测试 | 后端单元 31 文件 / 199 用例（新增 1 文件 / 7 用例，更新 1 条旧断言）；Web 单元 16 文件 / 93 用例（新增 1 条断言）；集成 23 文件 / 229 用例（新增 1 文件 / 8 条）；契约 55 条路径（新增 1 条 + 三个枚举值）；Playwright 38 用例（新增 1 条）；Smoke 32 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm check:web-bundle`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后重跑目标用例 |
| 通过项 | 全部命令 exit 0；`pnpm verify` 10/10 PASS；证据 `artifacts/verification/TASK-025/verify/2026-11-05T05-20-47-922Z` |
| 未通过 / 阻塞 | 无最终阻塞。过程中修复：`reports` 检查约束不允许 `ACTIONED + RESTRICT_POSTCARD`（第 23 次迁移修正）；E2E 复用演示收件人会与既有用例抢注，改为共途方案 |
| 验收结论 | **DONE · PASS** |

### 8.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 举报入口与权限 | 集成：收件人 201；发件人/第三人/在途/已受限 404；重复 409；非法 targetType 与 UUID 422 | PASS |
| AC-02 证据最小化与时效 | 集成：excerpt 恰 300 code points 且为原文前缀；审计 2 行、viewCount 累加；过期 410 且无片段；单测覆盖代理对与白名单 | PASS |
| AC-03 受限处置 | 集成：`RESTRICTED` + 双方 `body:null`；发件人 1 条 `POSTCARD_RESTRICTED`、举报人 0 条；重复 409；当事人 403；动作不匹配 422 | PASS |
| AC-04 契约 | `pnpm test:contract`：55 条路径；三个枚举值；`ReportPostcardDto`/`ReportEvidenceDto` 字段白名单 | PASS |
| AC-05 Web | E2E：收件人举报 → 审核员看证据（300 字）→ 限制 → 发件人通知并看到「暂时受限」且无正文 | PASS |
| AC-06 回归与门禁 | 后端单元 199、Web 单元 93、集成 229、契约 55、E2E 38、Smoke 32；`pnpm verify` 10/10 PASS | PASS |
| AC-07 文档 | `specs/12` SAFETY-11、`specs/13` §9、`specs/00-index`、`docs/architecture` §13.26 与数据表、`docs/testing` §25、`README`、任务卡同步 | PASS |

补充说明：

- 故障注入：临时跳过 `restrictForModeration`，受限集成用例 1 条 FAIL、exit 1（`artifacts/verification/TASK-025/red/verify-failure-proof.log`）；恢复后 8/8 PASS。
- 已知偶发：`notifications.spec.ts` 的一条 TASK-019 用例在两次「异常中断后重跑」的全量会话中各失败一次（送达后同步窗口查不到刚写入的行）；隔离 3/3、随后两次全量 229/229 与最终 `pnpm verify` 均通过，未定位到产品缺陷，记为观察项。
- 一次 `test:e2e` 因环境卡顿耗时 1021s 失败（`postcards.spec.ts` 390px 用例超时），单独复跑 38/38 通过；最终门禁为 49.1s。
- 仍未实现：日记/共途/记忆举报、申诉、附件、证据导出、用户级 `RESTRICT`。

## 9. 下一步

等待新的任务指令。候选：共同手帐（P1）、日记/共途举报 target、用户级 `RESTRICT` 与通用安全处置。未经批准不自动进入下一任务。

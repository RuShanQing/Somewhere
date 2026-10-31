# 当前开发任务 · TASK-014

状态：**DONE（TASK-014 已完成并通过门禁，等待下一任务指令）**

任务名称：**PAS-01 + DIS-03 最小切片：共途邀请、接受与故事邀请开关**

任务类型：P0 共途 / 发现

优先级：P0

变更授权：本文件授权范围内；TASK-013 验收记录已归档到 `tasks/archive/TASK-013.md`。

## 1. 背景与目标

PRD 的 P0 主流程是「城市故事 → 共途邀请 → 双方同意 → 明信片 → 双城日记」。TASK-007～013 已完成共途状态、邮局接入、回信与双城日记，但仓库中仍没有邀请入口，也没有作者级「接受共途邀请」开关。

本任务只补齐：

```text
作者在已通过故事上开启邀请
→ 读者针对该故事发出邀请（只带主题）
→ 作者接受或拒绝
→ 接受时事务内创建唯一一段 ACTIVE 共途
→ 双方通过既有邮局寄信
```

本任务不创建明信片、不发送通知、不修改认证/会话/密码/角色。

## 2. 已确认的范围决策

| 决策 | 结论 |
|---|---|
| 邀请来源 | 仅已审核公开故事；接收者由 `storyId` 服务端解析为作者，不接收 `receiverId` |
| 作者开关 | `stories.invite_opt_in`，默认 false；仅作者可改；公开详情返回布尔值 |
| 邀请内容 | 只含主题（1–80 字符），不写第一张明信片、不含自由附言 |
| 模块归属 | 放在 `PassageModule`；不新建 InvitationModule |
| 状态存储 | 独立 `passage_invitations` 表；不给 `passages` 增加 `INVITED` |
| 双方同意 | 接受时在事务内创建共途；不提供 `POST /passages` |
| 去重 | `pending_pair_key` 可空唯一列；同一对用户最多一个 PENDING |
| 未归档共途 | 同一对用户已有未归档共途时，拒绝新邀请 |
| 接信状态 | 创建邀请时接收者必须 `receptionMode=OPEN`；接受时不再改判 |
| 日限额 | 每账号滚动 24 小时最多 2 次创建邀请 |
| 过期 | 7 天；GET 只过滤不写库；写路径懒过期并清空 pending key |
| 取消 | 发起人可取消 PENDING 邀请；幂等 |
| 封锁 | 创建/接受检查双向封锁；拒绝与取消仍可用 |
| 通知 | 不实现；邀请只在 `/passages` 中可见 |
| 认证 | 不改；新接口全部复用 `SessionGuard` |

## 3. 功能范围

### 3.1 数据库

只新增一个迁移：

- `stories.invite_opt_in BOOLEAN NOT NULL DEFAULT false`
- 枚举 `PassageInvitationState`：`PENDING | ACCEPTED | DECLINED | CANCELLED | EXPIRED`
- 表 `passage_invitations`：
  - `id UUID PRIMARY KEY`
  - `initiator_id UUID NOT NULL` → `users(id)` `ON DELETE CASCADE`
  - `receiver_id UUID NOT NULL` → `users(id)` `ON DELETE CASCADE`
  - `story_id UUID NOT NULL` → `stories(id)` `ON DELETE RESTRICT`
  - `topic VARCHAR(80) NOT NULL`
  - `state PassageInvitationState NOT NULL DEFAULT 'PENDING'`
  - `created_at TIMESTAMPTZ(3) NOT NULL`
  - `expires_at TIMESTAMPTZ(3) NOT NULL`
  - `responded_at TIMESTAMPTZ(3) NULL`
  - `passage_id UUID NULL UNIQUE` → `passages(id)` `ON DELETE RESTRICT`
  - `pending_pair_key VARCHAR(73) NULL UNIQUE`
  - `CHECK (initiator_id <> receiver_id)`
  - `CHECK (expires_at > created_at)`
  - `CHECK (char_length(btrim(topic)) BETWEEN 1 AND 80)`
  - `CHECK ((state = 'PENDING') = (pending_pair_key IS NOT NULL))`
  - `CHECK ((state = 'PENDING') = (responded_at IS NULL))`
  - `CHECK ((state = 'ACCEPTED') = (passage_id IS NOT NULL))`
  - 索引：`(receiver_id, state, created_at DESC)`、`(initiator_id, state, created_at DESC)`、`(state, expires_at)`

### 3.2 故事接口

| Method | Path | 说明 |
|---|---|---|
| PATCH | `/api/v1/stories/:id/invite-opt-in` | 作者开关；仅 `APPROVED`；匿名 401，非作者 404 |

- `CreateStoryDto` / `UpdateStoryDto` 增加可选 `acceptsPassageInvites`，默认 false。
- `OwnStoryDto` / `PublicStoryDetailDto` 增加 `acceptsPassageInvites`。
- 开关不改变 `reviewStatus`、`publishedAt`、审核审计。

### 3.3 邀请接口

| Method | Path | 说明 |
|---|---|---|
| GET | `/api/v1/invitations` | 返回 `{ incoming, outgoing }`，只含本人 PENDING 且未过期 |
| POST | `/api/v1/invitations` | body `{ storyId, topic }`；201 |
| POST | `/api/v1/invitations/:id/accept` | 接收者接受；事务创建共途；200 `PassageSummaryDto` |
| POST | `/api/v1/invitations/:id/decline` | 接收者拒绝；200 `{ id, state }` |
| POST | `/api/v1/invitations/:id/cancel` | 发起人取消；200 `{ id, state }` |

规则：

- 未登录 401 `AUTH_REQUIRED`。
- 故事不存在/未公开/非法 UUID：404 `RESOURCE_NOT_ACCESSIBLE`。
- 开关关闭、接收者非 `OPEN`：403 `INVITATION_NOT_ALLOWED`。
- 自己邀请自己：422 `VALIDATION_ERROR`。
- 任一方向封锁：创建/接受 403 `CONTACT_BLOCKED`。
- 同一对用户已有 PENDING：409 `INVITATION_ALREADY_PENDING`。
- 已有未归档共途、已拒绝/取消/过期后接受：409 `INVITATION_STATE_CONFLICT`。
- 第 3 次/24 小时：429 `RATE_LIMITED`。
- 非接收者接受/拒绝、非发起人取消、`ADMIN` 非参与者：404。
- 响应不含 email、故事正文、作者 ID、坐标、明信片正文、会话字段。

### 3.4 跨模块接口

- `ApprovedStoryReader.readInvitationTarget(storyId)`：只返回 `{ storyId, title, authorId, acceptsPassageInvites }`；故事不公开时 null。
- `ApprovedStoryReader.findPublicSummaries(storyIds)`：只返回 `{ id, title }`。
- `PassageModule` 单向依赖 `StoryModule`；`StoryModule` 不得反向依赖 `PassageModule`。
- 邀请持久化与接受事务放在 `PassageInvitationRepository`；不直接访问 `stories` 表。

### 3.5 Web

- `/discover/stories/:id`：作者开启邀请且读者已登录时显示「邀请一段共途」；未登录引导登录；不暴露作者 ID。
- `/discover/write/:id?`：发布表单增加「接受共途邀请」复选框，默认关闭，并说明可随时关闭。
- `/discover/mine`：已通过故事显示开关，调用新接口；失败有提示。
- `/passages`：顶部增加「收到的邀请 / 我发出的邀请」；接受/拒绝/取消；更新原有「尚未开放创建共途」空态。
- `/passages/invite/:storyId`：新增邀请填写页；故事标题、主题输入、长度提示、提交、返回。
- 四态、390px 无横向溢出、键盘可用；不显示在线/已读/倒计时/催回复。

## 4. 明确不做

- 注册、登录、密码、会话、Cookie、Origin、认证限流与角色改动；邮箱验证、找回密码。
- 通知、未读徽标、轮询、WebSocket、邮件。
- 邀请时写第一张明信片或自由附言。
- 用户搜索、按邮箱/昵称邀请、公开用户主页。
- 群组共途、多人参与、群聊。
- `POST /passages`。
- PAS-04 续程专门入口、PAS-06 信友发起新共途、信友规则改动。
- PAS-02 完成判定修复（另立 TASK-015）。
- 举报、`RESTRICT`、通用安全处置、角色扩展。
- 善意接力、共同手帐、媒体上传、导出、公开/分享。
- 二维/三维地图渲染。
- 通知与后台入口。

## 5. 工作拆分

- [x] `T14-01` 任务卡、`specs/09`、`specs/14`、`specs/00-index.md`、`docs/architecture.md`、`docs/testing.md` 口径。
- [x] `T14-02` RED：邀请纯函数、故事开关、HTTP 集成、契约、E2E、Smoke。
- [x] `T14-03` 迁移：`stories.invite_opt_in`、`passage_invitations`、约束与索引；清库顺序。
- [x] `T14-04` 故事开关：DTO、Service、Controller、`ApprovedStoryReader` 窄方法。
- [x] `T14-05` 邀请领域、Repository、Service、Controller；接受事务与幂等。
- [x] `T14-06` 重新生成 OpenAPI 客户端并更新契约检查。
- [x] `T14-07` Web：故事详情、写作页、我的故事、邀请页、共途邀请区域。
- [x] `T14-08` E2E、Smoke、全量 `pnpm verify`、失败证明与证据归档。

## 6. 验收条件

### AC-01 · 故事开关

Given 作者已通过故事；When 作者开启/关闭邀请；Then 公开详情同步返回布尔值；非作者 404；匿名 401；审核状态与发布时间不变。

### AC-02 · 创建邀请

Given 已公开故事、作者开启邀请、接收者 OPEN、无封锁；When 读者提交 `{ storyId, topic }`；Then 201 PENDING；未公开 404；开关关闭 403；自己 422；重复 409；第 3 次 429；响应无 email/正文/作者 ID；不创建明信片。

### AC-03 · 接受

Given 接收者打开 PENDING 邀请；When 接受；Then 事务内恰好创建一段共途、两条参与者、一条 CREATED 事件；邀请 ACCEPTED 且 `passage_id` 非空；并发接受只成功一次；重复接受返回同一段共途；拒绝/过期后接受 409；封锁后接受 403；非接收者/ADMIN 404。

### AC-04 · 拒绝与取消

Given PENDING 邀请；When 接收者拒绝或发起人取消；Then 不创建共途；重复操作幂等；接受已拒绝/已取消邀请 409；pending key 清空。

### AC-05 · 列表与过期

Given 本人有收到/发出的邀请；When `GET /invitations`；Then 只返回本人 PENDING 且未过期；过滤封锁；故事撤回后 `story=null`；字段白名单固定；过期邀请不可见、不可接受，写路径可清理并允许重新邀请。

### AC-06 · 数据库

只有一次新增迁移；空库可重放；外键、自指检查、主题检查、状态/时间检查、`passage_id` 唯一、`pending_pair_key` 唯一与索引存在；自指、重复 PENDING、ACCEPTED 无 passage、PENDING 无 key 被数据库拒绝；清库顺序正确。

### AC-07 · Web

Given 作者开启邀请且读者已登录；When 读者从故事详情进入邀请页并提交；Then 作者在 `/passages` 看到收到邀请，接受后双方进入同一段共途；拒绝后邀请消失；四态、390px、键盘可用；不显示公开/分享/在线/已读/倒计时。

### AC-08 · 回归与门禁

TASK-001～013 全部测试保持通过；`pnpm lint`、`typecheck`、`build`、`test:unit`、`test:integration`、`test:contract`、`test:architecture`、`test:e2e`、`test:smoke`、`pnpm verify` 实际运行并 exit 0；故障注入后返回非 0 并恢复。

## 7. 开发步骤

1. 文档口径与本任务卡。
2. RED：邀请纯函数、故事开关、集成、契约、E2E、Smoke。
3. 迁移与 Prisma Client；更新清库顺序。
4. 故事开关与窄读取接口。
5. 邀请领域、Repository、Service、Controller。
6. OpenAPI 与契约。
7. Web 页面。
8. E2E、Smoke、全量回归、失败证明与证据归档。

## 8. 执行记录（完成后填写）

| 字段 | 当前值 |
|---|---|
| 开始时间 | 2026-10-31（UTC+8） |
| 环境 | macOS；Node v24.20.0；pnpm 12.15.0；PostgreSQL 17.11；Playwright 1.64.1 + 本机 Chrome |
| 代码变更 | `schema.prisma` 与第 14 次迁移 `20261031100000_add_passage_invitations`；`stories.invite_opt_in`；`ApprovedStoryReader.readInvitationTarget/findPublicSummaries`；`passage/domain/invitation.ts`；`PassageInvitationRepository` / `PassageInvitationService` / `InvitationsController`；`PassageModule` 导入 `StoryModule`；Web 故事详情邀请入口、写作/我的故事开关、`/passages/invite/:storyId`、`/passages` 邀请区域；OpenAPI 客户端与契约；E2E/Smoke；清库顺序 |
| 新增 / 更新测试 | 后端单元 21 文件 / 145 用例（新增 1 文件 / 15 用例）；Web 单元 11 文件 / 72 用例（新增 1 文件 / 6 用例）；集成 14 文件 / 140 用例（新增 1 文件 / 14 用例）；契约 44 条路径（新增 5 条）；Playwright 25 用例（新增 1 条）；Smoke 23 项（新增 1 项） |
| 实际运行命令 | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test:unit`、`pnpm test:integration`、`pnpm test:contract`、`pnpm test:architecture`、`pnpm test:e2e`、`pnpm test:smoke`、`pnpm verify`；故障注入后再次 `pnpm verify` |
| 通过项 | 全部命令 exit 0；`pnpm verify` 9/9 PASS；证据 `artifacts/verification/TASK-014/final-verify.log`、`artifacts/verification/TASK-014/verify/2026-10-31T08-20-01-511Z` |
| 未通过 / 阻塞 | 首次全量 E2E 因新增邀请用例留下公开故事，导致导航/地图“空故事池”用例失败；在邀请 E2E 末尾撤回故事并归档共途后，25 条全部通过。无遗留阻塞 |
| 验收结论 | **DONE · PASS** |

### 8.1 验收证据（实测）

| 验收项 | 证据 | 结果 |
|---|---|---|
| AC-01 故事开关 | 集成：默认 false；作者可开关；非作者 404；匿名 401；公开详情/我的故事同步；审核状态不变 | PASS |
| AC-02 创建邀请 | 集成：合法 201；未公开 404；开关关闭/接收者 RESTING 403；自己 422；封锁 403；重复 409；第 3 次 429；不创建明信片；字段白名单 | PASS |
| AC-03 接受 | 集成：仅接收者；发起人/第三人/ADMIN 404；事务内 1 段共途、2 参与者、1 条 CREATED；重复接受幂等；并发接受 1 段；拒绝/过期 409；封锁 403 | PASS |
| AC-04 拒绝与取消 | 集成：仅对应角色；幂等；不创建共途；key 清空；非对应角色 404 | PASS |
| AC-05 列表与过期 | 集成：只返回本人 PENDING 且未过期；过滤封锁；故事撤回后 `story=null`；过期后列表隐藏、接受 409、写路径清理并可重新邀请 | PASS |
| AC-06 数据库 | 第 14 次迁移；外键、自指、主题、状态/时间、`passage_id` 唯一、`pending_pair_key` 唯一与索引；自指/重复 PENDING/ACCEPTED 无 passage/PENDING 无 key 被拒绝 | PASS |
| AC-07 Web | E2E：作者开开关 → 读者从故事详情邀请 → 作者在 `/passages` 接受 → 双方进入同一段共途并看到「写一张明信片」；390px 无横向溢出；截图在 `artifacts/verification/TASK-014/e2e/` | PASS |
| AC-08 回归与门禁 | 单元 145、Web 72、集成 140、契约 44、E2E 25、Smoke 23 全部通过；`pnpm verify` 9/9 PASS；故障注入 exit 1 | PASS |

补充说明：

- RED：邀请领域模块不存在时单元测试失败（`test/unit/invitation.spec.ts` 无法导入）；接口未实现时集成 13 条全部失败（404/422）。
- 失败证明：临时跳过接受邀请的双向封锁检查后，集成用例“封锁后接受 403”返回 200，`pnpm verify` 在 `test:integration` 判 FAIL、exit 1；日志 `artifacts/verification/TASK-014/red/verify-failure-proof.log`、`red/verify-gate-failure.log`。恢复后重新运行全量门禁，9/9 PASS。
- 契约：新增 `InvitationStoryDto`、`InvitationCounterpartDto`、`InvitationDto`、`InvitationListDto`、`InvitationActionResponseDto`、`CreateInvitationDto`、`StoryInviteOptInDto`、`StoryInviteOptInResponseDto`；显式断言邀请响应无 email、正文、作者 ID、坐标、密码或会话字段。
- 测试基础设施：集成/E2E 清库顺序加入 `passage_invitations`；E2E 邀请用例末尾撤回公开故事并归档共途，避免污染依赖空故事池的导航/地图用例。
- 仍未实现：通知、邀请附言、用户搜索、PAS-04 续程专门入口、PAS-06 信友发起新共途、PAS-02 完成判定修复、举报与角色扩展。

## 9. 下一步

TASK-014 已完成并验收。下一任务建议为 PAS-02 完成判定（TASK-015）：由投递链路在双方各有一封已送达明信片后标记完成，移除“无信也能手动完成”的缺口；或经批准选择其他 P0 缺口。不自动进入下一任务。

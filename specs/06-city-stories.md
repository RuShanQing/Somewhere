# STORY · 城市故事站

**优先级：P0** · 主导航：发现 · 归属：StoryModule / DiscoveryModule

> 实现状态（2026-12-18，ROLES-P0-08 + ROLES-P1-03）：故事草稿 / 提交 / 撤回、投稿前纯本地隐私风险预检（`POST /api/v1/stories/:id/privacy-check` 与提交时脱敏写入 `privacyFlags`，零外网/Embedding 请求、非阻断提醒）、管理员审核（通过 / 驳回 / 下架）与 `story_review_actions` 审计、公开故事站与详情、提交配额、故事级 `invite_opt_in` 邀请开关（默认关闭）均已实现。**同城候补容量已取消**：审核通过即写入 `publishedAt` 并生成 `story_embedding`（部分 HNSW 索引仅覆盖公开故事）；公开列表支持自然语言语义搜索 `q`、相似故事 `similarTo` 与登录态名片向量个性化排序（匿名或无向量降级发布时间 / 关键词）；撤回 / 下架同事务置空向量并作废源自故事的 `PENDING` 邀请；`OwnStoryDto.lastDecisionReason` 仅向作者本人回显最近驳回 / 管理员下架原因码；后台新增 `GET /api/v1/moderation/stories/published` 巡检与只读 `privacyFlags` 脱敏标签。代码见 `apps/api/src/modules/story/` 与 `apps/web/src/features/discover/`。显示城市 / 上地图、匿名作者、30 天轮换仍是暂缓项，见 [14-story-deferred-scope.md](14-story-deferred-scope.md)。本文件的数值与状态规则仍是当前合同。

## STORY-01 目标与产品形态

故事站是一个经过审核、由真实生活片段组成的公共故事池。它**不是公开动态流**：不显示社交热度排行榜、点赞竞赛、无限刷新的个人动态。

用户可以按城市、主题、时间阅读，也可以用自然语言语义搜索；作者必须主动选择公开并通过审核。世界记忆地图只是另一种城市入口，复用相同的 Story ID 和审核状态。

## STORY-02 内容生命周期

```text
DRAFT ─→ PENDING ─→ APPROVED（立即 publishedAt = now，生成 story_embedding）
                  └→ REJECTED
APPROVED ─→ REMOVED（作者撤回或安全下架；同事务 story_embedding = NULL）
```

为了减少状态混用，持久化上建议拆分：
- `review_status`: `DRAFT | PENDING | APPROVED | REJECTED | REMOVED`；
- `published_at`: 非空才进入公开集合；
- `archived_at`: 非空则退出当前公开池。

**公开条件**：`review_status=APPROVED AND published_at IS NOT NULL AND archived_at IS NULL`，且作者公开授权未撤回。审核通过即公开发布（ROLES-P0-08 起取消同城候补）。

**零幽灵召回**：作者撤回、管理员下架（含驳回与重新提交的防御性兜底）必须在**同一数据库事务内**置 `story_embedding = NULL`，并作废源自该故事的全部 `PENDING` 共途邀请、退回托管草稿；仅关闭 `invite_opt_in` 只拦截新邀请，不影响向量与既有 `PENDING` 邀请。审核通过后的向量写回带公开谓词，撤回 / 下架竞态时丢弃过期写回。

## STORY-03 配额与筛选

每 7 天最多提交 3 条新稿（滚动窗口配额）。**同城活跃容量上限已取消**（ROLES-P0-08）：审核通过即发布，不再排队递补。**不得默认依据点赞、粉丝量或社交热度排序**；允许按主题、城市、时间筛选与自然语言语义检索（语义排序只使用公开字段 title + body + topicTags 的向量，绝不使用作者身份或私人内容）；禁止算法自动把私人记忆转成故事。

## STORY-04 内容模型

`Story(id, authorId, cityId, title, body, topicTags, reviewStatus, publishedAt?, archivedAt?, createdAt, publicConsentAt?, storyEmbedding?, privacyFlags?)`。

约束：
- 标题 1–80 字符；正文 20–3000 字符。
- 必须有城市级归属，但作者可以单独隐藏自己的个人城市信息（该可见性开关在 TASK-005 暂缓，见 [14-story-deferred-scope.md](14-story-deferred-scope.md)）。
- 发布授权必须是显式操作；私信和私人日记不会成为自动公开来源。
- 公开作者显示昵称或匿名标识（由授权决定），不显示邮箱、收件地址、精确坐标。
- `storyEmbedding` 为 1536 维 pgvector 列，仅审核通过后由统一 `EmbeddingService` 以公开字段生成；部分 HNSW 索引只覆盖公开且向量非空的行。
- `privacyFlags` 只存脱敏风险类别标签（如 `["CONTACT_INFO"]`、`["PRIVACY"]`），绝不存原文；投稿前预检与 `submit` 同事务本地计算写入，仅在管理员审核 / 巡检 DTO 以 `string[]` 输出。

## STORY-05 API

- `GET /api/v1/stories?cityId=&topic=&q=&similarTo=&cursor=`：仅公开故事，支持分页。`q`（≤200 字符）自然语言语义搜索（向量引擎失败降级 ILIKE 关键词）；`similarTo` 以公开故事为参照的相似推荐（参照未公开返回空，无向量降级标签重合，标签重合与 `topic` 过滤同时生效）；登录用户默认按名片向量个性化排序，匿名或无向量按发布时间降序。语义排序采用**两段式 keyset 分页**：第一段按向量余弦距离升序（`ranked|距离|id` 游标），向量段耗尽后由无向量的公开故事按发布时间降序补齐（`ranked-tail|ISO时间|id` 游标，指向下一页第一行），保证与地图城市入口返回同一批故事；游标与时间序互不通用，非法 / 模式不匹配一律 422 `cursor:invalid`。排序分值绝不对外返回。
- `GET /api/v1/stories/:id`：公开可见的详情；非公开统一 404。
- `POST /api/v1/stories`：作者创建草稿，初始 `DRAFT`。
- `GET /api/v1/stories/mine`：作者查看自己的各状态记录；`lastDecisionReason` 仅在 `REJECTED` 或 `REMOVED(ADMIN)` 时回显最近原因码，其余为 null。
- `GET /api/v1/stories/mine/:id`：作者查看自己的单条故事（包含未公开内容与 `lastDecisionReason`）。
- `PATCH /api/v1/stories/:id`：作者编辑 `DRAFT` / `REJECTED` 状态的故事。
- `POST /api/v1/stories/:id/privacy-check`：作者对 `DRAFT` / `REJECTED` 故事触发纯本地隐私风险预检（零外网与 Embedding 请求、绝不回显原文、非阻断，仅返回脱敏风险类别、`privacyFlags`、字段、Unicode 字符区间与静态建议）。
- `POST /api/v1/stories/:id/submit`：作者把 `DRAFT` / `REJECTED` 提交为 `PENDING`，同事务运行本地预检写入/刷新 `privacyFlags`（不阻断提交）。
- `DELETE /api/v1/stories/:id`：作者删除 `DRAFT`；已提交故事只能撤回。
- `POST /api/v1/stories/:id/withdraw`：作者撤回公开授权；`PENDING` / `APPROVED → REMOVED`。
- 审核端点属于 [12-safety-and-moderation.md](12-safety-and-moderation.md)，要求管理员（`AdminAuthGuard`，`SUPER_ADMIN` / `CONTENT_MODERATOR`）；StoryModule 提供故事审核控制器与 `GET /api/v1/moderation/stories/published` 已发布巡检（支持 `cityId` / `publishedFrom` / `publishedTo` 筛选，`publishedFrom > publishedTo` 返回 422），通用举报处理在 SafetyModule。角色定义见 [15-roles-and-permissions.md](15-roles-and-permissions.md)。

作者接口只允许操作本人故事；跨用户统一返回 404 `RESOURCE_NOT_ACCESSIBLE`。标题、正文、标签和状态转移在服务端重新校验；客户端不能提交 `authorId`、`reviewStatus`、`publishedAt` 等字段。

API 搜索缓存必须以公开状态为准；撤回/下架后的缓存需要失效或有受控短时效与严格权限保护。TASK-005 不引入缓存层。

## STORY-06 安全与审核

发布前审核：个人联系方式、隐私泄露、骚扰、仇恨与违法内容等；不能让模型自由“跳过审核”来提升体验。可用规则与人工复核协作，首版允许人工审核。拒绝后只向作者展示可理解的状态，不公开内部审核笔记。

## STORY-07 验收

- 作者在草稿、待审核、驳回状态的故事只对作者及授权审核人员可见。
- 审核通过后故事立即公开，故事站和地图城市入口读取同一个 Story ID；同城超过 50 篇也不排队。
- 作者撤回或审核下架后，两个发现入口与语义检索同时消失（同事务置空向量），源自故事的 `PENDING` 邀请同步作废并退回托管草稿。
- 驳回 / 管理员下架原因码仅作者本人在「我的故事」可见；公开端不出现原因码字段。
- 公开 API 不暴露作者邮箱、Session、精准位置、私信或私人纪念册内容，也不暴露向量距离分值。
- 不出现点赞榜、粉丝排名或把未审核内容直接公开的后门。

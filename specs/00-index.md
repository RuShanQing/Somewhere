# Somewhere · 功能规范索引

**这是面向编码代理的“需求事实源”**，不是功能已经完成的证明。开发阶段按 `tasks/current.md` 选择对应文件，只允许实现已授权范围。文档编号用于稳定交叉引用；发生技术变更时同步检查相关模块。

## 0. 当前实现进度（2026-11-13）

> 截至 PASS2-08（共途 2.0 综合验收）完成。这里只记录代码与验收状态，不代表 PRD 全部完成；实际结果以 `tasks/current.md` 和 `artifacts/verification/` 为准。

| 规范 | 当前状态 | 已实现 | 尚未实现 |
|---|---|---|---|
| [01-navigation.md](01-navigation.md) | 基础完成 | 四导航、路由守卫、登录/注册页、设置页、诚实空态、键盘与移动端；全局错误态与旧 chunk 恢复（TASK-024） | 无（纪念册两个业务页已由 TASK-011/013 补齐） |
| [02-auth.md](02-auth.md) | 基础完成 | 注册/登录/退出、`/auth/me`、Argon2id、Cookie、单活动会话（顶替时 `ACCOUNT_SECURITY` 通知）、限流、Origin、日志脱敏、`USER/MODERATOR/ADMIN` 角色与 `role_changes` 审计 | 邮箱验证、找回密码、设备会话管理、账号删除、OAuth |
| [03-profiles.md](03-profiles.md) | 实现 | 49 条城市目录、昵称/城市/接信状态、最小 `/settings`、定制头像组合（TASK-AVATAR）、相遇偏好字段（TASK-ENCOUNTER） | bio、可见性、公开资料页、自建城市 |
| [04-post-office.md](04-post-office.md) | 完成（含 PO-UX 重建） | 邮局三栏摘要、双栏首页、写信页、信纸阅读页、在途视角、回信入口、加载/空/错误态、移动端、送达通知与未读红点；PO-UX-01～12 | 审核隔离 |
| [05-postcards-delivery.md](05-postcards-delivery.md) | TASK-012 完成 | 草稿 CRUD、发送事务、按城市距离延迟、Worker 只投递一次、在途保密、演示白名单、共途来源、信友来源、每日上限、共途回信与 `replyToPostcardId`、送达通知 | 模板、审核处置 |
| [06-city-stories.md](06-city-stories.md) | TASK-005 完成；TASK-014 补开关 | 故事草稿/提交/撤回、管理员审核、公开故事站与详情、城市容量与提交配额、故事级“接受共途邀请”开关 | 显示城市/上地图、匿名作者、30 天轮换 |
| [07-world-memory-map.md](07-world-memory-map.md) | TASK-006 完成 | 城市聚合接口、`/discover/map` 城市入口页、单城市故事页；复用同一 `Story ID` 与审核状态 | 地图渲染技术（MAP-06 明确列为非目标） |
| [08-goodwill-relay.md](08-goodwill-relay.md) | 未开始（P1） | 无 | 接力匹配、匿名、终止 |
| [09-shared-passage.md](09-shared-passage.md) | TASK-017 信友入口完成 | 列表/详情、停泊/续程/归档、`canSend`、非生产 seed、并发与幂等、邮局 `passage_id` 接入、共途内回信闭环、故事来源邀请/接受/拒绝/取消、双方各一封送达后自动完成（仅 `ONE_OFF`）、从已完成/已归档共途发起续程并创建新 Passage ID、从 ACTIVE 信友发起新共途（复用最近一段已结束共途）、送达与审核结论通知 | 共途专属通知、纪念册联动 |
| [10-penpals.md](10-penpals.md) | TASK-017 信友入口完成 | 双方同意、撤销/拒绝、三组列表、封锁优先、邮局收件人接入、信友发起新共途（复用续程）、送达通知 | 信友专属暂停、信友专属通知、纪念册 |
| [11-memories.md](11-memories.md) | TASK-013 完成 | 个人记忆 CRUD、双城日记 `diary_pages` 幂等生成、列表（无正文）与只读双页（双方可读、第三人 404） | 共同手帐、来源引用、公开/分享/导出、日记删除 |
| [12-safety-and-moderation.md](12-safety-and-moderation.md) | TASK-018 公开故事举报；TASK-020 开放 `MODERATOR`；TASK-025 私人明信片举报 | 通用 Origin/限流/错误基线、`MODERATOR/ADMIN` 故事审核与审计、`user_blocks`、封锁列表/创建/解除、邮局/共途/信友拦截、公开故事举报/队列/驳回/下架、私人明信片举报（收件人）、300 字证据快照 + 30 天时效 + 读取审计、`RESTRICT_POSTCARD` | 日记/共途/记忆举报、用户级 `RESTRICT`、通用安全处置、申诉与附件、封锁后隐藏历史 |
| [13-notifications.md](13-notifications.md) | TASK-019 送达通知；TASK-022 审核结论通知；TASK-023 账号安全通知；TASK-025 安全处置通知完成 | `notifications` 表、四种通知（`POSTCARD_DELIVERED`/`STORY_REVIEW_DECIDED`/`ACCOUNT_SECURITY`/`POSTCARD_RESTRICTED`）、即时写入 + 7 天补发、列表/未读数/标记已处理、`/notifications` 与未读红点 | 通知偏好、邮件、批量已读、实时推送 |
| [14-story-deferred-scope.md](14-story-deferred-scope.md) | 范围决策 | TASK-005 已按边界实现；TASK-014 补邀请开关 | 显示城市/上地图、匿名作者、30 天轮换等 |
| [15-roles-and-permissions.md](15-roles-and-permissions.md) | TASK-020 R1 完成；TASK-021 R2 完成；2026-11-05 移除 `CURATOR` | `USER/MODERATOR/ADMIN`、权限蕴含、故事审核与举报处理开放给 `MODERATOR`、`role:grant` 脚本、Web 审核台可见性、`ADMIN` 用户/角色管理、`role_changes` 审计与后台页面 | 一人多角色、精选故事/城市专题 |
| [16-post-office-archive.md](16-post-office-archive.md) | PO-ARCH-01 / 02 完成 | `GET /postcards/archive`（收到/寄出、半开区间 ≤32 天、keyset 游标）、两条索引、`/post-office/archive` 页面 | 全文搜索、按人筛选、收藏/导出、混合时间线 |
| [17-world-literature.md](17-world-literature.md) | TASK-LIT-00～08 完成；发布 **NOT READY** | 领域契约、候选整理、人工审批/撤回、公开查询、半小时同步、UTC 每日轮换、文学前端与故事窗 | 真实内容人工批准、新来源采集 |
| [18-encounters.md](18-encounters.md) | 任务 A / B 完成 | 定制头像（白名单部件组合、`/settings/avatar`）、相遇偏好、每日确定性推荐、邀请来源 `ENCOUNTER`、`/discover/encounters` | 搜索、排名、无限刷新 |
| [19-passages-2.md](19-passages-2.md) | PASS2-01～08 完成 | 旅程首页、双邮戳、关键事件时间轴、续程序列、完成票根、邀请 `CLOSED` 回看与 `passageId`、只读 `JourneyModule` | 图片票根导出、公开旅程、共同手帐 |

**最近任务**：TASK-001 基础工程与认证；TASK-002 AUTH 收敛；TASK-003 城市与最小资料；TASK-004 邮局与距离延迟投递；TASK-005 城市故事站与最小审核闭环；TASK-006 世界记忆地图业务入口；TASK-007 共途状态与参与者许可；TASK-008 共途通信许可接入邮局；TASK-009 最小封锁；TASK-010 双向信友与邮局接入；TASK-011 个人记忆（DONE）；TASK-012 共途回信（DONE）；TASK-013 双城日记（DONE）；TASK-014 共途邀请与故事开关（DONE）；TASK-015 自动完成判定（DONE）；TASK-016 续程与新的 Passage ID（DONE）；TASK-017 信友发起新共途（DONE）；TASK-018 公开故事举报（DONE）；TASK-019 明信片送达通知（DONE）；TASK-020 `MODERATOR` 最小切片（DONE）；TASK-021 `ADMIN` 用户与角色管理（DONE）；TASK-022 审核结论通知（DONE）；TASK-023 账号安全通知（DONE）；TASK-024 Web 失败恢复与体积门禁（DONE）；TASK-025 私人明信片举报与受限处置（DONE）；TASK-026 样式分层与护栏（DONE，纯工程）；TASK-027 单组件样式 scoped 化（DONE，纯工程）；PO-UX-01～12 邮局体验重建与 PO-ARCH-01/02 通信档案（DONE）；TASK-LIT-00～08 世界来信 V1.0（DONE，发布 NOT READY）；TASK-AVATAR 定制头像（DONE）；TASK-ENCOUNTER 相遇推荐与偏好（DONE）；PASS2-01～08 共途 2.0 旅程视图（DONE）。
**下一任务**：共途 2.0 已实施并验收（[19-passages-2.md](19-passages-2.md)，PASS2-01…08 全部闭环）；世界来信、相遇与定制头像已闭环。其余缺口（共同手帐、双城日记/共途举报、用户级 `RESTRICT`、善意接力）仍等待批准。私人明信片举报已闭环（收件人、300 字证据、30 天、读取审计、`RESTRICT_POSTCARD`），日记与共途 target、申诉与附件仍未实现；通知偏好与邮件仍属 P1。仍不进入二维/三维地图渲染；世界来信在真实内容获人工批准前保持发布 NOT READY。
**角色规划**：`USER | MODERATOR | ADMIN` 已于 TASK-020 落地，权限蕴含与 4 个审核端点已按 [15-roles-and-permissions.md](15-roles-and-permissions.md) 实现；`ADMIN` 用户与角色管理、`role_changes` 审计已于 TASK-021 完成；`CURATOR`（城市故事策展人）已于 2026-11-05 从角色模型移除，精选故事/城市专题不立项，当前不得新增该角色。`ADMIN` 与 `MODERATOR` 都不允许查看其他用户的邮箱，也不允许读取私人信件或私人记忆。

## 1. 四个主导航与规格映射

| 主导航 / 基础能力 | 详细规范 | 优先级 |
|---|---|---|
| 主导航、全局路由、空态 | [01-navigation.md](01-navigation.md) | P0 |
| 登录注册与会话 | [02-auth.md](02-auth.md) | P0 |
| 个人资料 / 城市级隐私 / 接信状态 | [03-profiles.md](03-profiles.md) | P0 |
| 邮局首页：新来信、在途、继续写信 | [04-post-office.md](04-post-office.md) | P0 |
| 邮局：通信档案（按月份 / 收寄方向） | [16-post-office-archive.md](16-post-office-archive.md) | P2（API 与页面已实现） |
| 明信片：草稿、发送、按距离延迟投递 | [05-postcards-delivery.md](05-postcards-delivery.md) | P0 |
| 发现：城市故事站 | [06-city-stories.md](06-city-stories.md) | P0 |
| 发现：世界记忆地图（仅产品功能） | [07-world-memory-map.md](07-world-memory-map.md) | P0 |
| 发现：世界来信（可信文学、UTC 每日轮换） | [17-world-literature.md](17-world-literature.md) | P1（V1.0 功能与综合验收完成；发布待真实内容人工批准） |
| 发现：相遇推荐 + 设置：定制头像与相遇偏好 | [18-encounters.md](18-encounters.md) | P1（任务 A 定制头像 TASK-AVATAR、任务 B 相遇推荐 TASK-ENCOUNTER 均已实现） |
| 发现：善意的接力 | [08-goodwill-relay.md](08-goodwill-relay.md) | P1 |
| 共途：共同经历 / 停泊 / 续程 / 归档 | [09-shared-passage.md](09-shared-passage.md) | P0 |
| 共途：旅程首页 / 双邮戳 / 时间轴 / 票根（2.0） | [19-passages-2.md](19-passages-2.md) | P0/P1（已实施并验收） |
| 共途：双向信友联系 | [10-penpals.md](10-penpals.md) | P0 |
| 纪念册：双城日记 / 手帐 / 个人记忆 | [11-memories.md](11-memories.md) | P0/P1 |
| 安全、审核、举报与封锁 | [12-safety-and-moderation.md](12-safety-and-moderation.md) | P0 |
| 来信通知与用户通知偏好 | [13-notifications.md](13-notifications.md) | P0/P1 |
| 城市故事分阶段实现边界（非新功能） | [14-story-deferred-scope.md](14-story-deferred-scope.md) | 范围决策 |

## 2. 产品最重要的概念区别

- **明信片**：一次发送和投递的独立内容；不等于一段关系。
- **城市故事**：用户主动授权公开、通过审核的生活片段，故事站与地图共享数据源。
- **共途（Passage）**：围绕某个主题开展的可完成经历，可暂停或归档；不自动建立永久联系人。
- **信友（Penpal）**：双方同意的持续通信许可；与共途是否完成相互独立。
- **双城日记**：来自实际双方交换的私密配对页面，不等于公众故事。
- **共同手帐**：长期双方可编辑的独立作品（P1），需要额外授权。
- **个人记忆**：只归个人查看，不能因为参与共途就自动分享。
- **善意接力**：非对称、非债务、非强制回应的弱连接（P1）。

## 3. 如何阅读和实现单个功能

1. 阅读 `AGENTS.md`、`docs/architecture.md`、`docs/testing.md`。
2. 阅读 `tasks/current.md`，确定本次被批准的功能与范围。
3. 阅读本索引及该功能的详细 Spec；从现有仓库核实是否已经实现一部分。
4. 优先维持不变量，再按 Spec 写可复现的失败测试（不含本轮明确排除的专项内容）。
5. 完成后检查 API 合同、数据隐私、旧回归与任务验收，不以“看起来正常”代替外部证据。

## 4. 共同术语与状态

- 状态采用大写枚举，传输字段用 `camelCase`，数据库列使用 `snake_case`。
- 所有日期时间内部使用 UTC；前端展示可以本地化。
- 公开 = 审核通过 + 作者授权 + 未被移除；私人 = 后端强制鉴权。
- `P0` 代表毕设必须完成；`P1` 代表增强；`P2` 代表未来版本。
- 用户此前已明确：**不展开共途邀请专项测试；不展开二维/三维地图的具体实现技术**。
- 当“UI 设计稿”和规范冲突时，除非任务明确批准修订，先遵守本规范及安全边界。

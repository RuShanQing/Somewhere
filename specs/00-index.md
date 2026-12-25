# Somewhere · 功能规范索引

**需求事实源**，不是完成证明。开发阶段按 `tasks/current.md` 选择对应文件，只实现已授权范围；编号用于稳定交叉引用，技术变更时同步检查相关模块。最新实测见 `tasks/current.md`，历史证据见 `tasks/archive/` 与 `artifacts/verification/`。

## 1. 实现状态（2026-12-24）

> 下表「未实现」是范围边界，不是缺陷列表。工程验收通过 ≠ 产品已满足公网发布条件（当前发布判定 **NO-GO**，见 `tasks/release-gate/`）。

| 规范 | 状态 | 未实现 / 边界 |
|---|---|---|
| [01-navigation.md](01-navigation.md) | 完成 | 无（四导航、单仓双壳、路由守卫、统一降级、失败恢复） |
| [02-auth.md](02-auth.md) | 完成（含 `U-01` / `U-02`） | 生产 SMTP 发信（当前为 `InMemoryMailService` 内存替身）、设备会话、账号删除、OAuth |
| [03-profiles.md](03-profiles.md) | 完成（含 `OL-01` 名片冷启动、`bio` 与动态词表） | 可见性分级、公开资料页、自建城市 |
| [04-post-office.md](04-post-office.md) | 完成（含 PO-UX 重建与抗探测写寄） | 审核隔离不在邮局层 |
| [05-postcards-delivery.md](05-postcards-delivery.md) | 完成（含在途封锁抑止 `DELIVERED_SUPPRESSED`） | 模板、通用审核处置 |
| [06-city-stories.md](06-city-stories.md) | 完成（含本地隐私预检、`pgvector` 语义检索与巡检下架） | 显示城市 / 上地图、匿名作者、30 天轮换（见 14） |
| [07-world-memory-map.md](07-world-memory-map.md) | 完成（业务入口 + 多维联动导览） | 地图渲染技术（MAP-06 明确非目标） |
| `08`（已取消空号） | **已取消** | 原规划模块已永久移除，不占用导航与代码 |
| [09-shared-passage.md](09-shared-passage.md) | **共途 3.0 完成（`PASS3-01`～`04b`）** | 已含类型收敛 / `ONGOING` 手动完成 / `ENDED` 与个人收纳分离 / 首信托管 / 30 天冷却 / 并发上限 / 在途隔离；未实现：共途举报、公开旅程 |
| [10-penpals.md](10-penpals.md) | **完成（含 `PASS3-03A` 免邀请直开）** | 未实现：信友专属暂停 |
| [11-memories.md](11-memories.md) | **完成（含错身配对与脱敏归档导出）** | 公开 / 外链分享、双城日记删除与导出、书册举报通道 |
| [12-safety-and-moderation.md](12-safety-and-moderation.md) | **完成（含限制单、举报追踪、封锁编排与聚合分诊）** | 日记 / 共途 / 私人手记与书册举报、用户级通用处置、申诉与附件、封锁后隐藏历史 |
| [13-notifications.md](13-notifications.md) | **13 类站内通知完成（`PASS3-04A` + `ROLES-P1-05`）** | 通知偏好、生产邮件通知、批量已读、实时推送 |
| [14-story-deferred-scope.md](14-story-deferred-scope.md) | 范围决策 | 暂缓项不实现 |
| [15-roles-and-permissions.md](15-roles-and-permissions.md) | **完成（`ROLES-P0-01`～`12`、`ROLES-P1-07`～`09`）** | 一人多角色、精选故事 / 城市专题 |
| [16-post-office-archive.md](16-post-office-archive.md) | 完成（含受限明信片合规占位） | 全文搜索、按人筛选、收藏 / 导出、混合时间线 |
| [17-world-literature.md](17-world-literature.md) | **完成（`A-04` 36 篇声明式公有领域种子库 + `U-10` 离线相似推荐）** | 公网部署前由维护者复核公有领域声明与来源版本；旧本地文件审批流已移除 |
| [18-encounters.md](18-encounters.md) | **完成（`OL-01` + `ROLES-P0-07` `pgvector` 日级快照分页）** | 公开信与主动探索路线（`OL-02` / `03`）已废弃；禁止昵称/邮箱搜索与对外暴露活跃时间 / 回复率 |
| [19-passages-2.md](19-passages-2.md) | 完成（含在途时间轴与双邮戳防泄密） | 图片票根导出、公开旅程 |
| [20-memories-2.md](20-memories-2.md) | **票据 01～12 + `ROLES-P0-09` + `ROLES-P1-05` / `06` 全部完成** | 10 的 AC-3「历史修订」因无修订历史表未验收（完整验收 PARTIAL）；12 产品发布 **NO-GO**；公开 / 外链分享与书册举报仍属范围外 |

**当前全貌**：共途 3.0（`PASS3-01`～`04b`）、`OL-01`、角色与权限基线（`ROLES-P0-01`～`12`、`ROLES-P1-01`～`09`）与纪念册 2.0（`MEM2-01`～`12` + `patch-01`）均已实现并验证；`OL-02` / `03` 已废弃。前后台实行四重物理隔离：`users` 与 `admins`（`SUPER_ADMIN | CONTENT_MODERATOR`）分表、双 JWT Secret、双 Cookie、互斥守卫，管理员禁止参与前台社交，不得查看他人邮箱或无条件读取私人内容。公网发布判定仍为 **NO-GO**（`O-01`～`O-10` 未裁定、发信层为 `InMemoryMailService` 内存替身、媒体为本地替身且默认关闭、书册无举报通道、无修订历史表，见 `tasks/release-gate/`）。仍不进入二维 / 三维地图渲染。

## 2. 四个主导航与规范映射

| 主导航 / 能力 | 规范 | 优先级 |
|---|---|---|
| 主导航、路由、空态 | [01](01-navigation.md) | P0 |
| 登录注册与会话 | [02](02-auth.md) | P0 |
| 资料 / 城市级隐私 / 接信状态 | [03](03-profiles.md) | P0 |
| 邮局首页 | [04](04-post-office.md) | P0 |
| 通信档案（按月份 / 收寄方向） | [16](16-post-office-archive.md) | P2（已实现） |
| 明信片草稿、发送、距离延迟投递 | [05](05-postcards-delivery.md) | P0 |
| 城市故事站 | [06](06-city-stories.md) | P0 |
| 世界记忆地图（仅产品功能） | [07](07-world-memory-map.md) | P0 |
| 世界来信（UTC 每日轮换） | [17](17-world-literature.md) | P1（已实现） |
| 相遇推荐 + 定制头像与偏好 | [18](18-encounters.md) | P1（已实现） |
| 共途：停泊 / 续程 / 归档 | [09](09-shared-passage.md) | P0 |
| 共途 2.0：旅程 / 双邮戳 / 时间轴 / 票根 | [19](19-passages-2.md) | P0/P1（已实现） |
| 双向信友 | [10](10-penpals.md) | P0 |
| 纪念册：双城日记 / 私人手记 | [11](11-memories.md) | P0/P1 |
| 纪念册 2.0：书房 / 年册 / 书页 / 媒体 / 合册 / 隐藏附页 | [20](20-memories-2.md) | P0/P1（票据 01～12 完成；10 完整验收 PARTIAL；12 产品发布 NO-GO） |
| 安全、审核、举报与封锁 | [12](12-safety-and-moderation.md) | P0 |
| 通知与通知偏好 | [13](13-notifications.md) | P0/P1 |
| 后台角色与权限 | [15](15-roles-and-permissions.md) | P0 |
| 城市故事分阶段边界（非新功能） | [14](14-story-deferred-scope.md) | 范围决策 |

## 3. 规范 → 代码位置

| 规范域 | 后端 | 前端 |
|---|---|---|
| 认证 / 角色 / 治理 / 审计 / 看板 / 词表 | `modules/auth/`、`modules/admin/`、`modules/admin-audit/`、`modules/admin-metrics/`、`modules/taxonomy/` | `features/auth/`、`features/admin/` |
| 资料 / 城市 / 头像 / 相遇偏好 / 向量 | `modules/profile/`、`modules/encounter/`、`modules/embedding/` | `features/settings/`、`features/discover/views/EncountersView.vue` |
| 邮局 / 明信片 / 投递 / 档案 | `modules/postcard/`、`modules/delivery/`、`src/worker/` | `features/post-office/` |
| 城市故事 / 地图入口 / 举报审核 | `modules/story/`（含故事审核端点）、`modules/discovery/`、`modules/safety/`（含举报处理端点） | `features/discover/`、`features/moderation/` |
| 世界来信 | `modules/literature/`、`apps/api/prisma/seeds/world-letters/`、`apps/api/scripts/seed-world-letters.mts` | `features/literature/`、`features/moderation/views/LiteratureModerationView.vue` |
| 共途 / 邀请 / 旅程 / 信友 | `modules/passage/`、`modules/journey/`、`modules/penpal/` | `features/passages/`、`features/penpals/` |
| 纪念册 / 通知 | `modules/memory/`、`modules/notification/` | `features/memories/`、`features/notifications/` |
| 书房 / 年册 / 书页 / 阅读器 / 珍藏 / 合册 / 附页 | `modules/notebook/`、`common/memory-content.ts` | `features/memories/views/NotebookSpaceView.vue`、`components/NotebookReader.vue` / `NotebookEntryBody.vue` / `NotebookContentNode.vue` / `NotebookEntryComposer.vue`、`composables/useSharedSpaces.ts` / `useNotebookShelf.ts` / `useNotebookEntries.ts` |
| 媒体 | `modules/media/`、`media-reader.module.ts`、`common/media-readiness.ts`、`config/app-config.ts`、`apps/api/scripts/media-readiness-audit.ts`；决策见 `docs/adr/0007`、`0008` | 上传 / 音频卡在 `features/memories/components/` |
| 契约与数据 | `apps/api/openapi.json`、`apps/api/prisma/schema.prisma` | `packages/api-client/src/generated.ts` |

## 4. 概念区别与共同约定

- **明信片**：一次发送和投递的独立内容，不等于一段关系。
- **城市故事**：用户主动授权公开、通过审核的生活片段；故事站与地图共享数据源。
- **共途（Passage）**：围绕主题的可完成经历，可停泊或归档；不自动建立永久联系人。
- **信友（Penpal）**：双方同意的持续通信许可，与共途是否完成相互独立。
- **双城日记**：来自实际双方交换的私密配对页面，不等于公众故事。
- **共同手帐**：两位自愿建立书房的成员共同书写、逐年成册的私人作品（见 [20](20-memories-2.md)）。
- **书房**：两人之间独立的共同创作授权；须第二人明确接受邀请，与共途、信友、记忆可见性属于不同维度。任一方可结束（`ENDED`，不可逆），之后双方历史只读。
- **年册 / 季度章节**：按服务端年份成册，每书房每年一本、默认四个日历季度章节；`OPEN / GRACE / LOCKED` 由注入时钟派生（整理期精确窗口 O-10 待批准）。`LOCKED` 后书页与珍藏写接口关闭；`SEALED` 是两位成员对同一 manifest 分别确认后的独立记录，不是时间阶段。
- **书页 / 草稿**：`DIARY` / `NOTE` / `ECHO` 的书内发布；草稿仅作者可见，发布后按服务端 `(placedAt, placementKey)` 固定位置，不走邮局、不产生已读回执。
- **私人手记**（代码 `personal_memories`，旧称「个人记忆」）：只归本人查看、以丰富手帐编辑书写的记录；不因参与共途自动分享。

约定：状态用大写枚举，传输字段 `camelCase`，数据库列 `snake_case`；所有日期时间内部 UTC，前端展示可本地化；公开 = 审核通过 + 作者授权 + 未被移除，私人 = 后端强制鉴权；`P0` 毕设必须、`P1` 增强、`P2` 未来版本。术语见 `GLOSSARY.md`。

**范围边界**：不展开共途邀请专项测试，不展开二维/三维地图实现方案。当 UI 设计稿与规范冲突时，除非任务明确批准修订，先遵守规范及安全边界。

## 5. 如何阅读和实现单个功能

1. 阅读 `AGENTS.md`、`docs/architecture.md`、`docs/testing.md`。
2. 阅读 `tasks/current.md`，确定本次批准的功能与范围。
3. 阅读本索引及对应 Spec，从仓库核实是否已实现一部分。
4. 优先维持不变量，再按 Spec 写可复现的失败测试。
5. 完成后检查 API 合同、数据隐私、旧回归与任务验收，不以「看起来正常」代替外部证据。

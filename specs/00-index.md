# Somewhere · 功能规范索引

**需求事实源**，不是完成证明。开发阶段按 `tasks/current.md` 选择对应文件，只实现已授权范围；编号用于稳定交叉引用，技术变更时同步检查相关模块。最新实测见 `tasks/current.md`，历史证据见 `tasks/archive/` 与 `artifacts/verification/`。

## 1. 实现状态（2026-11-18）

> 下表「未实现」是范围边界，不是缺陷列表。公开能力验收通过 ≠ 内容已获授权。

| 规范 | 状态 | 未实现 / 边界 |
|---|---|---|
| [01-navigation.md](01-navigation.md) | 完成 | 无（四导航、路由守卫、空态、失败恢复） |
| [02-auth.md](02-auth.md) | 完成 | 邮箱验证、找回密码、设备会话、账号删除、OAuth |
| [03-profiles.md](03-profiles.md) | 完成；**名片冷启动与 `bio` 待实施（`OL-01`）** | 可见性分级、公开资料页、自建城市 |
| [04-post-office.md](04-post-office.md) | 完成（含 PO-UX 重建） | 审核隔离不在邮局层 |
| [05-postcards-delivery.md](05-postcards-delivery.md) | 完成 | 模板、审核处置 |
| [06-city-stories.md](06-city-stories.md) | 完成 | 显示城市 / 上地图、匿名作者、30 天轮换（见 14） |
| [07-world-memory-map.md](07-world-memory-map.md) | 完成（业务入口） | 地图渲染技术（MAP-06 明确非目标） |
| [08-goodwill-relay.md](08-goodwill-relay.md) | **未开始（P1）** | 接力匹配、匿名、终止 |
| [09-shared-passage.md](09-shared-passage.md) | 1.0/2.0 完成；**3.0 已批准待实施（`tasks/passages-3/`）** | 3.0 含类型收敛 / `ONGOING` 手动完成 / `ENDED` 与个人收纳分离 / 首信托管 / 30 天冷却 / 并发上限；未实现：共途举报、公开旅程 |
| [10-penpals.md](10-penpals.md) | 完成；**3.0 衔接修订待实施（`PASS3-03`）** | 3.0 升级信友门槛与免邀请直开新共途；未实现：信友专属暂停 |
| [11-memories.md](11-memories.md) | 完成；**错身日记配对待实施（`PASS3-02`）** | 公开 / 分享 / 导出、日记删除、书册举报通道 |
| [12-safety-and-moderation.md](12-safety-and-moderation.md) | 完成（已实现切片）；**公开信预审与举报待实施（`OL-02`）** | 日记 / 共途 / 记忆举报、用户级 `RESTRICT`、通用处置、申诉与附件、封锁后隐藏历史 |
| [13-notifications.md](13-notifications.md) | 四类已完成；**共途/信友四类正向通知待实施（`PASS3-04`）** | 通知偏好、邮件、批量已读、实时推送 |
| [14-story-deferred-scope.md](14-story-deferred-scope.md) | 范围决策 | 暂缓项不实现 |
| [15-roles-and-permissions.md](15-roles-and-permissions.md) | 完成 | 一人多角色、精选故事 / 城市专题 |
| [16-post-office-archive.md](16-post-office-archive.md) | 完成 | 全文搜索、按人筛选、收藏 / 导出、混合时间线 |
| [17-world-literature.md](17-world-literature.md) | 功能完成，**发布 NOT READY** | 真实内容人工批准、新来源采集 |
| [18-encounters.md](18-encounters.md) | 初版完成；**2.0 公开信 + 主动探索 + 两阶段排序待实施（`tasks/open-letters/`）** | 禁止昵称/邮箱搜索、禁止对外暴露活跃时间与回复率 |
| [19-passages-2.md](19-passages-2.md) | 完成 | 图片票根导出、公开旅程 |
| [20-memories-2.md](20-memories-2.md) | **票据 01～12 完成并归档** | 10 的 AC-3「历史修订」因无修订历史表未验收（完整验收 PARTIAL）；12 为发布核查：工程 DONE、产品 **NO-GO**；公开 / 分享 / 导出与书册举报仍属范围外 |

**已批准的下一批任务：共途 3.0（`tasks/passages-3/`，PASS3-01～04）与相遇 2.0 公开信/冷启动匹配（`tasks/open-letters/`，OL-01～03），2026-11-30 批准，待逐票领取写入 `tasks/current.md`。** 共途 2.0、世界来信、初版相遇、定制头像与纪念册 2.0（`tasks/memories-2/` 的 12 张票据 + `patch-01`）均已闭环。世界来信在真实内容获人工批准前保持 NOT READY；产品发布阻塞项见 `tasks/release-gate/`。日记 / 共途举报、用户级 `RESTRICT`、善意接力、通知偏好等待批准。角色集固定 `USER | ADMIN`（`CURATOR` 于 2026-11-05 移除，`MODERATOR` 于 2026-12-02 移除）；`ADMIN` 不能读取他人邮箱或私人内容。不进入二维 / 三维地图渲染。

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
| 善意的接力 | [08](08-goodwill-relay.md) | P1（未开始） |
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
| 认证 / 角色 | `apps/api/src/modules/auth/` | `apps/web/src/features/auth/`、`features/admin/` |
| 资料 / 城市 / 头像 / 相遇偏好 | `modules/profile/`、`modules/encounter/` | `features/settings/`、`features/discover/views/EncountersView.vue` |
| 邮局 / 明信片 / 投递 / 档案 | `modules/postcard/`、`modules/delivery/`、`src/worker/` | `features/post-office/` |
| 城市故事 / 地图入口 / 举报审核 | `modules/story/`（含故事审核端点）、`modules/discovery/`、`modules/safety/`（含举报处理端点） | `features/discover/`、`features/moderation/` |
| 世界来信 | `modules/literature/`、`src/tools/`、`content/literature/` | `features/literature/` |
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
- **善意接力**：非对称、非债务、非强制回应的弱连接（P1，未实现）。

约定：状态用大写枚举，传输字段 `camelCase`，数据库列 `snake_case`；所有日期时间内部 UTC，前端展示可本地化；公开 = 审核通过 + 作者授权 + 未被移除，私人 = 后端强制鉴权；`P0` 毕设必须、`P1` 增强、`P2` 未来版本。术语见 `GLOSSARY.md`。

**范围边界**：不展开共途邀请专项测试，不展开二维/三维地图实现方案。当 UI 设计稿与规范冲突时，除非任务明确批准修订，先遵守规范及安全边界。

## 5. 如何阅读和实现单个功能

1. 阅读 `AGENTS.md`、`docs/architecture.md`、`docs/testing.md`。
2. 阅读 `tasks/current.md`，确定本次批准的功能与范围。
3. 阅读本索引及对应 Spec，从仓库核实是否已实现一部分。
4. 优先维持不变量，再按 Spec 写可复现的失败测试。
5. 完成后检查 API 合同、数据隐私、旧回归与任务验收，不以「看起来正常」代替外部证据。

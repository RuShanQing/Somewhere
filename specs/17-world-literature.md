# 17 · 世界来信（World Literature）

> 状态：功能开发与综合自动化验收已完成（2026-11-11，DONE）；ROLES-P0-11（A-04）起内容源收敛为**声明式公有领域种子库**（`pnpm seed:world-letters`）并提供后台极简上下架，遗留文件同步服务已移除。
> 本规范只描述已批准的产品与技术约束。种子库作品均为公有领域经典并附声明依据；正式发布仍需维护者复核声明与来源版本。

## 1. 目标

在「发现」下提供一个可信、可撤回、按 UTC 每日轮换的文学栏目：内容来自仓库内声明式公有领域种子库，PostgreSQL 是公开读取的唯一正文来源，页面之外不引入热度、签到或个性化推荐。

## 2. 范围与优先级

| 能力 | 优先级 | 状态 |
|---|---|---|
| 领域契约（Front Matter / 审批清单 / 版权证据 / 数据模型） | P1 | 已实现（TASK-LIT-01） |
| 可信来源本地候选整理器 | P1 | 已废弃（工具已移除，历史规则见 §4.4） |
| 人工审批与撤回工具（写 approved/、approvals.json、数据库公开资格） | P1 | 已废弃（工具已移除，历史规则见 §4.5） |
| 声明式公有领域种子库幂等导入（36 篇、离线静态向量、零外部 Embedding API） | P0 | 已实现（ROLES-P0-11，`pnpm seed:world-letters`） |
| 后台一键下架 / 恢复上线与只追加审计 | P0 | 已实现（ROLES-P0-11，`/admin/moderation/literature`） |
| 公开档案与详情 API（筛选、游标分页） | P1 | 已实现（TASK-LIT-03，匿名只读） |
| 离线静态相似推荐与心境/文体筛选 | P1 | 已实现（ROLES-P1-04 / U-10，零线上调用） |
| UTC 每日期刊、历史/最近/月历 API | P1 | 已实现（TASK-LIT-05，确定性轮换） |
| Worker 半点调度、幂等与故障恢复 | P1 | 已实现（TASK-LIT-04） |
| OpenAPI / API Client / 契约测试 | P1 | 已实现（TASK-LIT-03） |
| Web 文学首页（封面 / 七日 / 月历）、档案与阅读页 | P1 | 已实现（TASK-LIT-06） |
| 阅读页“远方的一扇窗”故事窗 | P1 | 已实现（TASK-LIT-07，按需加载公开故事） |
| 端到端验收与视觉检查 | P1 | 已实现（TASK-LIT-08 + ROLES-P0-11 / ROLES-P1-04；公网部署前仍须维护者复核公有领域声明与来源版本） |

V1.0 不做：评论点赞、阅读签到、自动版权判断、网页爬虫、云端原稿同步、多实例分布式同步、个性化推荐、私人收藏、复杂版权凭证录入后台（仅保留极简上下架）、3D 翻页、强制跳转城市故事、新的社交关系。

## 3. 用户流程（目标形态）

1. 匿名访问文学首页，看到当天一封信、最近七日与可展开的月历、档案。
2. 点开一封来信阅读正文，可「安静离开」，也可主动推开一扇窗去看真实公开城市故事。
3. 维护者运行 `pnpm seed:world-letters` 幂等导入声明式公有领域作品 → 满足公开资格后才可能出现于期刊；管理员在后台一键下架 / 恢复上线，公开读取即时生效。

## 4. 状态与规则

### 4.1 四类事实必须分开

1. **批准 / 声明依据**（`literary_approvals`；现行由 §4.6 声明式公有领域种子库幂等写入，旧 `approvals.json` / `rights/` 文件流已废弃）
2. **不可变版本**（`literary_versions`；旧文件同步留痕表 `literature_sync_records` 仅作为历史遗留保留）
3. **作品/版本允许公开**（`literary_public_grants`）
4. **某版本被选为某日期刊**（`literary_daily_issues` + `literary_daily_issue_revisions`）

任何一者都不能由另一者推断；审批通过不等于已同步，同步成功不等于允许公开，允许公开不等于当期推荐。

### 4.2 内容契约（现行声明式种子库见 §4.6）

- 现行内容源位于 `apps/api/prisma/seeds/world-letters/`（旧文件同步根目录配置与工具已于 `ROLES-P0-11` / `GOV-P2-01` 移除）；工具不得写入 Web 静态资源目录。
- 作品正文承载纯 Markdown，不得混入 `approved` / `published` / `status` / `sha256` / `rights` 等业务状态字段。
- 同一批次重复 `workId` 一律拒绝。
- 正文不允许原始 HTML；空正文、超长正文一律拒绝。

### 4.3 审批与授权

- 审批绑定 `workId + contentHash + scope`，`scope` 为 `ORIGINAL_TEXT` / `TRANSLATION`。
- 原文与译文的使用依据独立：展示语言与原作语言不同时，两个 scope 都必须有有效批准。
- 授权可设置到期时间；过期或被撤回的版本立即失去公开资格。
- 撤回优先于批准；历史版本与历史期刊不得绕过撤回。

### 4.4 本地候选整理器（已废弃，历史规则）

> 工具已移除；以下仅为历史约束记录，不再是当前实现。

- 输入只接受维护者提供的 TXT / HTML / EPUB；不访问网络、不爬取、不调用第三方云服务。
- 提取正文、章节、段落、诗行与节选边界；无法可靠解析时失败，不跳过内容。
- 生成 `review/<workId>.candidate.md`、`<workId>.source.json`，缺字段时只生成 `<workId>.bibliography.md`（不含正文）。
- 来源记录必须包含原始来源 URL、书目版本、获取时间、原文件哈希与格式。
- 作者、译者、来源与版本只能来自清单或材料；未知字段标记“待人工核验”。
- 心境建议最多 3 条且标记未核验；AI 建议导读单独成文件，绝不并入正文。
- 只允许写 `review/`（以及工具自身的 `incoming/` 输入区）；不得写 `approved/`、`rights/`、`approvals.json` 或数据库。

### 4.5 人工审批与撤回（已废弃，历史规则）

> 文件审批工具已移除；审批事实仍由 `literary_approvals` 承载，种子库以 `PUBLIC_DOMAIN` 声明幂等写入。以下仅为历史约束记录。

- 批准前必须检查：候选稿、来源记录哈希一致、Markdown 契约、原文/译文各自的私有证据与有效期。
- 批准绑定候选 Markdown 原始字节 SHA-256；文件编辑后旧哈希失配，必须重新整理并生成新版本。
- 批准写入顺序：暂存文件 → 数据库事务（版本/审批/公开资格/当前指针/审计）→ 原子发布 `approved/<workId>.md` → 原子写 `approvals.json`。
- 重新批准生成新版本，旧版本保留但公开资格被撤销；不得覆盖不可变正文。
- 撤回顺序：数据库先撤销公开资格（并登记当期期刊 `WITHDRAW` 修订）→ 归档本地文件 → 追加撤回记录。
- 数据库失败不得报告撤回成功，也不得仅凭移动文件宣称下架。
- 审批、撤回、期刊替换与补偿操作写入只追加的 `literature_audit_records`。
- `approvals.json` 条目在冻结字段上追加 `file` 与 `status`；旧条目缺少这两个字段仍可读取。

### 4.6 声明式公有领域种子库（ROLES-P0-11，替换原文件增量同步）

- 内容源是仓库内 `apps/api/prisma/seeds/world-letters/`：`works.json`（30–60 篇，当前 36 篇）与 `static-embeddings.json`（按 `workId` 索引的离线预计算 1536 维 L2 归一化静态向量）。
- 每篇必须声明 `author`、`public_domain_basis`、`license_ref`、`publish_date`、`sourceEdition`；`displayLanguage === originalLanguage`（`zh-Hans` 或 `en`）；正文纯 Markdown、无 HTML；覆盖全部 8 类心境与 4 类体裁。
- `pnpm seed:world-letters`（`apps/api/scripts/seed-world-letters.mts`）幂等导入：维护作品声明元信息；`(workId, contentHash)` 不存在才创建不可变版本（`contentHash` 为正文 UTF-8 的 SHA-256）；参数化 SQL 写入 `static_embedding`；审批与公开授权只在缺失时创建。
- **绝不复活已下架作品**：已存在的 `LiteraryPublicGrant` 不覆盖 `revokedAt`，已存在的 `LiteraryApproval` 不重置 `withdrawnAt`；上一当前版本授权已被撤销时，正文微调产生的新版本授权继承 `revokedAt`（不另写审计）。
- 导入过程零外部 Embedding API 调用；向量全部来自离线预计算文件；向量写入带值比较条件，重跑不产生空写。
- 当日 UTC `DailyIssue` 不存在时，按种子顺序选择首个公开授权有效且 `ORIGINAL_TEXT` 审批未撤回、未过期的作品创建；全部失权则跳过创建；并发唯一冲突（P2002）幂等返回，不覆盖既有效期刊。
- Worker 保留 `LiteratureScanScheduler`（UTC 00/30）只调用 `ensureCurrentIssue`；原 `LiteratureSyncService`、`apps/api/src/tools/sync-literature.ts` 与 `literature:sync` 脚本已移除；`literature_sync_records` 表作为历史遗留保留。
- 域校验（`domain/world-letters-seed.ts`）拒绝条目数越界、重复 / 非法 `workId`、缺失公有领域元信息、语言不一致、含 HTML 正文与维度错误 / 零 / 非有限 / 非单位向量。

### 4.7 每日轮换与文学日历（TASK-LIT-05）

- 期刊日期为 UTC 自然日；`literary_daily_issues.issue_date` 唯一。
- 只有 Worker 在启动与每次半点调度调用 `ensureCurrentIssue`；公开读取只读。
- 已存在有效期刊时不得重新洗牌；同日新增作品、重启、刷新都不改变当前版本。
- 只生成当前 UTC 日期，不为停机期间遗漏日期补造期刊。
- 候选资格（硬约束）：正式审批有效、已同步、公开资格有效、正文安全、未撤回/未失权/未过期；同一作品只占一个候选。
- 确定性排序：从未入选 → 最久未推荐 → 避开最近三期作者 → 避开最近三期文体 → `workId` 字典序。
- 冷却天数使用 `LITERATURE_ROTATION_COOLDOWN_DAYS`，默认 30；候选不足时只放宽软约束。
- 当前期刊版本失效时：有合法替补则追加 `REPLACE` 修订；无替补则追加一次 `WITHDRAW`，返回 `UNAVAILABLE`。
- 历史期刊不重排、不替补；版本更新不改变历史期刊。
- 期刊 API 不返回正文；未来日期不可读取。

### 4.8 前端体验（TASK-LIT-06）

- 路由保持 `/discover` 为城市故事站，新增 `/discover/literature`、`/discover/literature/archive`、`/discover/literature/:workId`；不新增全站主导航。
- 发现分栏增加“世界来信”，与原故事站、地图并列。
- 首页：真实当期封面、七日日期栏、原位展开月历、最近期刊、档案入口；日期点击只更新封面预览。
- 月历来自期刊 API；未来日期禁用，空日期显示明确状态；展开/收起保持选中日期。
- 档案支持文体/心境筛选、URL 同步与游标分页；从详情返回恢复筛选上下文。
- 详情只渲染后端返回的 Markdown，按文本块渲染，不使用 `v-html`；危险 HTML 不会执行。
- 正文限制行宽，保留段落与诗歌换行；页尾显示正文结束、来源版本、语言与版本标识。
- 故事窗位置保留为不可点击占位，TASK-LIT-07 再实现。
- 所有页面覆盖加载、空态、当日无刊、历史空态、撤回/不可读、网络失败与筛选无结果。
- 响应式覆盖 1440/1280/1024/768/390，无横向溢出；键盘、焦点与 reduced-motion 可用。

### 4.9 远方的一扇窗（TASK-LIT-07）

- 固定映射八类文学心境到现有 Story `topicTags` 的精确词，不新建标签体系；无匹配时明确空态。
- 只调用现有匿名公开 `GET /api/v1/stories?topic=`，不读待审、撤回、未公开故事，不复制 Story 可见性逻辑。
- 默认收起；用户点击“去城市里看看”后才请求故事；一次只展示一篇。
- 预览只含城市、标题、心境说明、摘要与“阅读完整故事”，不含作者联系方式、热度、共途邀请。
- “换一扇窗”排除本次会话已看故事；全部看完、无匹配、API 失败均有明确状态。
- 异步请求使用序号丢弃旧响应；关闭窗口后迟到响应不得回填。
- 窗口展开、已选故事与已看 ID 写入阅读页 URL 查询参数；返回时重新校验故事仍公开，失权则清除预览。
- 点击“阅读完整故事”进入既有 `/discover/stories/:id`；返回时恢复展开状态与已选故事，并尝试恢复滚动位置。
- 故事详情的共途邀请仍由原有权限与开关控制，故事窗不新增邀请入口。

## 5. 数据模型（已落库）

| 表 | 关键字段 | 约束 |
|---|---|---|
| `literary_works` | `work_id`, `title`, `author_name`, `original_language`, `display_language`, `form`, `mood`, `current_version_id`, `public_domain_basis?`, `license_ref?`, `publish_date?` | `work_id` 唯一；当前版本必须属于同一作品 |
| `literary_versions` | `work_id`, `content_hash`, `schema_version`, `content_body`, `source_path`, `source_edition`, `static_embedding?`（vector(1536)，离线写入） | `(work_id, content_hash)` 唯一；正文与来源不可更新（`static_embedding` 除外）；版本不可删除 |
| `literary_approvals` | `version_id`, `work_id`, `scope`, `content_hash`, `rights_type`, `evidence_key`, `approved_by`, `approved_at`, `expires_at`, `withdrawn_at` | `(version_id, scope)` 唯一；哈希与作品必须与版本一致 |
| `literary_public_grants` | `version_id`, `work_id`, `granted_at`, `expires_at`, `revoked_at` | 每版本一条；作品必须与版本一致 |
| `literary_daily_issues` | `issue_date`, `current_revision_id` | UTC 日期唯一；当前修订必须属于本期刊 |
| `literary_daily_issue_revisions` | `issue_id`, `revision_number`, `action`, `version_id`, `reason` | `(issue_id, revision_number)` 唯一；只追加；`WITHDRAW` 不带版本 |
| `literature_sync_records` | `work_id?`, `content_hash?`, `source_path`, `status`, `detail`, `scanned_at` | 只追加；不存正文片段 |

枚举：`LiteraryForm`（ESSAY/POEM/LETTER/EXCERPT）、`LiteraryMood`（8 类）、`LiteraryRightsScope`、`LiteraryRightsType`、`LiterarySyncStatus`（历史遗留）、`DailyIssueRevisionAction`、`LiteratureAuditAction`（APPROVE/WITHDRAW/TAKEDOWN/RESTORE）。

Front Matter 与审批/证据的字段、长度与错误码见 `apps/api/src/modules/literature/domain/`。

## 6. API

### 6.1 档案与详情（TASK-LIT-03，匿名只读）

- `GET /api/v1/literature`：已发布档案；支持 `form`、`mood`、`cursor`、`limit`（接受大写机器值与小写 slug，内联校验当前版本与有效公开授权）。
- `GET /api/v1/literature/{workId}`：公开详情；只返回当前有效公开版本。
- `GET /api/v1/literature/{workId}/similar`：离线静态相似推荐（`ROLES-P1-04` / `U-10`，匿名与登录态同响应）；仅基于随种子库预写入的 `static_embedding` `<=>` 余弦距离或 `mood`/`form` 标签回退返回至多 4 篇当前授权有效的公开相似作品，零线上 Embedding API 调用且不返回向量或距离分。

规则：

- 公开资格唯一谓词：公开资格未撤销且未过期（`domain/literature-visibility.ts`）。
- 未批准、未发布、撤回、授权失效与不存在统一 404，不暴露存在性。
- URL 只接受 `workId`；`versionId` 只作为响应标识，历史版本参数不能绕过当前资格。
- 列表不查询正文；详情正文为 Markdown，读取侧兜底拒绝 HTML。
- 以上三个公开端点均返回 `Cache-Control: no-store`，服务端不缓存；撤回 / 下架事务提交后立即 404 或过滤不可见。

### 6.2 期刊与日历（TASK-LIT-05，匿名只读）

- `GET /api/v1/literature/issues/current`
- `GET /api/v1/literature/issues/recent?limit=7`
- `GET /api/v1/literature/issues/calendar?month=YYYY-MM`
- `GET /api/v1/literature/issues/{date}`（YYYY-MM-DD）

规则：

- 期刊日期为 UTC 自然日，每个日期最多一条期刊记录。
- 期刊生成只发生在 Worker；读取不会重新选稿。
- 未来日期 404；日历对未来日期返回 `FUTURE`。
- 期刊响应不含正文；正文仍需经 `/literature/{workId}` 的公开资格校验。
- 状态为 `PUBLISHED / UNAVAILABLE / EMPTY`，日历额外有 `FUTURE`。

### 6.3 后台上下架（ROLES-P0-11，仅管理员）

- `GET /api/v1/admin/literature`：作品列表（标题、作者、公有领域依据、许可、年代、上线状态、静态向量存在性）；支持 `status=ONLINE|TAKEN_DOWN` 与 `query` 检索。
- `POST /api/v1/admin/literature/{workId}/takedown`：事务内行锁后撤销当前版本公开授权（`revokedAt >= grantedAt`），写入只追加 `TAKEDOWN` 审计；不存在 / 无版本 404，已下架 409。
- `POST /api/v1/admin/literature/{workId}/restore`：恢复当前版本公开授权（并恢复被撤回的审批），写入只追加 `RESTORE` 审计；不存在 / 无版本 404，已上线 409。
- 守卫：`AdminAuthGuard + AdminRolesGuard`（`SUPER_ADMIN` / `CONTENT_MODERATOR`）；C 端会话与匿名请求 401。
- 下架后公开档案列表与详情即时 404（公开资格唯一谓词不变）；恢复后即时恢复；重跑种子脚本不改变管理员处置结果。

### 6.4 边界

- 不提供 `GET /api/v1/literature/{workId}/window` 专用端点；「远方的一扇窗」是 Web 侧组合，只调用既有公开 Story API（TASK-LIT-07 已实现）。

公开 DTO 永久不含：来源路径、版权证据、审批人、内部主键。

## 7. 权限与异常

- 文学公开读取为匿名只读；写入路径只有声明式种子脚本与管理员上下架（§6.3），角色不构成私人内容直通权限。
- 文学模块不得读取明信片、共途、纪念册或信友数据推断心境。
- 故事窗只能经 `ApprovedStoryReader` 读取公开故事，禁止另写可见性条件。
- 审批、公开资格与期刊选择只允许后续受控工具写入，角色不构成私人内容直通权限。

## 8. 可验证验收（TASK-LIT-01）

- AC-01 合法 Front Matter 解析出全部字段，哈希等于原始字节 SHA-256。
- AC-02 必填字段缺失、正文为空、非法文体/心境、非法 YAML、重复键均拒绝。
- AC-03 正文 HTML 被拒绝；普通小于号不受影响。
- AC-04 文件名与 `workId` 不一致、批次重复 `workId` 均拒绝。
- AC-05 审批清单版本、唯一性、到期时间、证据路径越界均拒绝。
- AC-06 原文/译文 scope 独立校验，撤回与过期优先。
- AC-07 私有证据的 `workId`/哈希/`scope` 必须与请求一致。
- AC-08 数据库唯一约束生效（`work_id`、`(work_id, hash)`、`issue_date`）。
- AC-09 版本正文不可 UPDATE/DELETE；期刊修订只追加。
- AC-10 审批哈希/作品、公开资格作品、期刊当前修订的关系由数据库兜底。
- AC-11 迁移在隔离测试库可重复应用，且与 Prisma schema 无漂移。
- AC-12 TXT / HTML / EPUB 转换保留段落、章节顺序与诗歌换行；异常格式明确失败。
- AC-13 候选 Markdown 通过 TASK-LIT-01 Schema 自校验，正文与原始材料段落一致。
- AC-14 来源记录包含来源 URL、书目版本、获取时间、原文件哈希与格式。
- AC-15 缺字段时只生成书目草案，不复制正文；未知字段标记“待人工核验”。
- AC-16 重复作品被报告，同 ID 不同内容拒绝覆盖。
- AC-17 整理器只写 `review/`，不触碰 `approved/`、`rights/`、`approvals.json` 与数据库。
- AC-18 心境建议最多 3 条且标记未核验；AI 导读单独成文件。
- AC-19 未获批准的候选不会写入批准文件、数据库版本或公开资格。
- AC-20 批准记录与数据库版本绑定同一 SHA-256；改动一个字节即产生新哈希。
- AC-21 缺少任一 scope 的私有证据或授权过期时不能批准。
- AC-22 路径穿越、符号链接越界被拒绝。
- AC-23 并发审批被锁串行化；审批清单中断写入不破坏原文件。
- AC-24 重新批准生成新版本并撤销旧公开资格，旧版本正文不被覆盖。
- AC-25 撤回先撤销数据库公开资格，再归档文件与追加记录；期间公开读取立即失效。
- AC-26 数据库失败时撤回不报告成功，本地文件不移动。
- AC-27 当期期刊引用被撤回版本时追加 `WITHDRAW` 修订。
- AC-28 审批/撤回审计只允许追加，不可更新或删除。
- AC-29 AI 不得以自身署名执行正式批准或撤回。
- AC-30 已发布且公开资格有效的作品可匿名读取列表与详情。
- AC-31 未批准、未发布、撤回、授权失效与不存在的作品统一 404。
- AC-32 历史版本参数不会返回旧正文，也不会绕过当前公开资格。
- AC-33 文体/心境筛选正确，非法筛选返回 422。
- AC-34 游标分页稳定、无重复，排序为 `grantedAt DESC, versionId DESC`。
- AC-35 列表 DTO 不含正文、审批、路径或证据字段。
- AC-36 含 HTML 的正文不会通过详情泄露。
- AC-37 撤回后下一次请求立即 404，响应禁用缓存。
- AC-38 OpenAPI 与生成的 API Client 逐字节一致。
- AC-39 Worker 启动立即扫描一次，之后按 UTC 00/30 调度。
- AC-40 同一进程内扫描不重叠；关闭后不再调度。
- AC-41 合法批准文件精确入库，重复扫描幂等。
- AC-42 正文修改后旧批准不适用于新哈希，不产生新版。
- AC-43 单文件错误隔离，不阻塞其他文件。
- AC-44 数据库事务失败整体回滚，不留下半成品。
- AC-45 中断后重启可补全缺失的公开资格且不重复建版本。
- AC-46 目录/清单/文件异常不触发批量撤回。
- AC-47 扫描期间审批清单变化时跳过写入。
- AC-48 日志与同步记录不含完整正文或私有证据。
- AC-49 每个 UTC 日期最多一条期刊记录，且只生成当前日期。
- AC-50 同一日期重复 ensure、Worker 重启与同日新增作品都不重新洗牌。
- AC-51 期刊只引用不可变版本，版本更新不改变当日与历史期刊。
- AC-52 候选资格同时满足审批、同步、公开资格、正文安全与有效期；不合格作品不进入候选。
- AC-53 确定性排序遵守“从未入选 → 最久未推荐 → 作者 → 文体 → workId”。
- AC-54 候选不足时只放宽软约束，不放宽公开资格；冷却默认 30 天且可配置。
- AC-55 当前期刊版本失效时按合法替补追加 `REPLACE`，无替补追加一次 `WITHDRAW`。
- AC-56 撤回/失权后公开正文立即不可读，不等 Worker。
- AC-57 历史期刊不重排、不替补，未来日期 404。
- AC-58 同日并发 ensure 只产生一条期刊与一条初始修订。
- AC-59 期刊/日历 DTO 不含正文、路径、审批或证据。
- AC-60 OpenAPI 与 API Client 在新增期刊路由后仍逐字节一致。
- AC-61 世界来信位于 Discover 子栏目，四个主导航与 `/discover` 故事入口不变。
- AC-62 `/discover/literature/archive` 不会被 `:workId` 动态路由误匹配。
- AC-63 首页展示真实当期标题、作者、文体与期刊日期；无刊时明确空态。
- AC-64 点击七日日期只更新封面，不自动跳转阅读页。
- AC-65 月历展开/收起保持选中日期；未来日期不可点击。
- AC-66 档案筛选与 URL 同步，返回详情后恢复筛选上下文。
- AC-67 详情只渲染安全文本块，不执行 HTML/脚本。
- AC-68 撤回/不可读作品不显示正文。
- AC-69 1440/1280/1024/768/390 无横向溢出，键盘与 reduced-motion 可用。
- AC-70 原城市故事站与世界地图路由仍正常。
- AC-71 故事窗默认收起，未点击前不发起故事请求。
- AC-72 只展示现有公开 Story API 返回的合法故事，待审、撤回、未公开故事不出现。
- AC-73 八类心境均有固定主题词映射；无匹配时返回明确空态，不回退无关故事。
- AC-74 一次只展示一篇；“换一扇窗”排除本次会话已看 ID，全部看完有明确状态。
- AC-75 收起窗口不跳转，不自动加载下一篇。
- AC-76 快速更换或关闭后，旧请求不得覆盖新故事。
- AC-77 “阅读完整故事”进入既有故事详情；返回时恢复展开状态与已选故事。
- AC-78 预览不展示共途邀请、联系方式、热度或私人资料。
- AC-79 预览后或返回时故事失权，立即清除预览正文并显示不可用状态。
- AC-80 原故事可见性与共途邀请权限不变。
- AC-81 综合验收覆盖内容可信性、同步可靠性、期刊、前端流程与原业务回归，且失败/跳过单独记录。
- AC-82 半写入文件的 size/mtime/inode 变化直接触发 `FILE_UNSTABLE`，不误导入。
- AC-83 原创长文在 390px 与 1440px 保留段落、可完整读至结尾且无横向溢出。
- AC-84 测试作品与真实作品严格区分；无真实批准作品时不得宣布正式发布就绪。
- AC-85 发布门槛必须要求真实来源、私有版权证据与人类正式批准，不能由 AI 或测试数据代替。

> AC-39～AC-48 是原文件同步链路的历史验收；同步服务随 ROLES-P0-11 移除后，由 AC-86～AC-90 取代。

- AC-86 `pnpm seed:world-letters` 重复执行幂等：作品 / 版本 / 审批 / 授权 / 当日期刊不重复创建，全程零外部 fetch / Embedding API 调用；当日期刊只选公开授权有效的作品，全部失权时跳过创建。
- AC-87 种子库 30–60 篇，`workId` 唯一且格式合法，公有领域依据 / 许可 / 年代非空，正文无 HTML，覆盖 8 类心境与 4 类体裁；静态向量为 1536 维有限非零单位向量且与离线确定性算法一致。
- AC-88 管理员一键下架后公开档案列表与详情即时 404，`literature_audit_records` 追加 `TAKEDOWN`（数据库禁止改删）；重复下架 409；重跑种子不复活已下架作品。
- AC-89 恢复上线后公开读取即时恢复，审计追加 `RESTORE`，被撤回的审批一并恢复；重复恢复 409。
- AC-90 匿名与 C 端会话访问后台上下架接口 401；`SUPER_ADMIN` 与 `CONTENT_MODERATOR` 均可操作；不存在 / 非法 `workId` 统一 404。
- AC-91 `GET /api/v1/literature/{workId}/similar` 仅基于 `static_embedding` `<=>` 余弦距离（或 `mood`/`form` 回退）返回至多 4 篇公开相似作品，全程零外部 Embedding API / `fetch` 调用、零跨模块个人向量或距离分泄漏；匿名与登录态响应一致并带 `Cache-Control: no-store`。
- AC-92 列表、详情与相似推荐统一内联当前版本指针与有效 `LiteraryPublicGrant`（未撤销且未过期）；`A-04` 下架后立即从相似推荐与档案列表/详情消失（404），旧版本历史授权不幽灵泄漏，且每日期刊周期不受影响。
- AC-93 `LiteratureArchiveView.vue` 支持文体/心境快捷筛选与 URL 同步（草稿与已生效条件隔离），`LiteratureDetailView.vue` 底部展示「相似心境 · 关联阅读」卡片区并支持切换作品、独立重试与 390px/1440px 无横向溢出。

## 9. 依赖与非目标

- 依赖：现有 Prisma 迁移规范、`Timestamptz(3)`、`@@map`、隔离测试库与既有质量门禁。
- 非目标：评论点赞、阅读签到、自动版权判断、网页爬虫、云端原稿同步、多实例分布式同步、个性化推荐、私人收藏、复杂版权凭证录入后台（仅保留极简上下架）、3D 翻页、强制跳转城市故事、新的社交关系或私信权限。
- 跨模块约束：不读取私人明信片 / 共途 / 纪念册 / 信友数据推断心境；不复制 StoryModule 的公开可见性规则；不修改 Story / Postcard / Passage 审核与邀请权限。

## 10. 综合验收与发布门槛（TASK-LIT-08）

- 自动化验收必须包含：lint、typecheck、build、CSS/体积护栏、API/Web 单元、集成、契约、架构、E2E、视觉、smoke、Prisma validate / migrate status / migrate diff。
- 内容可信性、导入幂等性、日期轮换、前端流程与原业务回归必须分别有测试证据；失败与跳过必须单独记录。
- 原创测试数据可用于验证链路，但不得冒充真实文学推荐或真实版权审批。
- 正式公开发布的必要条件：维护者复核声明式种子库的公有领域依据与来源版本（当前 36 篇均为公有领域经典并附 `public_domain_basis` / `license_ref` / `publish_date` 声明）；在隔离/预发布环境复核公开读取、下架即时失效与恢复上线。
- 种子库声明由维护者负责核验；功能验收通过不等于每篇作品的公有领域声明已经人工复核。

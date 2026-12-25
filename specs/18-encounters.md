# 18 · 个性化头像与相遇推荐（AVATAR / ENCOUNTER）

**优先级：P1** · 归属：ProfileModule / EncounterModule / PassageModule / Web 设置与发现

> 实现状态（2026-12-24 更新）：任务 A「定制头像」、任务 B「初版相遇推荐与偏好」、`OL-01`「名片冷启动 + 两阶段匹配引擎」及 `ROLES-P0-07`（`U-07` 统一 `pgvector` 日级快照分页推荐 + 偏好每日限次）均已实现并验收；推荐卡复用 `UserAvatar` 组件与确定性默认头像。
>
> **废弃收口（roles-p0）**：「公开信（Open Letter）与受控主动探索」路线（原 OL-02 / OL-03）**已废弃，不再实施**，由 `docs/roles_dev_spec.md` [`U-07`](../docs/roles_dev_spec.md)（统一 `pgvector` 日级快照语义推荐）与 `G-02`（受限交互登录引导与统一降级）取代；[ADR-0014](../docs/adr/0014-open-letters-and-ranked-discovery.md) 已标记废弃，决策见 [ADR-0016](../docs/adr/0016-unified-pgvector-and-privacy-boundary.md)。见下方 `ENC-14` 各节废弃标注。代码见 `apps/api/src/modules/{profile,encounter,embedding}/`、`apps/web/src/features/{settings,discover}/`、`apps/web/src/shared/ui/UserAvatar.vue`。

## ENC-01 问题与目标

**问题**：用户目前只能用昵称表达自己，缺少统一的视觉形象；陌生人相遇只有"读故事→邀请作者"一条路，想认识远方的人却没有低压力、可控的入口。

**目标**：
- 让用户用最少信息组合一个有亲和力、风格统一的**定制头像**，在所有身份展示点一致生效。
- 让用户通过**相遇偏好**声明"谁可以与我相遇"，系统每日给出少量、无排名的**相遇推荐**，由用户自己发起共途邀请、对方接受后才成立共途。

**核心边界**：推荐不是搜索、不是用户目录、不是算法喂养；头像不是上传照片、不是 AI 生成。两者都不得破坏既有共途/信友/封锁/隐私不变量。

## ENC-02 范围与优先级

| 任务 | 内容 | 优先级 | 依赖 |
|---|---|---|---|
| A · 定制头像 | 部件库 + 组合存储 + `UserAvatar` 组件 + 定制器页 + 各展示点接入 + 默认头像 | P1 | 无（LIT-08 验收先行） |
| B · 相遇推荐与偏好 | Profile 字段扩展 + 偏好 + 候选池 + 每日推荐 + 相遇邀请来源 + 发现子栏目 + 设置区块 | P1 | 任务 A |

两个任务都必须附带可验证验收、契约同步与旧回归。CSS 预算由 `pnpm check:web-bundle` 把关（阈值单一来源 `scripts/check-web-bundle.mjs`，最新实测见 `tasks/current.md`）：定制器走独立路由代码分割，新增样式前先看余量（见 `docs/testing.md` 体积门禁）。

## ENC-03 用户故事

**定制头像（任务 A）**
1. 作为用户，我想在设置页看到当前头像并进入定制器，以便开始个性化。
2. 作为用户，我想按维度（脸型/眼睛/眉毛/嘴型/发型/配饰/上衣/背景）选择部件，以便组合出我的形象。
3. 作为用户，我想为点缀部位选择橙/电光蓝/柠檬黄等色板，以便在黑白灰主体上加个性。
4. 作为用户，我想实时预览组合效果，以便保存前确认。
5. 作为用户，我想保存组合并在刷新后仍然保留，以便形象稳定。
6. 作为用户，我想一键恢复默认头像，以便放弃定制。
7. 作为未定制用户，我想自动拥有一个与他人不同的默认头像，以便无需选择也有形象。
8. 作为用户，我想我的头像在故事作者、共途对方、信友卡片、明信片署名、推荐卡、公开资料与设置页一致显示，以便形象统一。
9. 作为匿名故事作者，我想我的故事仍显示匿名标识而非头像，以便匿名授权不被破坏。
10. 作为用户，我想我的旧头像在部件库扩充后仍然正常显示，以便形象不失效。
11. 作为平台，我想只接受白名单内的部件与色板组合，以便任意组合天然合规、无需逐张审核。
12. 作为用户，我想定制器在 390px 与键盘下可用、尊重 reduced-motion，以便无障碍使用。

**相遇偏好（任务 B）**
13. 作为用户，我想用一个开关声明是否参与相遇推荐（双向：可被推荐 + 可浏览），以便互惠地控制曝光。
14. 作为用户，我想设置性别范围与年龄段范围，以便只与符合期望的人相遇。
15. 作为用户，我想选择语言与感兴趣话题，以便遇到能通信、有共同话题的人。
16. 作为用户，我想排除若干城市，以便不与特定地区的人相遇。
17. 作为用户，我想我的性别与年龄永不展示给他人，以便隐私只用于过滤。
18. 作为用户，我想在接信状态非 OPEN 时推荐整体休眠但偏好保留，以便休息时不被打扰、恢复后自动生效。
19. 作为未填性别/年龄的用户，我想只出现在该维度"不限"的用户池中，以便我的不透露被尊重。

**相遇推荐与邀请（任务 B）**
20. 作为用户，我想在发现导航的「相遇」页看到当日推荐候选池快照（默认每页 12 张、可加载更多，上限 50），以便低压力地认识远方的人。
21. 作为用户，我想当日刷新看到同样的卡片、次日换新，以便节奏稳定、不被无限刷新喂养。
22. 作为用户，我想推荐卡只含头像/昵称/城市/语言/话题，看不到在线状态、性别、年龄，以便双方隐私对等。
23. 作为用户，我想池子不足时看到诚实空态而非凑数，以便信任推荐。
24. 作为用户，我想从推荐卡发起共途邀请（只带主题），以便表达相遇意愿。
25. 作为被推荐者，我想只有我开启参与开关时才可能收到相遇邀请，以便授权被尊重。
26. 作为接收者，我想接受邀请后才成立共途，以便不被单方替我同意。
27. 作为用户，我想拒绝过我邀请的人不再被推荐给我（双向），以便不被反复打扰。
28. 作为用户，我想已看过的卡 30 天内不重复，以便新鲜感。
29. 作为用户，我想相遇邀请与故事/续程/信友邀请共享每日 2 次限额，以便防骚扰。
30. 作为用户，我想封锁立即使双方互相从推荐池消失，以便安全优先。
31. 作为用户，我想已有未归档共途或待回应邀请的人不出现在推荐里，以便避免重复与冲突。
32. 作为平台，我想推荐查询不返回邮箱、坐标、角色、接信状态或同意方向，以便数据最小化。

## ENC-04 定制头像规则（任务 A）

- **机制**：程序化 SVG 部件拼装（ADR-0002）。代码绘制几何部件，用户组合；**不接受任意 SVG 或图片上传，不调用 AI 生成**。
- **风格**：人物主体黑白灰、深灰粗轮廓线；橙/电光蓝/柠檬黄**仅用于点缀**（配饰、上衣、背景几何形）；半身人物、圆形构图、纯净背景；无写实光影、无复杂纹理。
- **部件维度**：`face / eyes / brows / mouth / hair / accessory / top / background`。`accessory` 可为空（无配饰），其余维度必有部件。
- **组合描述**：`{ version, parts: { 每维度一个部件 ID }, colors: { 各点缀槽位色板索引 } }`。轮廓色固定深灰，不可选。
- **校验**：服务端校验 `version` 受支持、维度齐全、部件 ID 属于该维度白名单、色板索引在范围内；非法组合 422 `VALIDATION_ERROR`。维度必须齐全，缺维度视为非法组合（与 AC-02 一致）。
- **部件库演进**：部件 ID 与色板**只增不删**；旧组合永远可渲染。组合描述记录部件库 `version`。
- **默认头像**：`avatar IS NULL` 时，前端按 `userId` 哈希确定性生成默认组合（纯函数，可单测）；服务端不存默认值。公开故事等不暴露 `userId` 的场景由 `ProfileReader.findResolvedAvatars` 服务端解析（与前端同一算法）。
- **审核边界**：部件库白名单即审核（SAFETY-02 允许的"可审计规则"）；部件上线前人工预审一次，任意合法组合天然合规，无需逐张人工审核。
- **展示**：所有身份展示点统一使用共享 `UserAvatar` 组件（`composition ?? defaultFor(userId)`）；匿名故事仍显示匿名标识，不显示头像。
- **定制器**：独立路由 `/settings/avatar`（代码分割）；维度选择 + 色板 + 实时预览 + 保存 + 恢复默认；设置页顶部显示当前头像与入口。

## ENC-05 相遇偏好规则（任务 B）

- **参与开关**（`participate`，默认 `false`，opt-in）：开启 = 进入推荐候选池（可被推荐、被陌生人邀请）**且**可浏览每日推荐；关闭 = 既不进池也不浏览。一个开关控制双向，无"只看不被看"。
- **休眠**：`receptionMode ≠ OPEN`、`participate = false` 或未设城市时，推荐整体休眠；偏好保留，条件恢复后自动生效。休眠不删除任何历史。
- **性别**（`gender`，可选）：`FEMALE / MALE / NON_BINARY / UNDISCLOSED`；默认未填（`NULL`）。`NULL` 与 `UNDISCLOSED` 过滤语义相同。
- **年龄段**（`ageBand`，可选）：`AGE_18_24 / AGE_25_34 / AGE_35_44 / AGE_45_54 / AGE_55_PLUS`；默认未填。产品已是成年人自声明，**不设未成年档、不收集精确生日**。
- **范围选择**：性别范围/年龄范围 = 多选若干档；不选 = 不限。
- **只进不出**：`gender`、`ageBand` 仅用于服务端过滤判断；**任何非本人接口都不返回**，推荐卡与公开资料永不展示。
- **语言**（`languages`）：BCP 47 多选，常见语言列表（附录 B），上限 5；未选 = 不限。
- **话题**（`topicTags`）：固定词表多选（附录 A，2026-11-12 整体替换为通用兴趣词），上限 5；未选 = 不限。词表只增不删；不把故事自由标签改成枚举。
- **设置页呈现**（2026-11-12 交互调整）：语言、想遇到的性别、想遇到的年龄段改为「下拉添加一项 + 已选可移除标签」，添加后下拉回到「不限」，已选项不再出现在下拉中；话题改为可切换胶囊按钮（`aria-pressed`），选满 5 项后未选项禁用。上限、词表、提交字段与匹配规则不变，仅改变呈现方式。
- **排除地区**（`excludedCityIds`）：城市级多选（现有城市目录），上限 10；**单向生效**——我的排除决定我看到谁，对方的排除决定我被谁看到。不收集精确位置。
- **写入**：全部偏好经 `PATCH /profile/me` 扩展 DTO 白名单；客户端不能提交他人 ID 或角色。

## ENC-06 候选池与每日推荐（任务 B）

**候选池谓词**（纯函数，全部硬过滤，无权重排序；对方须全部满足）：
1. 对方 ≠ 我；对方 `participate = true`、`receptionMode = OPEN`、已设城市。
2. 浏览资格前置：我 `participate = true`、`OPEN`、已设城市。
3. 性别/年龄双向范围匹配：我未选 = 不限；对方未填/不透露 → 仅当我该维度不限时才匹配；反向对称。
4. 语言匹配：任一方未选 = 不限，否则交集非空。
5. 话题匹配（U-07 方案 A）：字面 `topicTags` 交集**不再是硬过滤**——零重合但 bio 语义相近的候选进入 Stage 2 由 pgvector 余弦排序；`excludedTopicTags` 双向排除仍为硬过滤。
6. 地区匹配：对方城市 ∉ 我的排除列表 ∧ 我的城市 ∉ 对方排除列表。
7. 双向无封锁。
8. 该对用户无未归档共途、无待回应（PENDING）邀请。
9. 任一方向曾拒绝另一方发起的邀请 → **双向永久排除**。
10. 30 天内已向我展示过 → 排除（冷却）。

**每日选择**（ADR-0001）：
- 种子 = `hash(viewerId + ':' + UTC 日期)`，对候选池确定性洗牌取前 **3**；当日固定，刷新不重抽，无"换一批"、无无限刷新。
- 当日选择持久化到 `encounter_views`；当日再次请求读当日记录并**实时复核资格**，失格卡移除、**不补选**（可能 < 3）；次日重新选择。
- 池不足 3 就少推荐，池为空则诚实空态——有意设计，不是缺陷。
- 无任何排名（不按热度/活跃度/回复率/亲密度）；不引入推荐模型或特征存储。

**推荐卡字段**（`EncounterCard`）：`userId / nickname / avatar(组合或 null) / city{id,name,countryCode}|null / languages / topicTags`。**不含** gender、ageBand、receptionMode、在线状态、最后活跃、邮箱、坐标、角色。

## ENC-07 相遇邀请（第四来源，任务 B）

- 邀请仍是共途**唯一创建入口**；新增来源「相遇」，与故事/续程/信友并列。
- 相遇邀请经 `POST /api/v1/encounters/invitations`（EncounterModule 入口）发起，body `{ counterpartId, topic }`；EncounterModule 复核“当日推荐卡”后调用 PassageModule 导出的 `PassageInvitationService.createEncounter` 创建邀请。故事/续程/信友来源仍走既有入口。**入口放 EncounterModule 是为避免 Passage⇄Encounter 模块循环**（参照 TASK-017 信友入口先例）；这是对原“POST /invitations 三选一”设计的架构偏离。
- **防枚举**：`encounterCounterpartId` 必须是**当日推荐卡之一**（服务端复核），否则 404 `RESOURCE_NOT_ACCESSIBLE`；不能借任意 ID 试探陌生人。重复 PENDING/未归档共途的目标已被剔除出推荐池，故入口优先返回 404（与 ENC-10 “404 不枚举”一致）；409 仅在竞态下由 `createPending` 事务兜底。
- 被推荐者授权 = 参与开关开启（类比故事 `invite_opt_in`，用户级）。
- 复用既有规则：接收者 `OPEN` + `participate`（否则 403 `INVITATION_NOT_ALLOWED`）；封锁优先（403 `CONTACT_BLOCKED`）；同一对用户最多一个 PENDING（409）；已有未归档共途（409）；**每日 2 次邀请限额全来源共享**（429）；主题 1–80 字符（422）；7 天过期；接受事务创建 `ONE_OFF / ACTIVE` 共途与两名 `ALLOW` 参与者。
- 邀请阶段不创建明信片、不消耗寄信额度、不建立信友。
- `InvitationDto` 增加 `source`；相遇邀请 `story = null`、`previousPassage = null`；Web 邀请区域显示「来自相遇」。

## ENC-08 数据模型

- `profiles` 扩展：`avatar JSONB NULL`、`languages TEXT[] NOT NULL DEFAULT '{}'`、`topic_tags TEXT[] NOT NULL DEFAULT '{}'`、`gender` 枚举 NULL、`age_band` 枚举 NULL。`profiles.user_id` 唯一不变。
- 新表 `encounter_preferences`：`user_id UUID PK FK users`、`participate BOOLEAN NOT NULL DEFAULT false`、`excluded_city_ids UUID[] NOT NULL DEFAULT '{}'`、`gender_range Gender[] NOT NULL DEFAULT '{}'`、`age_band_range AgeBand[] NOT NULL DEFAULT '{}'`、`updated_at`。与 profiles 一对一，按需创建。
- 新表 `encounter_views`：`id`、`viewer_id`、`counterpart_id`、`shown_on DATE`（UTC）、`created_at`；唯一 `(viewer_id, counterpart_id, shown_on)`，索引 `(viewer_id, shown_on)`。只记录展示事实，不含正文。
- `passage_invitations` 扩展：新增 `source` 枚举 `STORY / CONTINUE / ENCOUNTER`（信友来源归 `CONTINUE`，因其复用续程）；既有行回填（`story_id` 非空 → `STORY`，否则 `CONTINUE`）；来源一致性约束：`STORY ↔ story_id 非空且 previous_passage_id 空`、`CONTINUE ↔ previous_passage_id 非空且 story_id 空`、`ENCOUNTER ↔ 两者均空`。相遇邀请接收者 = 被推荐人（既有 `receiver_id`）。
- 枚举：`Gender`、`AgeBand`（值见 ENC-05）。
- 不新增推荐排名/特征表；不新增正文列；迁移可空库重放、可重复应用无漂移。

## ENC-09 API 与契约

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/avatar/catalog` | 公开 | 部件目录 `{ version, slots[], palettes[] }`；定制器数据源，前后端部件一致性单一事实源 |
| GET | `/api/v1/profile/me` | 本人 | 增加 `avatar / languages / topicTags / gender / ageBand / encounterPreferences`（本人可见全部） |
| PATCH | `/api/v1/profile/me` | 本人 | DTO 白名单扩展上述字段；`avatar` 可为组合或 `null`（恢复默认）；非法组合/词表/范围 422 |
| GET | `/api/v1/encounters/daily` | 本人 | `{ active, reason?, cards[] }`；休眠 `reason ∈ NOT_OPEN / NOT_PARTICIPATING / NO_CITY`，`cards = []` |
| POST | `/api/v1/encounters/invitations` | 登录 | body `{ counterpartId, topic }`；目标须为当日推荐卡，校验见 ENC-07 |

- DTO、OpenAPI、`packages/api-client` 同步生成；`pnpm test:contract` 路径数增加且逐字节一致。
- 错误码沿用既有：401 `AUTH_REQUIRED`、403 `FORBIDDEN / CONTACT_BLOCKED / INVITATION_NOT_ALLOWED`、404 `RESOURCE_NOT_ACCESSIBLE`、409 `INVITATION_ALREADY_PENDING / INVITATION_STATE_CONFLICT`、422 `VALIDATION_ERROR`、429 `RATE_LIMITED`。
- 公开/他人接口永不返回 gender、ageBand、邮箱、坐标、角色、接信状态、同意方向。

## ENC-10 权限、隐私与异常

- 授权顺序遵循 SAFETY-05：认证 → 本人/关系 → 封锁/安全 → 公开授权或送达 → 数据最小化。
- 性别/年龄**只进不出**；推荐卡与公开资料不含；日志/审计不记录性别年龄明文用于非过滤目的。
- 封锁优先于推荐与邀请；解除封锁后按原偏好恢复候选资格。
- 404 不枚举：非当日推荐卡的邀请目标、非本人资源统一 404。
- 前端隐藏入口不构成权限控制；所有写接口服务端强制校验。
- 休眠/关闭不删除历史共途、信友、记忆与已送达信件。

## ENC-11 可验证验收

**任务 A · 定制头像**
- AC-01 保存合法组合后 `GET /profile/me` 与公开读取一致返回；刷新保留。（HTTP 集成）
- AC-02 非法部件 ID / 越界色板 / 缺维度 / 非法 version → 422，不落库。（HTTP 集成）
- AC-03 `avatar = null` 恢复默认；默认头像按 userId 确定性、不同用户不同。（Web 单元 + 集成）
- AC-04 部件目录公开可读；前后端部件 ID 一致。（契约 + 集成）
- AC-05 旧组合在部件库扩充后仍可渲染（只增不删）。（Web 单元）
- AC-06 故事作者/共途/信友/明信片署名/推荐卡/设置页统一显示同一头像。（E2E）
- AC-07 公开故事一致显示作者头像与昵称；匿名作者为暂缓项（specs/14），实现时须保持匿名标识不显示头像。（E2E 覆盖作者头像显示）
- AC-08 定制器 390px 无横向溢出、键盘可用、reduced-motion 生效。（E2E）
- AC-09 任意合法组合无需逐张审核即可公开；白名单外组合被拒。（集成）
- AC-10 契约路径增加且客户端逐字节一致；架构守卫通过。（contract + architecture）

**任务 B · 相遇推荐与偏好**
- AC-11 偏好经 `PATCH /profile/me` 保存/读取；词表/范围/上限非法 → 422。（集成）
- AC-12 gender/ageBand 在任何非本人接口与推荐卡中不出现。（集成 + E2E）
- AC-13 参与开关双向：关闭者既不进他人池也不能浏览（`active=false`）。（集成）
- AC-14 休眠：非 OPEN / 未参与 / 无城市 → `active=false` 且 reason 正确；偏好保留，恢复后生效。（集成）
- AC-15 过滤矩阵：性别/年龄范围、未填不穿透、语言交集、排除地区/排除话题硬过滤（U-07 方案 A 起字面话题零重合不再硬过滤，交给 Stage 2 语义排序）、双向封锁、未归档共途/PENDING 排除，各拒绝分支确定。（集成 + 纯函数单元）
- AC-16 当日快照确定性（刷新不变）、次日换新；池不足诚实空态；U-07 起不再硬截断 3 张，支持 cursor/limit 分页（非法游标 422）。（集成 + 单元）
- AC-17 当日失格卡实时移除不补选；30 天冷却；任一方向拒绝双向永久排除。（集成）
- AC-18 推荐卡字段白名单：无在线/最后活跃/性别/年龄/邮箱/坐标/角色/接信状态。（集成 + E2E）
- AC-19 相遇邀请：非当日推荐卡 404；对方非 OPEN/未参与 403；封锁 403；重复 PENDING 409；未归档共途 409；每日第 3 次 429；主题非法 422。（集成）
- AC-20 接受后创建新共途（ONE_OFF/ACTIVE/两参与者）；邀请不建立信友、不创建明信片。（集成 + E2E）
- AC-21 每日 2 次限额与故事/续程/信友来源共享。（集成）
- AC-22 发现「相遇」子栏目可达、四大主导航不变；设置「相遇偏好」区块可用。（E2E + navigation）
- AC-23 封锁后双方立即互相从推荐池消失；解除后按原偏好恢复。（集成 + E2E）
- AC-24 迁移可空库重放、来源一致性约束生效、既有邀请/共途/信友/邮局/封锁/认证回归通过。（integration + 全量回归）
- AC-25 契约路径增加且客户端一致；架构守卫通过（EncounterModule 只读 Reader/Policy，不直读他人表）。（contract + architecture）
- AC-26（U-07）偏好每日实际修改超配额返回 429（空变更不计数、跨 UTC 日重置）；bio 语义相近但标签不重合者经 pgvector 余弦排序显著靠前，无向量降级 Jaccard；分页加载的卡片可正常发起邀请；卡白名单零泄漏。（集成 + 单元）

## ENC-12 测试决策

- **从外部观察系统**：行为验证走现有最高 seam——NestJS HTTP 黑盒集成 + Playwright E2E；**不**调用生产 Service 内部 helper 替实现兜底（AGENTS.md §6）。
- **纯函数单元**：候选池谓词、每日确定性选择、头像组合校验、默认头像哈希、词表/范围校验——这些是无副作用纯函数，单测锁定边界。
- **Web 单元**：`UserAvatar` 渲染确定性、定制器状态机、偏好表单校验。
- **契约与架构**：DTO/OpenAPI 变更跑 `pnpm test:contract`；新模块依赖方向跑 `pnpm test:architecture`。
- **Prior art**：集成参考 `postcard-replies.spec` / `passages.spec` / `penpals.spec` / 文学公开 API 集成；E2E 参考 `penpals` / `literature` / `navigation`；Web 单元参考 `delivery-route.spec`。
- 不删旧断言、不放宽权限、不以 skip/only/改快照掩盖回归；测试只用隔离测试库虚构账号。

## ENC-13 依赖与非目标

**依赖**：任务 B 依赖任务 A 的 `UserAvatar` 与默认头像；TASK-LIT-08 验收先行；CSS 预算（定制器独立路由代码分割，实施先腾或申请上调）；部件库/色板/话题词表只增不删。

**非目标**：
- AI 生成头像、图片上传、分场景不同头像。
- 推荐排名/算法模型/特征存储/"换一批"/无限刷新；用户搜索、公开用户目录（PENPAL-07）。
- 性别/年龄对外展示、精确生日、未成年档。
- `profileVisibility` 完整实现（V1 城市 = 用户已选即城市级公开，与故事一致）；故事自由标签枚举化。
- 邀请专属通知（沿用现有通知规则，不新增种类）；共同手帐；二维/三维地图渲染。
- 系统自动接受/发起邀请、自动建立信友（违反双方同意不变量）。

## 附录 A · 话题固定词表（V1 通用兴趣词，只增不删）

2026-11-12 经用户决定，词表由文学心境词（城市日常 / 故乡 / 雨天 …）**整体替换**为通用兴趣词（27 个，与设置页胶囊按钮一致）：

`语言 / 宠物 / 大自然 / 诗 / 冒险 / 气候 / 手工艺 / 素食 / 写作 / 动漫 / 哲学 / 魔术 / 说故事 / 新闻 / 法律 / 可持续发展 / 美容 / 化妆 / 科幻 / 失聪 / 编程 / 幻想 / DIY / 棋盘游戏 / 环境 / 插图 / 设计`

- 偏好仍与对方 `topicTags` 按精确词匹配，交集稀疏是有意设计；故事标签仍是自由文本（1–24 字符），不受本词表约束——「城市日常」等词仍可用于故事，只是不能再作为相遇偏好。
- **旧值处理**：本次替换违背原先「只增不删」，属用户明确决定；已存偏好里不在新词表内的旧词由 Web 读取时过滤（不显示、不回传），写入口对未知词继续 422。未做数据库清理迁移，历史行在本人下次保存时自然收敛。
- 之后仍只增不删；新增词必须同时改 `apps/api/src/common/identity/encounter-options.ts` 与 Web 的 `TOPIC_OPTIONS`。

## 附录 B · 语言列表（V1，BCP 47）

`zh / en / ja / ko / es / fr / de / pt / ru / ar / hi / it`（常见列表，可后续扩充）；多选上限 5；未选 = 不限。

## 附录 C · 部件维度与色板

- 维度：`face / eyes / brows / mouth / hair / accessory(可空) / top / background`。
- 主体色：黑/白/灰阶 + 深灰轮廓（固定）。
- 点缀色板：橙 / 电光蓝 / 柠檬黄 / 无（用于配饰、上衣、背景几何形）。
- 部件 ID 与色板索引由 `GET /avatar/catalog` 单一事实源提供；只增不删。

## ENC-14 相遇 2.0：公开信（Open Letter）、受控主动探索与两阶段匹配（部分落地，公开信与主动探索已废弃）

> 2026-11-30 批准，原按 `tasks/open-letters/` 分三张票据实施；架构决策见 [ADR-0014](../docs/adr/0014-open-letters-and-ranked-discovery.md)（**已废弃**）。
>
> **roles-p0 收口（2026-12-04）**：14.1 / 14.2（名片冷启动、两阶段匹配引擎）已随 OL-01 落地，保留为当前代码事实；其中软排序已随 ROLES-P0-07 按 `docs/roles_dev_spec.md` `U-07` 改造为统一 `pgvector` 日级快照排序（见 [ADR-0016](../docs/adr/0016-unified-pgvector-and-privacy-boundary.md)）。**14.3 公开信与 14.4 受控主动探索已废弃，不再实施**，相遇主入口由 `U-07` 每日相遇语义推荐承接，访客受限交互与失效降级由 `G-02` 承接。下文 14.3～14.5 保留为历史规划快照，不代表待实施能力。

### 14.1 名片化冷启动与偏好扩展（OL-01）

- 保留程序化几何 SVG 头像（无真人照片上传）；`profiles` 落库可空 `bio`（≤300 字符）；`topicTags` 上限由 5 放宽至 **8**（词表仍复用附录 A，引导选 3–8 个）；`encounter_preferences` 新增 `excludedTopicTags`（白名单词表，上限 10）。
- 注册成功后进入一次性可跳过的 `/onboarding` 名片冷启动引导（城市 + 个人简介 + 3–8 个兴趣标签 + 开启相遇参与）。
- `users` 新增内部字段 `last_active_at`（会话鉴权时按 ≥15 分钟节流更新），**绝不返回至任何非本人或公开接口**。

### 14.2 两阶段推荐匹配引擎（OL-01，已落地）

供「公开信定向池」与「受控主动探索」共享（历史表述；两者已废弃），领域逻辑为纯函数。引擎已随 OL-01 落地；软排序已随 ROLES-P0-07 按 `docs/roles_dev_spec.md` `U-07` 改造为统一 `pgvector` 日级快照排序（硬过滤谓词保留，见 [ADR-0016](../docs/adr/0016-unified-pgvector-and-privacy-boundary.md)）：

1. **硬过滤（Filter）**：排除本人、未参与（`participate = false`）、非 `OPEN`、无城市、双向性别/年龄段范围不符、双向排除城市、**双向排除标签（`excludedTopicTags`）**、语言无交集、双向封锁、已有 `ACTIVE` 共途或待回应邀请、30 天定向拒绝冷却，以及**超过 14 天未活跃（`last_active_at < now - 14d`）**。
2. **软排序（Rank，仅服务端内部）**：
   - 语义相似度（最高权重 `0.55`）：双方向量均非空时用 pgvector 余弦相似度（`1 - (profile_embedding <=> viewer_embedding)`，钳位 [0,1]）；任一方无向量时平滑降级 Jaccard 相似度 + 标签交集；
   - 回复健康度（`0.30`，由 `PostcardReader.listReplyHealthMetrics` 聚合匿名比率，历史收信 `< 3` 时给贝叶斯中性先验 `0.5` 防新号沉底）；
   - 活跃度时间衰减（`0.15`，按 `last_active_at` 距今时长衰减）；
   - 确定性防过载轻扰动（基于 `hash(viewerId:dateKey:targetId)`，避免少数高回复率账号被全站刷爆）。
3. **隐私底线**：任何对外响应均不返回 `last_active_at`、在线状态、回复率数字、排序分、`gender` 或 `ageBand`。

### 14.3 公开信（Open Letter，OL-02 / OL-03）【已废弃，不再实施】

> **废弃（roles-p0，2026-12-04）**：公开信路线由 `docs/roles_dev_spec.md` `U-07`（统一 `pgvector` 日级快照每日相遇语义推荐）与 `G-02`（受限交互登录引导与内容失效统一降级）取代；不建 `OpenLetterModule`、`open_letters` 等表与 `OPEN_LETTER` 举报枚举。以下为历史规划快照。

- **定位与发布**：取代旧版「每日 3 张人物卡 + `ENCOUNTER` 纯主题邀请」成为相遇主入口。发布时不指定收件人、不走 `IN_TRANSIT` 邮路、不创建邀请，进入定向匹配池：
  - 正文 `30–500` Unicode 字符（短近况 + 具体想聊的话题或提问）；必选 `1–3` 个词表标签与 `1` 门语言（BCP 47）；可选建程类型 `ONE_OFF`（默认）或 `ONGOING`。
  - 默认有效期 `7 天`（到期自动停止分发，Worker 定期标记 `EXPIRED`）；回复上限 `1–5` 人（默认 `5`）；单账号同时活跃挂出上限 `2` 封；支持随时撤回（`WITHDRAWN`）。
- **审核与安全（对齐 SAFETY-02）**：发布时执行**可审计确定性规则预审**（长度、外链/URL/邮箱/手机号/社交账号、低质重复拦截，写入 `open_letter_audit_logs`），通过即 `ACTIVE` 入池；同步接入 [12-safety-and-moderation.md](12-safety-and-moderation.md) 公开信举报（`OPEN_LETTER`）与 `ADMIN` 下架（`REMOVE_OPEN_LETTER`）。
- **展示与回信建程**：
  - 发现页以精简「信纸卡片」定向推送：仅展示 `UserAvatar`、昵称、城市/国家地区、匹配标签与正文开头预览；点击卡片阅读完整正文（支持举报）。
  - 读者读完主动点击「回信」（`POST /api/v1/open-letters/:id/reply`），通过首信质量护栏后，在事务内行锁扣减 1 个回复名额（满额转 `FULL`）、调用 `PassageService.createDirectForPair` 建立 `ACTIVE` 共途（主题取公开信首句摘要 ≤80 字、类型按公开信设定）并通过 `PostcardEscrowService` 将回信按双方城市距离投入 `IN_TRANSIT` 邮路（送达前作者不可见正文）；撤回或下架不影响已在途回信。

### 14.4 双轨并存：受控主动探索与首信质量护栏（OL-03）【已废弃，不再实施】

> **废弃（roles-p0，2026-12-04）**：受控主动探索（`GET /api/v1/encounters/explore`）随公开信路线一并废弃，由 `docs/roles_dev_spec.md` `U-07` 与 `G-02` 取代；首信质量护栏未实现、不纳入新基线，若未来需要须另立规范。以下为历史规划快照。

- **受控主动探索（`GET /api/v1/encounters/explore`）**：保留双轨发现中的「人找人」入口，仅展示 14 天内活跃且 `participate = true ∧ receptionMode = OPEN` 的双向兼容用户，支持白名单筛选（`hasBio` / `topicTags` / `languages`）与受控分页配额，**严格禁止昵称与邮箱关键词搜索**。从主动探索发起联系仍走共途邀请（`POST /api/v1/encounters/invitations`，支持 `topic + kind + 可选托管首信`，复核目标位于受控可触达集合内，尊重被动方接受权）。
- **首信质量护栏**：对所有陌生人首信（公开信回信、主动探索首信、城市故事托管首信）强制去空白有效字数 ≥ `30` Unicode 字符，过滤「你好 / 交个朋友」类纯寒暄低质套话（前端提供可点击插入的破冰问题模板 + 实时字数提示，服务端纯函数硬拦截 422），并纳入陌生人 24h 防群发限频（合计最多 5 次，其中非公开信邀请仍沿用 2 次/24h）；不限制已有信友与共途内后续正常回信。

### 14.5 API 规划（OL-01～03）【公开信与主动探索端点已废弃】

> 下表 `/api/v1/open-letters*` 与 `/api/v1/encounters/explore` 端点**已废弃，不再实施**（roles-p0，由 `docs/roles_dev_spec.md` `U-07` / `G-02` 取代）；保留为历史规划快照。

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| POST | `/api/v1/open-letters` | 登录 | 发布公开信（可审计规则预审即时入池） |
| GET | `/api/v1/open-letters/mine` | 本人 | 我发布与历史公开信 |
| POST | `/api/v1/open-letters/:id/withdraw` | 作者 | 主动撤回公开信 |
| GET | `/api/v1/open-letters/feed?topic=&language=&hasBio=` | 登录 | 定向匹配公开信信纸卡片列表 |
| GET | `/api/v1/open-letters/:id` | 匹配可读/作者 | 公开信全文详情 |
| POST | `/api/v1/open-letters/:id/reply` | 匹配可读 | 回信直建共途并投入 `IN_TRANSIT` 邮路 |
| GET | `/api/v1/encounters/explore?hasBio=&topic=&language=&cursor=&limit=` | 登录 | 受控主动探索人找人筛选列表 |
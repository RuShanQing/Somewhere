# ADR 0014 · 发现页双轨破冰：公开信（Open Letter）、受控主动探索与两阶段匹配排序

- 状态：**已废弃**（2026-12-04，roles-p0 规范同步）。「公开信与受控主动探索」路线（OL-02 / OL-03）**不再实施**，由 `docs/roles_dev_spec.md` `U-07`（统一 `pgvector` 日级快照每日相遇语义推荐）与 `G-02`（受限交互登录引导与内容失效统一降级）取代，决策见 [ADR 0016 · 统一 pgvector 向量引擎与公私域隔离底线](0016-unified-pgvector-and-privacy-boundary.md)。已随 OL-01 落地的名片冷启动与两阶段匹配引擎保留为代码事实，其软排序将按 `U-07` 改造为 `pgvector` 日级快照排序。本文正文保留为当时的决策快照，不代表待实施能力。
- 取代：[ADR 0001 · 相遇推荐：每日限量确定性随机，无排名](0001-encounter-recommendation-deterministic-daily.md)（两阶段排序部分已随 OL-01 落地；后续以 `U-07` / ADR 0016 为准）
- 关联：`specs/18-encounters.md`（ENC-14，已标注废弃）、`specs/03-profiles.md`、`specs/04-post-office.md`、`specs/12-safety-and-moderation.md`（SAFETY-12，已标注废弃）、`specs/09-shared-passage.md`、ADR 0002 / 0013 / 0016

## 1. 背景

旧版相遇推荐（ADR 0001）采用「纯硬过滤 + 无排名每日 3 张人物卡 + `ENCOUNTER` 纯主题邀请」，在冷启动场景下暴露出四类体验断点：

1. 新用户注册后直接进入邮局，城市、`bio`、兴趣标签与相遇开关均未就绪；当生产环境演示白名单为空时，写信页无收件人可用；
2. 无活跃度过滤导致容易推到长期未登录账号，写信后石沉大海；
3. 纯随机人物卡缺少具体可回的话题切入点，新手不知道第一封信写什么；
4. 既没有内容驱动的「公开信（征友启事 / 话题抛出）」，也没有受控的按简介/标签/语言主动筛选入口。

同时需要守住 Somewhere 的慢社交与隐私底线：**不展示在线状态、最后活跃时间、回复率数字或排序分数；不开放昵称/邮箱搜索；不放开邮局陌生人直寄；所有对外展示内容均须具备可审计审核与封锁/举报下架能力**。

## 2. 决策

### 2.1 两阶段匹配引擎（取代 ADR 0001 无排名策略）

供「公开信定向池」与「受控主动探索」共享，领域规则保持为无副作用纯函数（`apps/api/src/modules/encounter/domain/encounter-pool.ts`）：

- **Stage 1 硬过滤（Filter）**：排除本人、`participate = false`、`receptionMode ≠ OPEN`、无城市、双向性别/年龄段不兼容、双向排除城市、**新增双向排除标签（`encounter_preferences.excluded_topic_tags`）**、语言无交集、双向封锁、已有 `ACTIVE` 共途或待回应邀请、30 天定向拒绝冷却，以及**超过 14 天未活跃（`users.last_active_at < now - 14d`）**。
- **Stage 2 软排序（Rank，仅服务端内部）**：
  - 兴趣重合度（最高权重 `0.55`）：Jaccard 相似度结合标签交集；
  - 回复健康度（`0.30`）：由 `PostcardReader.listReplyHealthMetrics(userIds)` 聚合匿名比率，**历史收信样本 `< 3` 时赋予贝叶斯中性先验 `0.5`**，防止新用户冷启动永久沉底；
  - 活跃度时间衰减（`0.15`）：按 `last_active_at` 距今时长指数衰减；
  - 防过载确定性轻扰动：基于 `hash(viewerId + ':' + dateKey + ':' + targetId)` 叠加小幅稳定抖动，防止同一批高回复率老号被全站刷爆。
- **隐私不变量**：`users.last_active_at` 仅由会话鉴权节流写入（间隔 ≥ 15 分钟），**绝不返回至任何非本人或公开 DTO**；回复率、收发比与排序分同样只存在于服务端内存中。

### 2.2 发现页双轨机制（取消「邮局 → 寄信给世界」）

- **轨道 A · 公开信（Open Letter，`OpenLetterModule`，内容找人）**：
  - 取代原「每日 3 张人物推荐卡 + `ENCOUNTER` 纯主题邀请」作为相遇主入口。
  - 作者发布 30–500 字公开信（必选 1–3 个词表标签、语言、可选建程类型 `ONE_OFF` 默认 / `ONGOING`、默认 7 天过期、回复上限 1–5 人默认 5、同时活跃挂出上限 2 封、支持随时撤回）；发布时不指定收件人、不走 `IN_TRANSIT` 邮路、不创建邀请。
  - 审核边界（对齐 `SAFETY-02`）：发布时走**可审计确定性规则预审**（长度、外链/URL/邮箱/手机号/社交 ID 与低质重复拦截，写入 `open_letter_audit_logs`）即时入池；同时接入 `SafetyModule` 举报（`ReportTargetType.OPEN_LETTER`）与 `MODERATOR` 下架（`REMOVE_OPEN_LETTER`）。
  - 展示与回信建程：发现页定向推送精简「信纸卡片」（`UserAvatar` 虚拟头像、昵称、城市/国家地区、匹配标签、开头预览），点击阅读完整正文；读者主动「回信」过首信质量护栏后，在事务内行锁扣减 1 个回复名额（满额转 `FULL`）、调用 `PassageService.createDirectForPair` 建立 `ACTIVE` 共途并经 `PostcardEscrowService.dispatchOnPassageStart` 按城市距离投入 `IN_TRANSIT` 邮路（到点前作者不可见正文）。
- **轨道 B · 受控主动探索（`EncounterModule`，人找人）**：
  - 仅列 14 天内活跃且 `participate = true ∧ receptionMode = OPEN` 的双向兼容用户，支持白名单条件筛选（`hasBio / topicTags / languages`），**严禁昵称或邮箱关键词搜索**，采用受控分页与每日浏览配额。
  - 从主动探索发起联系仍走「共途邀请 + 可选首封信托管」（复用 `PASS3-02` 的 `PostcardEscrowModule`，且托管首信须过首信质量护栏），尊重被动曝光方的接受权。
- **邮局空收件人处理**：不新增「邮局 → 寄信给世界」陌生人直投入口；当新用户进入写信页无信友（且演示白名单为空）时，提供清晰引导跳转至「发现 · 公开信 / 主动探索 / 城市故事」。

### 2.3 无环模块边界：`OpenLetterSafetyModule` 叶子模块

- `OpenLetterModule` 需要依赖 `SafetyModule`（`BlockPolicy`），因此 `SafetyModule` 不能反向导入 `OpenLetterModule`。
- 参照既有 `PostcardSafetyModule` 模式，在 `apps/api/src/modules/open-letter/safety/` 下建立纯叶子模块 `OpenLetterSafetyModule`（只依赖 `PrismaService`），向 `SafetyModule` 导出 `OpenLetterSafetyService` 负责举报目标校验、300 字证据冻结与 `REMOVE_OPEN_LETTER` 下架；落地时同步登记到 `tests/architecture/check-boundaries.mjs` 白名单。

### 2.4 名片化冷启动引导与首信质量护栏

- 保留 `ADR 0002` 程序化几何头像，不引入真人照片上传；新增 `profiles.bio`（≤300 字）、将 `topicTags` 上限从 5 放宽至 8；注册成功后跳转一次性可跳过的 `/onboarding` 名片引导页（城市 + 简介 + 3–8 标签 + 相遇开关）。
- 新增纯函数首信质量护栏 `apps/api/src/common/content/first-letter-guard.ts`：仅对陌生人首信（公开信回信、主动探索首信、城市故事托管首信）生效，强制去空白 ≥ 30 Unicode 字符并拦截纯寒暄低质句式，前端同步提供可点击插入的破冰问题模板；不限制已有信友与共途内后续正常回信。

## 3. 被否掉的选项

| 选项 | 为什么不用 |
|---|---|
| 邮局写信页提供「寄信给世界」陌生人直投 | 扩大普通邮局写信权限边界，且无具体话题上下文导致回复率低于公开信破冰 |
| 公开信采用全站无过滤公开广场 | 容易变成低质信息流，且无法避免僵尸号与语言/兴趣错配 |
| 公开信先人工审核再入池 | 审核等待会破坏新用户冷启动即时反馈；可审计规则预审 + 举报与 MODERATOR 下架更平衡 |
| 按原始回复率直接排序不做低样本平滑 | 新账号收发为 0 会永久沉底无法获得首封来信 |
| 主动探索开放昵称/邮箱搜索 | 退化为陌生人目录，破坏防骚扰与防枚举原则 |
| `SafetyModule` 直接导入 `OpenLetterModule` | 与 `OpenLetterModule → BlockPolicy` 形成模块级循环依赖 |

## 4. 数据、契约与回滚

- 分 3 票按顺序落地显式 SQL 迁移（`OL-01`：`users.last_active_at` / `profiles.bio` / `encounter_preferences.excluded_topic_tags`；`OL-02`：`open_letters` / `open_letter_replies` / `open_letter_audit_logs` + 举报枚举扩展；`OL-03`：零破坏性表改），每票迁移均经 `pnpm verify:migrations` 隔离库重放验证。
- `OL-03` 复用 `PostcardEscrowModule`（可承接 `PASS3-02` 产物，或在先执行 `OL` 系列时于 `OL-03` 提前抽离）。
- 回滚：新增表与枚举独立于既有核心表，回滚不影响既有明信片、共途、信友与纪念册数据。

## 5. 已知边界

- 规则预审为确定性规则（非 AI 审核，亦不宣称可拦截全部隐晦违规），须与举报队列及 `MODERATOR` 下架配合使用。
- 前端体积预算当前为 `160 / 820 / 120 KB`，新页面全部独立路由懒加载，不预先放宽预算，按每票实测数据把关。

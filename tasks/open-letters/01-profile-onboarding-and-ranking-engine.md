# 01: 名片化冷启动引导、活跃度追踪与两阶段匹配引擎

**What to build:** 新用户完成账号注册后进入一次性可跳过的名片冷启动引导（选择城市、填写不超过 300 字的个人简介、挑选 3–8 个精准兴趣标签、开启参与相遇/探索，沿用现有程序化几何头像）；设置页同步支持编辑简介、排除标签与最多 8 个兴趣标签。当新用户直接进入「邮局 → 写信」且没有信友（演示白名单为空）时，界面不再只留空的收件人下拉框，而是给出清晰引导跳转至「发现 · 公开信 / 主动探索 / 城市故事」。同时在后端落地内部节流更新的 `last_active_at`（永不对外暴露）、匿名回复健康度统计读取，以及「14 天活跃硬过滤 + 排除标签 + 兴趣重合度 / 贝叶斯回复健康度 / 活跃衰减软排序」纯函数匹配引擎，供后续公开信定向池与受控主动探索共用。

**Blocked by:** None (can start immediately)

**Status:** done

- [x] 规范依据：`specs/18-encounters.md`（ENC-14.1 / 14.2）、`specs/03-profiles.md`、`specs/04-post-office.md`、`docs/adr/0014-open-letters-and-ranked-discovery.md`
- [x] 数据库迁移无损落地：`users` 新增 `last_active_at TIMESTAMPTZ(3) NULL`（存量回填 `COALESCE(updated_at, created_at)`）与索引；`profiles` 新增 `bio VARCHAR(300) NULL`；`encounter_preferences` 新增 `excluded_topic_tags TEXT[] NOT NULL DEFAULT '{}'`；`pnpm verify:migrations` 隔离库重放通过
- [x] 资料与引导链路：`GET / PATCH /profile/me` 支持 `bio`（0–300 字）、`excludedTopicTags`（白名单词表，上限 10）与 `topicTags`（上限由 5 放宽至 8）；新增独立懒加载路由 `/onboarding`，注册后进入且可跳过；邮局 `ComposeView` 无可用收件人时给出清晰的发现页引导（不新增陌生人直寄）
- [x] 活跃度节流与隐私底线：会话鉴权按 ≥15 分钟节流异步更新 `users.last_active_at`（失败不阻塞请求）；全站任何公开或他人 API 响应均不返回 `last_active_at`、在线状态、回复率数字或排序分数
- [x] 两阶段纯函数匹配引擎：`PostcardReader.listReplyHealthMetrics(userIds)` 只返匿名统计比率、不读正文；单测覆盖 14 天活跃边界、双向排除标签、Jaccard 兴趣重合度权重、历史收信 `< 3` 贝叶斯中性先验 `0.5` 防新号沉底、活跃衰减与确定性防过载轻扰动
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=OL-01 E2E_TASK=OL-01 pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且构建体积保持在既有预算内（触顶前先按实测汇报请示）

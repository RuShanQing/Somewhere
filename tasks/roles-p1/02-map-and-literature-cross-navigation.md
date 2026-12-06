# 02: 世界记忆地图与文学档案多维联动导览

**What to build:** 按 `G-04` 补齐访客及用户的多维发现联动导览：世界记忆地图支持按故事话题或关联心境过滤，仅展示拥有匹配已审核公开故事的城市且单城故事计数实时一致；同时在故事详情页提供一键跳转同主题公开故事或同心境文学档案（`/discover/literature/archive?mood=...`）的导览链接，延续 `G-01` 公开数据源隔离。

**Blocked by:** 04: 世界来信离线静态相似推荐与心境/文体筛选

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`G-04`、`G-01`）
- [ ] 地图过滤契约：扩展 `GET /api/v1/discovery/cities` 支持可选 `topic` / `mood` 过滤参数，严格共用 `PUBLIC_STORY_CONDITION`（与已下架/未过审完全隔离），确保筛选后城市列表的 `publicStoryCount` 与单城故事页数量完全一致
- [ ] 前端跨页联动导览：更新 `MapView.vue`、`MapCityView.vue` 与 `StoryDetailView.vue` 增加主题/心境筛选及跳转至同主题故事或 `/discover/literature/archive?mood=...` 的导览链接；`1440×900` 与 `390×844` 键盘可达且无横向溢出
- [ ] OpenAPI 与客户端类型同步；`VERIFY_TASK=ROLES-P1-02 E2E_TASK=ROLES-P1-02 pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内

# 05: 受限交互登录引导回跳与内容失效统一降级

**What to build:** 对齐 `G-02` 访客浏览与抗探测降级体验：访客点击需要登录的受限操作（如公开故事「登录后邀请」或举报）完成登录/注册与 `/onboarding` 后，经 `safeRedirectTarget` 白名单校验携操作意图（如 `intent=invite|report`）自动回跳原页面继续操作；统一重构不存在、未过审、已撤回与已下架故事/文学作品/城市记忆页的降级响应与共用失效提示页（返回一致 `404` 与固定根锚点 `/discover` 或 `/discover/literature/archive`，绝不依据失效资源城市属性生成 `/discover/map/:cityId`）；清理导航简介与写信页中残留的已移除入口及「公开信与主动探索」旧引导文案。

**Blocked by:** 02: 单仓双壳与前后台认证域四重物理隔离

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（`G-02`、`G-01`）
- [x] 登录引导与意图回跳：`LoginView.vue` 与 `OnboardingView.vue` 保留并透传经 `apps/web/src/app/redirect.ts` `safeRedirectTarget` 校验的安全回跳路径与 `intent` 参数（`invite | report`），防开放重定向；完成认证 + 引导后自动回到目标页并展开对应交互面板
- [x] 抗探测失效统一降级：校验 `StoriesController`、`DiscoveryController` 与 `LiteraturePublicController` 对不存在、未过审、已撤回与已下架资源返回完全一致的 `404` 状态码与 JSON 结构；抽取共用失效降级组件供 `StoryDetailView.vue`、`MapCityView.vue` 与 `LiteratureDetailView.vue` 复用，仅展示固定根路径入口 `/discover` 或 `/discover/literature/archive`（绝不动态拼接历史城市 `/discover/map/:cityId` 或泄露撤回/审核原因/作者身份）
- [x] 残留旧文案清理：清理 `apps/web/src/app/navigation.ts` 简介中的已移除模块字样与 `apps/web/src/features/post-office/views/ComposeView.vue` 空收件人引导中的「公开信与主动探索」，统一转向现有有效发现入口（城市故事 / 相遇推荐）
- [x] `VERIFY_TASK=ROLES-P0-05 E2E_TASK=ROLES-P0-05 pnpm verify` 11/11 PASS、`pnpm check:test-focus` 通过且实测构建体积在预算内

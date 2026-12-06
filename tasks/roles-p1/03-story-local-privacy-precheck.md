# 03: 城市故事投稿前本地隐私风险预检

**What to build:** 按 `U-09` 为城市故事投稿增加纯本地执行的「提交前隐私风险预检」：作者在提交审核前触发检查或提交时自动检测手机号、固话、微信号/QQ、邮箱、身份证号及门牌号/小区楼栋等细粒度地址（精确排除纯城市名与普通年份/数字），并以非阻断卡片展示脱敏风险类型与修改建议（用户仍可「确认无误并提交」）；严禁将未公开故事草稿发送给任何外部云端 LLM 或外部 Embedding 服务。

**Blocked by:** `tasks/roles-p0/08-story-semantic-search-and-moderation-patrol.md`

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`U-09`、`A-02`）
- [ ] 纯本地预检领域规则：在 `apps/api/src/modules/story/domain/privacy-precheck.ts` 实现纯确定性本地规则（正则 + 词典/上下文规则识别联系方式与细粒度地址，不误报纯城市名与普通日期），仅输出脱敏风险类别与字符区间提示，**零外网 HTTP/Embedding 请求**
- [ ] 端点与审计快照整合：`StoryActionsController`（`UserAuthGuard`，仅作者本人草稿）新增 `POST /api/v1/stories/:id/privacy-check`；并在 `submit` 阶段将命中的脱敏类别写入 `Story.privacyFlags` 供后台 `A-02` 展示；检测出风险不硬阻断保存或提交
- [ ] 前端非阻断提醒卡：更新 `StoryWriteView.vue` 在提交审核前触发预检并展示非阻断风险提醒卡片（提供「返回修改」与「确认无误并提交」）；在冻结测试集单测与 E2E 中验证零外网调用及检出/不误报边界；`VERIFY_TASK=ROLES-P1-03 E2E_TASK=ROLES-P1-03 pnpm verify` 11/11 PASS 且构建体积在预算内

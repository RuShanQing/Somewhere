# 01: 慢邮距离时效交互试算演示

**What to build:** 为未登录访客与所有用户提供公开只读的「慢邮距离时效交互试算演示」（`G-03`）：用户选择寄出与到达城市后，后端基于既有 `DeliveryPolicy.plan` 计算两城质心大圆距离与 `12h`–`120h` 预计送达时长并返回，界面复用 `DeliveryRoute.vue` 展示象征性轨迹；全程不关联用户或明信片记录，也绝不向前端明文暴露城市经纬度。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`G-03`）
- [ ] 公开试算接口：`DeliveryModule` 新增公开只读接口 `GET /api/v1/delivery/preview?originCityId=...&destinationCityId=...`，调用 `DeliveryPolicy.plan` 返回公里数与预计送达小时数（`12h` 同城至 `120h` 远距），响应严禁包含城市经纬度；非法或不存在 `cityId` 返回 `422`
- [ ] 前端试算演示组件：`apps/web/src/features/discover/` 新增 `DeliveryPreviewCalculator.vue` 并挂入发现页（复用 `DeliveryRoute.vue` 象征性轨迹，保持懒加载或极简体积）；支持匿名访客与已登录用户在 `1440×900` 与 `390×844` 键盘可达操作、无横向溢出
- [ ] OpenAPI 与客户端类型同步；`VERIFY_TASK=ROLES-P1-01 E2E_TASK=ROLES-P1-01 pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内

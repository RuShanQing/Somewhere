# UI-TW-02 通知 / 设置页迁移（DONE，2026-11-24）

- 授权范围：用户选定「按页面分批继续迁移」，本批为通知页 NotificationsView 与设置页 SettingsView：按钮换 Button 原语、单组件 scoped 样式换 Tailwind 工具类；不改业务语义、DOM 契约与文案；EncounterPreferencesForm 等子组件不动。
- AC-01 PASS：新增 `tests/settings-notifications-views.spec.ts` 2 用例（RED 因原语类缺失失败 → GREEN）；定向 10/10（含通知纯函数 3、相遇偏好表单 5）；全量 Web 单元 266/266、API 463/463、E2E 79/79。
- AC-02 PASS：`check:web-css` / `check:web-bundle` 通过，预算未放宽；实测 entry 132.4 / JS 757.6 / CSS 84.6 KB（CSS 较上批 −0.6：删除两页 scoped 块大于新增工具类）。
- AC-03 PASS：截图 `artifacts/verification/UI-TW-02/e2e/{settings-saved,settings-mobile,notification-list,notification-mobile}.png`；接信行 `has-[:checked]:border-l-ink` 左刻线、台账行 record-row、靛底主按钮 / quiet 描边与旧规格一致；390px 无横向溢出。
- AC-04 PASS：`VERIFY_TASK=UI-TW-02 E2E_TASK=UI-TW-02 E2E_API_PORT=4319 E2E_WEB_PORT=5291 pnpm verify` → 11/11 PASS / exit 0；证据 `artifacts/verification/UI-TW-02/verify/2026-11-24T02-52-46-891Z/`。
- 清理：通知行冗余 scoped 覆写（与 record-row 完全重复）整块删除；两页 scoped 块全部移除，改工具类；`.radio-option` / `.blocked-user-item` 保留为无样式语义钩子。
- 未执行项：视觉基线不覆盖通知 / 设置页，本批未改基线；无必须门禁缺项。
- 备注：本批按「与旧规格一致」执行；用户随后在 UI-TW-03 指示改为升级效果，原语升级自 UI-TW-03 起回溯生效于已迁移页面。
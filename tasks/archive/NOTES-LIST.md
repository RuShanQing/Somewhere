# NOTES-LIST 私人手记列表显示修复（DONE，2026-11-24）

- 授权范围：修复私人手记「列表」按钮生成的项目符号显示；同步检查共享编辑器与已保存正文的展示。
- 根因：全局界面列表重置将正文内 `ul` 的 `list-style` 设为 `none`；列表结构已生成但圆点不可见。
- 改动：`MemoryEditor.vue` 恢复正文无序列表圆点与缩进；`NotebookEntryBody.vue` 恢复已保存正文圆点；端到端新增实际按钮 → 回车续项 → 保存 → 刷新 → 编辑回归。
- AC-01 PASS：点击「列表」后正文显示项目符号，回车继续下一项；证据 `e2e/notes-list-editing.png` 与 `repeat.log`。
- AC-02 PASS：保存并刷新后项目符号和两条文本保留，重新编辑仍为列表；`tests/e2e/memories-books.spec.ts` 新回归连续 3 次通过，全量端到端再次通过。
- AC-03 PASS：全量门禁 11/11，端到端 79 项，视觉基线 9 项，所有命令 exit 0；entry 130.6 / JS 720 / CSS 79.7 KB。
- RED：`red.log` 实测列表结构存在，`list-style-type` 为 `none`，用例 exit 1。
- 定向实测：同一回归连续三次 PASS，exit 0，见 `artifacts/verification/NOTES-LIST/repeat.log`。
- 实际执行：`VERIFY_TASK=NOTES-LIST E2E_TASK=NOTES-LIST pnpm verify` → PASS / exit 0。测试沿用本次证据目录内的备用端口配置（API 4319、Web 5291）；日志 `artifacts/verification/NOTES-LIST/verify.log`，报告 `artifacts/verification/NOTES-LIST/verify/2026-11-24T00-26-49-364Z/summary.json`。
- 视觉实测：`pnpm exec playwright test --config artifacts/verification/NOTES-LIST/playwright.config.ts --project=visual` → 9 PASS / exit 0。
- 规范依据：`specs/20-memories-2.md` 的既有列表能力；回归覆盖真实按钮、列表标记的计算样式、两项正文与持久化读回。
- 未执行项：无必须门禁缺项。风险/遗留：构建 JS 余量接近上限。
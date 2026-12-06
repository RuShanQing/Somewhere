# 09: 双人书房定向候选发起与合册/期满/封锁态收口

**What to build:** 按 `U-16` 补齐双人书房（共同手帐）在定向发起与终态语义上的四处收口：① 纪念册页不再主要依赖手动抄录对方 UUID 发起书房，而是通过 `GET /api/v1/memories/notebooks/candidates` 点选已建立信友或已完成共途的候选对象（设置页补充个人识别码一键复制条作兜底）；② 合册清单 `manifestFacts` 与锁内复算严格排除未到 `unlockAt` 的隐藏附页及 `RESTRICTED` 珍藏明信片；③ 整理期（`GRACE`）届满未双签自动停止确认并呈现期满只读冻结态（`FROZEN_UNSEALED`）；④ 书房遇单向封锁时不再直接 `404`，而是统一降级为与主动结束一致的只读归档态（`CLOSED_UNSEALED`），放行历史只读与未来 `U-18` 导出并阻断一切写入与合册。

**Blocked by:** 02: 单仓双壳与前后台认证域四重物理隔离；`tasks/passages-3/04a-async-notifications-and-delayed-restriction.md`

**Status:** ready-for-agent

- [ ] 规范依据：`docs/roles_dev_spec.md`（`U-16`、第三章 §3）
- [ ] 数据模型/枚举对齐：按需要为年度书册补齐 `FROZEN_UNSEALED` / `CLOSED_UNSEALED` 阶段/状态表达（或无损字段/迁移并保持 `pnpm verify:migrations` 重放通过）；验证管理员与非成员访问书房/年册/草稿/未到期附页统一 `404`
- [ ] 定向候选发起：`NotebookSpacesController` 新增 `GET /api/v1/memories/notebooks/candidates`（跨模块调用 `PenpalReader`、`PassageReader`、`BlockPolicy` 与 `SharedSpaceRepository`，遵循无环边界）；`MemoriesView.vue` 优先点选候选对象创建书房并折叠手动识别码输入框；`SettingsView.vue` 新增个人 `userId` 一键复制条
- [ ] 合册实时清单与锁内复算：修改 `VolumeSealRepository.manifestFacts` 仅纳入 `unlockAt <= now` 的已到期附页与非 `RESTRICTED` 的珍藏引用；`VolumeSealService.confirm` 在行锁内按实时 `NOW()` 复算 `manifestHash`（不一致返回 `409`）；验证合册后珍藏变为 `RESTRICTED` 时保留历史版位与 `sealedManifestHash`，由阅读层实时替换正文与元数据为合规占位
- [ ] 期满与封锁降级态收敛：限制 `canConfirmVolumeSeal` 仅允许 `GRACE` 阶段确认（`LOCKED` 无 `sealedAt` 呈现 `FROZEN_UNSEALED`，清理旧单方确认并关闭草稿/未到期附页）；改造 `SharedSpaceAccess.read`（原遇封锁返回 `null`/`404`）为降级呈现 `CLOSED_UNSEALED` 只读态（放行已发布历史读取，严禁写入、撤回外写与合册提交），并配合 `PASS3-04A` 在清单变动失效单方确认时触发通知
- [ ] OpenAPI 与客户端类型同步；`VERIFY_TASK=ROLES-P0-09 E2E_TASK=ROLES-P0-09 pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内

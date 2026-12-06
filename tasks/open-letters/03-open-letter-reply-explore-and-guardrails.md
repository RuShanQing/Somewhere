# 03: 公开信回信建程、受控主动探索与首信质量护栏（已废弃）

**Status:** dropped（2026-12-03 依据 `docs/roles_dev_spec.md` 废弃，不再执行）

**Superseded by:** `docs/roles_dev_spec.md`（`U-07`、`G-02`）

**Drop reason:**
- 本票依赖已废弃的 `OL-02`（`POST /api/v1/open-letters/:id/reply` 回信直建程路径已取消）。
- 本票原定的「受控主动探索」实时参数筛选（`GET /api/v1/encounters/explore?hasBio=&topic=&language=`）与 `U-07` 确立的「自然日候选池快照分页（`GET /api/v1/encounters/daily?cursor=&limit=`）+ `EncounterPreference` 每日修改限次防二分探测 + 统一 `pgvector` 语义排序」机制冲突，且 `G-02` DoD #3 要求清理「公开信与主动探索」旧文案。
- `roles_dev_spec.md` 与 `proposal_roles_final.md` 均未定义 `first-letter-guard.ts`（30 字门槛、寒暄句式拦截、破冰模板与 24h 5 次群发限频）。
- 突破每日 3 卡上限与语义推荐能力后续按 `U-07` 另立票据实施，不执行本票。

# 03b: 共途邀请三类异步边界收口（封锁、限制单、源故事失效）

**What to build:** 收口 `U-11` 规定的共途邀请三类异步状态边界，避免封锁探测泄露或无效邀请长期占用名额与托管草稿：① 遭遇单向封锁：受邀方封锁发起方后，待回应邀请对受邀方立即隐匿且禁止接受，但不向发起方即时暴露拒收，待自然到期转为 `EXPIRED` 并释放托管草稿；发起方主动封锁受邀方时，同事务取消己方发出的 `PENDING` 邀请并退回托管草稿；② 遭遇管理员限制单：发起方被签发 `INVITE_RESTRICTED` 或 `LOGIN_SUSPENDED` 时，同事务作废其待回应发出邀请并退回托管草稿；③ 遭遇源故事失效：公开故事撤回或下架时，同事务作废源自该故事的所有 `PENDING` 邀请、释放托管草稿并在邀请列表中抹除失效故事标题与摘要。

**Blocked by:** 03a: 有效信友直开新程、ACTIVE 并发、30 天冷却与邀请抗探测收口

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-11`、`U-08`、`U-20`、`A-01`、`A-02`）
- [x] 数据模型与迁移：`PassageInvitationState` 枚举新增 `CANCELLED_BY_RESTRICTION`（或统一可空 `cancel_reason` 区分封锁取消 / 限制单取消 / 来源失效取消），`pending_pair_key` 在失效时置 `NULL` 释放互斥约束；`pnpm verify:migrations` 隔离库重放通过
- [x] 单向封锁异步闭环：`PassageInvitationRepository` 列表查询过滤「受邀方已封锁发起方」的 `INCOMING` `PENDING` 行并在 `accept` 内拦截（对发起方维持等待至自然 `EXPIRED` 释放草稿）；`SafetyService.block` 跨模块联动立即取消发起方对被封锁方发出的 `PENDING` 邀请并退回托管草稿（保持模块无环）
- [x] 跨模块事务作废接口：在 `PassageInvitationService` 导出可复用的事务级失效方法，供两处上游调用——① `StoryService` 在故事撤回与管理员下架同事务作废源自该故事的全部 `PENDING` 邀请、调用 `PostcardEscrowService` 退回托管草稿，并在 `InvitationDto` 中彻底抹除非公开故事的标题与摘要（固定降级为不可用提示）；② `AccountRestrictionOrder`（`A-01` 落地时接入）签发 `INVITE_RESTRICTED` / `LOGIN_SUSPENDED` 时同事务批量将发起方 `PENDING` 邀请置为 `CANCELLED_BY_RESTRICTION` 并释放托管草稿
- [x] 集成测试覆盖受邀封锁隐匿至到期解锁、发起封锁即撤解锁、源故事撤回/下架无差别失效与抹除故事标题、限制单触发接口释放托管草稿，且不向未受阻普通在途明信片产生副作用
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=PASS3-03B E2E_TASK=PASS3-03B pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内

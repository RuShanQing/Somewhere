# 03a: 有效信友直开新程、ACTIVE 并发、30 天冷却与邀请抗探测收口

**What to build:** 双方成为有效信友（仍保持 `U-13` 的 `COMPLETED` 共途门槛）后，发起新共途不再走二次邀请流程：只要对方开放接信且无封锁，即可直接创建进行中的新共途（可选一次交换或持续共途、可选承接某段已结束旧共途、可选顺手寄出第一封信，且受邀方在送达前保持 `U-05` 全链路在途隔离）；同对有效信友最多同时进行 3 段 `ACTIVE` 共途。非信友邀请的并发上限改为仅统计进行中（`ACTIVE`，上限 1），已完成与已提前结束共途不再阻断新邀请；全来源邀请被拒后触发 30 天定向冷却。同步补齐 `U-11` 抗探测收口：受邀方在待回应列表与接受响应中均不得提前获知是否附带托管首信（仅发起方本人可见），发起邀请或直开因封锁或对方非 `OPEN` 被拒时统一返回一致的中性不可达错误；不为 `PASS3-03A` 新增静态 `/memories` 链接（双人书房定向候选人发起由 `U-16` 独立交付）。

**Blocked by:** 02: 可选首封明信片托管与双城日记配对闭环

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-11`、`U-13`、`U-05`、`U-20`）、`specs/09-shared-passage.md`（PASSAGE-14.4）、`specs/10-penpals.md`（PENPAL-08）、`docs/adr/0013-passage-escrow-and-lifecycle-split.md`
- [x] 迁移与索引：为 `passage_invitations` 新增 `(initiator_id, receiver_id, state, responded_at)` 索引支撑 30 天冷却查询；`pnpm verify:migrations` 重放通过
- [x] 并发上限、冷却与门槛边界：邀请并发检查仅计 `progressStatus = ACTIVE`（`COMPLETED` 与 `ENDED` 不阻断），非信友上限 1；全来源被拒后 30 天内同向再邀返回 403 `INVITATION_COOLDOWN`（滚动 24h 限 2 次与 7 天过期不变）；`POST /api/v1/penpals/consent` 严格维持 `U-13` 至少一段 `COMPLETED` 共途门槛（仅 `ENDED` 或未完成共途返回 404），撤销信友不中断已有 `ACTIVE` 共途
- [x] 有效信友直开与模块边界：新增 `POST /api/v1/penpals/:counterpartId/passages`（移除旧 `POST /api/v1/penpals/:counterpartId/passage-invitations`），校验 `ACTIVE` 信友、`OPEN`、未封锁与 `ACTIVE` 并发上限 3，支持可选 `kind / previousPassageId / firstLetterBody`（首信随建程事务按城市距离入邮路并保持 `U-05` 收件人在途隔离）；`PassageModule` 不反向依赖 `PenpalModule`
- [x] 邀请隐匿与抗探测收敛：`InvitationDto` 对 `direction === 'INCOMING'` 强制隐藏 `hasEscrowedLetter`（`false` 或省略，仅 `OUTGOING` 发起方本人可见），`accept` 响应不附带托管信件 ID 或发送状态；发起邀请/信友直开遇单向封锁或对方非 `OPEN` 返回完全一致的中性不可达错误；同步接入（或预留对接 `U-01`/`A-01` 的）`UserAuthGuard` 与 `INVITE_RESTRICTED`/`LOGIN_SUSPENDED` 限制单校验点
- [x] 前端衔接：`apps/web/src/features/penpals/views/StartPassageView.vue`（`/penpals/:counterpartId/passage`）升级为直开建程表单并提交跳转新建 `/passages/:id`；`PassageDetailView.vue` 对有效信友「开启下一程」直连信友建程页；不新增静态 `/memories` 入口卡片或跨 feature 导入
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=PASS3-03B E2E_TASK=PASS3-03B pnpm verify`（已合并验证至当前工作树）11/11 PASS、`pnpm test:architecture` 通过；实测 JS `846.1 KB` 经用户批准将预算调至 `860 KB` 后通过

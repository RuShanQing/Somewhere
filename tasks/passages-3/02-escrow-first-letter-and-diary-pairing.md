# 02: 可选首封明信片托管与双城日记配对闭环

**What to build:** 在从城市故事、相遇/主动探索或续程发起共途邀请时，发起人可以顺手写好第一封明信片并随邀请托管（公开信 Open Letter 不走邀请托管，详见 `tasks/open-letters/`）。对方在接受前只看到共同主题、共途类型与「对方已附首封明信片，接受后寄出」的中性标识，绝不泄露正文；托管期间草稿在发起人邮局中锁定只读，一旦邀请被撤回、拒绝或过期，草稿会自动退回发起人草稿箱恢复可编辑；对方点击接受的瞬间，系统按接受时刻计算城市距离送达时间并将首封信自动投入邮路（不因发起人当日寄信额度已满而阻塞对方接受）。同时打通回信与双城日记闭环：从共途进入写信页时若存在对方未回复的已送达信，默认绑定为回信；若双方在途错身各自寄出未引用明信片，Worker 也能按时间顺序将其兜底配成一页双城日记，消除已完成共途日记永久停留在「准备中」的断层。

**Blocked by:** 01: 共途类型（ONE_OFF / ONGOING）、手动完成、提前结束与个人收纳

**Status:** done

- [x] 规范依据：`specs/09-shared-passage.md`（PASSAGE-14.3）、`specs/05-postcards-delivery.md`（POSTCARD-10）、`specs/11-memories.md`（MEMORY-02）、`docs/adr/0013-passage-escrow-and-lifecycle-split.md`
- [x] 叶子模块无环落地：新增 `apps/api/src/modules/postcard/escrow/PostcardEscrowModule`（仅依赖 `PrismaService`、`DeliveryPolicy`、`ProfileReader`），登记进 `tests/architecture/check-boundaries.mjs` 白名单，通过 `pnpm test:architecture`
- [x] 数据模型与迁移：`postcard_drafts` 新增可空唯一外键 `escrowed_invitation_id`；`diary_pages` 增补 `UNIQUE(postcard_left_id)` 与 `UNIQUE(postcard_right_id)`（同时保留回合链相邻页共享能力 `P1←P2` 与 `P2←P3`）；`pnpm verify:migrations` 隔离库重放通过
- [x] 托管首信全链路：托管草稿在 PENDING 期间拒绝 `PATCH / DELETE / POST .../send`（409 `DRAFT_ESCROWED`）；`InvitationDto` 只暴露 `hasEscrowedLetter` 布尔标识、任何接口不向接收方泄露草稿正文；撤回 / 拒绝 / 过期（含 Worker 定时释放过期托管邀请）后清空绑定退回草稿箱；接受时在事务内以接受时刻起算距离 ETA 投递且不受发起人 24h 寄信额度阻塞（双方缺城市边界时降级解绑并绑定新 `passageId` 退回草稿箱）
- [x] 双城日记与默认回信闭环：`ComposeView` 携带 `passageId` 进入时若存在对方待回复已送达信则默认绑定回信（`ONGOING` 可切换为新起一封）；Worker 保留显式回信优先配对，对同程未进入 `diary_pages` 且 `reply_to_postcard_id IS NULL` 的双向已送达信按 `(sent_at ASC, id ASC)` 兜底配对；`PostcardReader.isPair` 与 `MemoryService.isReadablePair` 对称放通合法错身页且在任一封 `RESTRICTED` 时拒绝读取
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=PASS3-02 E2E_TASK=PASS3-02 pnpm verify` 11/11 PASS 且构建体积在预算内

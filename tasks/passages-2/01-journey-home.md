# 01: 旅程首页

**What to build:** 打开共途首页，看到「正在同行」与「走过的路」两段。进行中的排在前面，其中本人当前能动手的优先；已完成的离开「正在同行」，已归档沉到最末。超过三张提供「查看全部」就地展开，超过十张提供状态筛选。加载中、真实空态、加载失败、部分区域失败各有独立表现。卡片展示主题、对方头像与昵称、城市、类型、是否续自某程，并在可发信时给出「写一张明信片」的入口。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 「正在同行」只含 `ACTIVE`；`COMPLETED` 与 `ARCHIVED` 进入「走过的路」，前者排在后者之前
- [ ] 排序：`canSend=true` 或本人 `PAUSED` 的 `ACTIVE` 排在其余 `ACTIVE` 之前；组内 `updatedAt DESC, id DESC`
- [ ] 0 / 1–3 / 4–9 / 10+ 四种数量策略各自成立，「查看全部」就地展开，不新增路由
- [ ] 卡片字段齐全：主题、对方头像与昵称、双方城市（缺失不补占位地名）、类型、续自标记、可发信文案
- [ ] `canSend` 只读服务端 `permissions.canSend`，不因 `ACTIVE` 推断
- [ ] 加载 / 空 / 错误 / 部分失败四态可区分；网络失败不得渲染成零条
- [ ] 1440 双列，768 与 390 单列，无横向溢出，主要操作不依赖悬停
- [ ] 删除已无引用的 `PostcardSurface.vue` 与 `RouteTrack.vue`，bundle 与 CSS 门禁仍通过
- [ ] 既有 `passages` E2E 全绿；未删断言、未放宽权限断言

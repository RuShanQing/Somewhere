# MEM2-12 附录 · 证据口径核查与补充（2026-11-18）

状态：**补充证据，不改变 MEM2-12 结论**（工程验收 DONE、产品发布 NO-GO）。本轮未改业务代码、未领取新票据、未运行 `--apply`、未清库、未改 `_prisma_migrations`。主归档：`tasks/archive/MEM2-12.md`。

## 1. media-orphan-audit 的数据来源核对

### 1.1 事实

- 审计对象是 `pg_dump` 克隆库 `somewhere_mem212_audit_20261117t152912z`（源 = `TEST_DATABASE_URL` 指向的隔离测试库，只读 dump；跑完删除）。
- 扫描目录 = `privateStorageDir(MEDIA_STORAGE_DIR)`；未配置时为系统临时目录下的 `somewhere-media-local`（本机 `/var/folders/.../T/somewhere-media-local`）。审计当时 **737** 个文件。
- 审计时账本：`media_assets=0`、`media_usage=0`、`media_reservations=0`、`media_contexts=0`；`users=6`。
- **账本为 0 的原因不是「从未上传」**：`media_assets.owner_id` → `users.id` 是 `ON DELETE CASCADE`，而 `apps/api/scripts/reset-test-db.mjs` 每次 E2E 前 `TRUNCATE ... "users" ... CASCADE`，把媒体账本连带清空；磁盘文件不受影响。因此「账本 0 + 磁盘非 0」是每次测试重置后的稳定形态。
- 文件时间分布（当前）：**831** 个 / 26 MB = Nov-15 **24** + Nov-16 **713** + Nov-17 **94**；审计发生在 `2026-11-17T15:29Z`（本地 23:29），当日 **94** 个文件晚于审计时刻 → `831 − 94 = 737`，与审计计数完全对齐。
- 命名形态：742 个无扩展名裸 UUID（`storage_key`），83 个 `.thumb.png`，6 个 `.thumb`；抽样文件为 70 字节 1×1 PNG，与 `tests/e2e/media-upload.spec.ts` 的浏览器生成小图特征一致。

### 1.2 分类（按可证明强度）

| 类别 | 数量 | 依据 |
|---|---|---|
| 对当前测试库可证的「无账本引用文件」 | 审计时 737；当前 831 | 账本 0 行，磁盘文件全部无引用 |
| 可归因的测试残留 | Nov-16 的 713 + Nov-17 的 94 | mtime 落在 E2E 运行窗口、UUID 命名、1×1 PNG 特征、上传用例存在 |
| 来源不明 | Nov-15 的 24 | 无账本、无逐文件日志；可能是 MEM2-07 实施期手动上传 |

### 1.3 限制（不得越过）

- 无法逐文件证明「由哪个用例 / 哪次运行产生」——没有 file→request 日志关联。
- 这批文件**不能**用来推断生产环境存在孤儿：本地替身目录与测试库生命周期不同步，且账本被测试重置清空。
- 本轮未运行 `--apply`、未删除任何媒体文件，也未改动存储目录。

## 2. reduced-motion 交互核对记录

### 2.1 方法与命令

临时 Playwright 脚本（**不并入常规 78 条**，运行后已删除文件、截图保留），复用真实两账号 + 书房 + 书页 + 附页流程：

```text
E2E_TASK=MEM2-12 pnpm exec playwright test --config tests/e2e/playwright.config.ts \
  --project=default tests/e2e/tmp-mem212-motion.spec.ts
→ 1 passed (5.9s)，exit 0
```

覆盖：`emulateMedia({ reducedMotion: 'reduce' })`、390 与 1440、纯键盘 Tab 导航 + Enter 拆封。

### 2.2 记录到的事实

- 封印态与可拆封态：`animationName = none`，`transitionDuration = 1e-05s`（即 0.01ms，reduced-motion 惯例值，实质无过渡）。
- 390 布局：`scrollWidth = 390 = innerWidth`，无横向溢出。
- 键盘：从文档开头按 Tab 可到达 `BUTTON[data-surprise-unseal]`；焦点样式 `outline: solid 2px`（可见焦点环），按 Enter 成功拆封并原位显示载荷。
- 1440：刷新后回到「可拆封」状态（拆封是组件内读取状态，不落库），再次键盘拆封成功——这是既有设计，不是缺陷。
- 截图（`artifacts/verification/MEM2-12/e2e/`）：`motion-sealed-390`、`motion-ready-focus-390`、`motion-open-390`、`motion-ready-focus-1440`、`motion-open-1440`。
- 目视复核：封印文案与按钮位置正常、焦点环清晰、拆封后正文原位出现、目录 / 分页 / 长文布局未被动画模式破坏。

### 2.3 缺口（不伪报 PASS）

- 以上是「可重复脚本 + 截图目视（由 AI 执行）」，**不是人类评审签署**。把 `animationName` 自动断言称为「人工核对」不成立。
- 未验证：读屏软件实机（VoiceOver / NVDA）、触屏手势、操作系统级「减少动态效果」开关下的真实设备表现、主观动效舒适度。
- 结论：AC-3 的工程证据充分；**「人工核对」若要求人类签署，则该签署位仍空缺**，需用户裁定是否接受本轮脚本 + 目视记录作为该项证据。

## 3. 迁移账本 41/40：事实与推断分离

### 3.1 事实（可直接复核）

| 事实 | 值 / 证据 |
|---|---|
| 测试库成功迁移数 | 41（`_prisma_migrations`，无失败 / 回滚行） |
| 仓库迁移目录数 | 40 |
| 多出行 | `20261110120000_add_world_letters` |
| 该行 checksum | `45f6c51cc35b0fe5bdf6ca0544a42d8f90be0baf452dee3dc714f7bf6912b916` |
| 该行时间 | `started_at = finished_at = 2026-11-10 22:14:08 (+08)` |
| 该行 `applied_steps_count` / `logs` | `1` / 空 |
| 仓库 / git 全历史是否含该名字 | 否（含 `git log -S`、`artifacts/`、`.codebuddy`） |
| 当前库是否存在 `%world%` 表 | 否 |
| 40 条仓库迁移中是否有 `DROP TABLE` | 否 |
| 该时点前后 | 23:32:39 应用 `20261110160000_add_literature_models`；次日 00:07 应用 `add_literature_audit_records` |
| 40 条重放结果 | 44 张表、schema 与 `schema.prisma` 完全一致（`migrate diff` 为空） |

### 3.2 推断（不可证实，标注为推断）

- **推断 A（中等置信）**：`add_world_letters` 是一次未进入提交的本地实验迁移，在 2026-11-10 当天被 16:00 的 `add_literature_models` 取代，其 SQL 对象随后被人工移除。
  依据：时间顺序（相隔 78 分钟）、git 无记录、库内无残留对象、当时的提交 `01382be` 只新增后续两条迁移。
- **替代解释 B（无法排除）**：该测试库曾从另一个工作区 / 快照恢复，该快照包含这一条迁移。
  依据：同样能解释「有账本行、无文件、无对象」；无法用现有证据区分 A 与 B。
- **不可复原**：`_prisma_migrations` 只存 SHA256，原始 SQL 无法反推；任何「它就是建了某张表」的说法都只能是猜测。

### 3.3 处理

- 未改 `_prisma_migrations`、未清空测试库、未重建；差异作为 Known Risk 保留（主归档 §9 + `tasks/current.md` §7）。
- 干净重放证据由 scratch 库提供（主归档 §5），与测试库现状**分开表述**：前者证明「仓库迁移自洽」，后者是「历史环境不干净」。

## 4. 对 MEM2-12 结论的影响

- 三项核查均为证据口径补充：AC-1、AC-2 的结论不变；AC-3 的工程证据增强，但**人类签署缺口如实登记**。
- 工程验收仍为 **DONE**；产品发布仍为 **NO-GO**，且不因本附录把任何 Blocker 降级。
- 新增登记：媒体文件缺逐文件归属、迁移原始 SQL 不可复原、reduced-motion 缺人类签署。

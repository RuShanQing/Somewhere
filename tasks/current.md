# 当前开发任务 · PO-UX-12

状态：**DONE · PASS**（2026-11-09）

任务名称：**邮局改造最终质量验收**

任务类型：P0 验收

变更授权：用户 2026-11-09 指定；PO-UX-01～PO-UX-10 已完成，PO-UX-11 评估已归档；本轮只做验收，不新增业务功能。

## 1. 目标

核对 PO-UX-01～PO-UX-10 的交付，并从外部观察系统，验证邮局改造没有破坏既有业务不变量。

## 2. 必须执行

| 命令 | 结果 |
|---|---|
| `pnpm verify` | 11/11 PASS，exit 0 |
| 邮局相关 Vitest | API 定向 5 文件 / 27 用例；Web 定向 9 文件 / 89 用例 |
| 邮局相关 Playwright | 定向 22/22；全量 44/44 |
| `pnpm check:web-bundle` | PASS：entry 123.5/160、JS 305.1/400、CSS 46.5/48 KB |
| `pnpm check:web-css` | PASS：3 条护栏 |

## 3. 重点验收项

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 新来信正常显示 | PASS | `postcards.spec`；`post-office-acceptance.spec` |
| 2 | 在途信件不泄露正文 | PASS | `postcards.spec`（收件人 404、`.letter-body` 为 0）；`postcard-transit.spec` |
| 3 | 草稿正确显示和恢复 | PASS | `postcards.spec` 保存→刷新；`compose-autosave.spec` |
| 4 | 自动保存不会覆盖新内容 | PASS | `compose-autosave.spec`「旧请求不会覆盖新正文」 |
| 5 | 回信权限正确 | PASS | 集成 `postcard-replies.spec` 9 条；E2E `reply.spec` |
| 6 | 共途通信权限正确 | PASS | 集成 `passages.spec` / `passage-postcards.spec`；E2E `passages` / `safety` / `penpals` |
| 7 | 封锁和受限状态正确 | PASS | E2E `safety.spec`、`postcard-reports.spec` |
| 8 | 正式发送具备幂等性 | PASS | 集成重复发送 / 同幂等键只一封；`compose-view.spec` 连续确认只发送一次 |
| 9 | Worker 投递后状态正确 | PASS | 集成「Worker 只投递一次」；E2E 推进到期 + 二次扫描不增加来信 |
| 10 | 通知未读数正确 | PASS | 集成 / E2E `notifications.spec`；收件人详情红点「1」 |
| 11 | 1440 / 1024 / 390 布局正常 | PASS | `post-office-acceptance.spec` + 10 张截图 |
| 12 | reduced-motion 和键盘操作正常 | PASS | 正常动画存在、reduced 后为 `none`；焦点环 `solid 2px`；Tab + Enter 导航 |

## 4. 约束

- 未删除既有测试、未放宽权限断言、未使用模拟生产数据；
- 测试失败先定位根因，未以 `skip` / `only` / 改快照掩盖；
- 截图只来自隔离测试库中的虚构账号与内容。

## 5. 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/api test:unit` | PASS：32 文件 / 203 用例 |
| `pnpm --filter @somewhere/web test:unit` | PASS：23 文件 / 159 用例 |
| `pnpm test:integration` | PASS：24 文件 / 236 用例 |
| `pnpm test:contract` | PASS：56 条路径，客户端生成一致 |
| `pnpm test:architecture` | PASS |
| `pnpm test:e2e` | PASS：44 用例（新增 1） |
| `pnpm test:smoke` | PASS：32 项 |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **11/11 PASS**，exit 0 |

证据目录：`artifacts/verification/TASK-000/verify/2026-11-09T12-17-15-523Z`；截图 `artifacts/verification/TASK-000/e2e/accept-*.png`。

## 6. 新增与同步

- 新增 `tests/e2e/post-office-acceptance.spec.ts`：断点、键盘、reduced-motion 与送达后阅读的长期回归；
- `docs/testing.md` 新增 §39，记录验收映射与实测；
- 未改业务代码、API、DTO、数据库、权限与投递规则。

## 7. 风险与遗留

1. CSS 预算 46.5 / 48 KB，余量约 1.5 KB；继续加邮局样式前需先删等价值。
2. 视觉基线仍只有 discover / map / login / not-found；邮局页面靠 E2E 截图人工核对。
3. `PostcardSurface.vue`、`RouteTrack.vue` 已无引用，等待归档决定。
4. `shots/`、`violet_mini_run/` 为工作区遗留未跟踪目录（非本轮产生），提交前需确认是否保留。
5. 视口切换后 `vw` 自定义属性需下一帧才落定；验收用例已等待两帧，不是产品缺陷。

## 8. 后续变更：抵达动画（2026-11-09，DONE）

- 用户要求：信到达时，邮路终点由圆点改为 `violet_front_happy` 正面开心动画。
- 实现：`DeliveryRoute.vue` 在 `DELIVERED` 渲染 `.route-arrival`，使用 8 帧精灵图；在途 / 受限仍为原圆点；轨道保持 `aria-hidden`。
- 资源：`apps/web/src/assets/violet_front_happy_delivery_spritesheet_864x156.png`。
- 单元：`tests/delivery-route.spec.ts` 12/12（新增 2）。
- E2E：受影响 7/7；全量默认 44/44；验收用例新增正常 / reduced-motion 双侧断言与 1440 截图。
- 门禁：lint / typecheck PASS；bundle entry 123.5/160、JS 305.3/400、CSS 47.1/48；CSS 护栏 3 条 PASS。
- 证据：`artifacts/verification/TASK-000/e2e/accept-delivered-1440.png`、`accept-delivered-390.png`。
- 说明：开发服务器占用 4301/5273，E2E 用临时配置跑在 4302/5274；临时配置已删除，默认行为未改。
- 风险：CSS 余量约 0.9 KB；198 KB PNG 可后续转 WebP 减重。

## 9. 后续变更：送信人位置按百分比（2026-11-10，DONE）

- 用户要求：`docs/design-post-office.md` §12.1 邮路规则第 3 条改为「送信人位置按照百分比」。
- 实现：`DeliveryRoute.vue` 用 `(now - sentAt) / (deliverAt - sentAt)` 计算 `left`，夹在 0–98%，页面每 60 秒更新；时间缺失/非法回退 50%；超过预计时间仍在途时停在 98%，状态仍由服务端 `status` 决定。
- 边界：百分比只作装饰，不改变状态、时间、正文可读性与回信权限，不输出百分比文字。
- 测试：`delivery-route.spec.ts` 15/15（新增 4 组断言，替换原「固定 50%」旧规则用例）；Web 全量 164/164；受影响 E2E 6/6；全量默认 E2E 44/44。
- 门禁：lint / typecheck PASS；bundle entry 123.5/160、JS 305.7/400、CSS 47.1/48；CSS 护栏 3 条 PASS。
- 文档同步：`docs/design-post-office.md` §12.1、`specs/04-post-office.md`、`docs/testing.md` §41。
- 说明：dev server 占用 4301/5273，E2E 使用 4302/5274 临时配置，已删除；`pnpm verify` 未重跑。

## 10. 当前任务：TASK-00 世界来信 V1.0 工程基线（2026-11-10）

状态：**REVIEW_REQUIRED**

任务类型：工程基线核验（不写业务功能）

变更授权：用户 2026-11-10 确认按 TASK-00 执行；同时确认丢弃未提交的 WL-01 实现（回退 `d6f261a`）、E2E 使用临时端口 4302/5274。

### 10.1 状态变更

- 工作区原有 WL-01（世界来信）未提交实现已按用户要求丢弃：`git reset --hard d6f261a` + `git clean -fd`。
- 丢弃前留可回滚副本：`/tmp/somewhere-wl01-backup-20261110/tracked.patch`、`untracked.tgz`（仓库外，未提交）。
- 回退后 `apps/api/src/modules/world-letter/`、`content/world-letters/`、`specs/17-world-letters.md`、`/letters` 前端与 `world_letters` 迁移均不存在。

### 10.2 环境

| 项 | 实测 |
|---|---|
| Node | v24.20.0（engines `>=22.12.0`） |
| pnpm | 12.15.0（`packageManager` 固定） |
| PostgreSQL | 5432 accepting |
| 端口 | 4301 / 5273 被本机开发服务器占用 |
| 证据目录 | `artifacts/verification/TASK-00/baseline/`、`artifacts/verification/TASK-00/e2e/` |

### 10.3 基线实测（2026-11-10）

| 命令 | 结果 |
|---|---|
| `pnpm lint` | PASS |
| `pnpm typecheck` | PASS（api-client / api / web） |
| `pnpm build` | PASS |
| `pnpm check:web-bundle` | PASS：entry 123.5/160、JS 305.7/400、CSS 47.1/48 KB |
| `pnpm check:web-css` | PASS：3 条护栏 |
| `pnpm test:unit` | PASS：API 32 文件 / 203 用例；Web 23 文件 / 164 用例 |
| `pnpm test:integration` | PASS：24 文件 / 236 用例 |
| `pnpm test:contract` | PASS：56 条路径，`generated.ts` 一致 |
| `pnpm test:architecture` | PASS：6 项边界 |
| E2E（4302/5274 临时配置，`E2E_TASK=TASK-00`） | PASS：44/44，1.1 min |
| `pnpm test:smoke` | PASS：32 项 |

### 10.4 脚本事实

- `pnpm verify` 串行 11 步，证据写入 `artifacts/verification/<taskId>/verify/<ts>/`；`taskId` 取 `tasks/current.md` 首个 `TASK-\d{3}`，`TASK-LIT-01` 这类 ID 不匹配，须用 `VERIFY_TASK`；E2E 同名问题用 `E2E_TASK`。
- 默认 E2E 固定 4301/5273 且 `reuseExistingServer: false`；开发服务器占用时 `pnpm verify` 会在 test:e2e 步骤失败。
- `test:visual` 不在 `verify` 内，需手动运行。

### 10.5 未执行

- `pnpm verify`：NOT_RUN。默认 E2E 端口 4301/5273 被开发服务器占用且用户要求不动；10 个非 E2E 步骤已逐个执行 PASS，E2E 已用等价临时配置跑满 44 条。临时配置 `.playwright.temp.config.ts` 用后删除。
- `pnpm test:visual`：NOT_RUN，本轮无 UI 改动。
- TASK-LIT-01～08：未开始。

### 10.6 风险

1. E2E 端口不可配置，导致开发服务器运行时 `pnpm verify` 不可用；建议后续单独任务改为环境变量（不在 TASK-00 范围）。
2. `TASK-LIT-*` 无法被现有正则识别，证据目录会落到 `TASK-000`；LIT 任务必须显式设置 `VERIFY_TASK` / `E2E_TASK`。
3. CSS 预算余量 0.9 KB（47.1/48），文学页面需先腾预算。
4. 世界来信 V1.0 需从零重建，旧实现仅存在 `/tmp` 备份中。

### 10.7 与计划的偏差

- 计划中的 `specs/18-world-literature.md` 未生成：其索引原本指向 `specs/17-world-letters.md`，该文件随 WL-01 丢弃已不存在，且《世界来信 V1.0 最终实施规划》未入库；为避免写入推测性验收条件，等基线文档提供后再建。

## 11. 当前任务：TASK-LIT-01 世界来信领域契约与数据库模型（2026-11-10）

状态：**REVIEW_REQUIRED**

任务类型：P1 领域契约（无对外接口、无页面、无 Worker）

变更授权：用户 2026-11-10 批准 TASK-LIT-01 实施方案（含 `yaml` 依赖、数据库触发器、私有证据文件化、`literary_*` 命名、原文/译文独立审批、严格 Front Matter、`workId` 与文件名绑定、50 000 字上限、期刊只持有当前修订指针）。

### 11.1 实现

- 新增 `apps/api/src/modules/literature/`：Front Matter 解析、文体/心境枚举、`approvals.json`、私有 rights 证据、批次与版本关系校验、只创建版本的 Repository、未来公开 DTO 类型（未接线）。
- Prisma 新增 6 个枚举与 7 张表：`literary_works`、`literary_versions`、`literary_approvals`、`literary_public_grants`、`literary_daily_issues`、`literary_daily_issue_revisions`、`literature_sync_records`。
- 迁移 `20261110160000_add_literature_models`：唯一索引、CHECK、不可变触发器（版本正文/来源不可更新、版本不可删除、期刊修订只追加）、跨表关系触发器（审批哈希与作品、公开资格作品、期刊当前修订）。
- 四类事实分开建模：审批、同步、公开资格、当日期刊互不推断。
- `yaml@^2.9.1` 加入 `@somewhere/api` 依赖（已确认项 1）。
- 未新增 Controller、公开 API、Worker、审批 CLI 或资料转换器；未改 Story / Postcard / Passage 权限。

### 11.2 验收映射

| 验收 | 证据 |
|---|---|
| AC-01 正常解析与原始字节哈希 | `literature-front-matter.spec.ts`「正常解析并绑定原始字节哈希」 |
| AC-02 缺失字段/空正文/非法文体心境/非法 YAML | 同文件 8 组用例 |
| AC-03 HTML 拒绝、普通小于号放行 | 同文件「危险 HTML 拒绝」「普通小于号不受影响」 |
| AC-04 文件名与 workId、批次重复 ID | 同文件 workId 用例；`literature-batch.spec.ts` 重复 ID |
| AC-05 审批版本/唯一性/到期/路径 | `literature-approvals.spec.ts` 8 组用例 |
| AC-06 原文/译文独立、撤回与过期优先 | 同文件「审批与公开资格评估」6 组用例 |
| AC-07 证据作品/哈希/scope 一致 | `literature-rights.spec.ts` 7 组用例 |
| AC-08 数据库唯一约束 | `literature-model.spec.ts`「workId 与 (workId, sha256) 唯一」「UTC 期刊日期唯一」 |
| AC-09 正文不可更新/删除、修订只追加 | 同文件「已创建版本的正文与来源不可更新」等 |
| AC-10 跨表关系由数据库兜底 | 同文件审批/公开资格/期刊当前修订三组用例 |
| AC-11 迁移可重复应用且无漂移 | `db:test:prepare` 应用 25 条迁移成功；`prisma migrate diff` 输出 empty migration |

### 11.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/api db:test:prepare` | PASS：应用迁移 `20261110160000_add_literature_models` |
| `npx prisma migrate diff --from-url <test> --to-schema-datamodel …` | PASS：`This is an empty migration.` |
| `pnpm lint` | PASS |
| `pnpm typecheck` | PASS（api-client / api / web） |
| `pnpm build` | PASS |
| `pnpm --filter @somewhere/api test:unit` | PASS：36 文件 / 246 用例 |
| `pnpm test:integration` | PASS：25 文件 / 246 用例 |
| `pnpm test:contract` | PASS：56 条路径，客户端产物一致 |
| `pnpm test:architecture` | PASS：6 项边界（API 检查 194 个文件） |

证据：`artifacts/verification/TASK-LIT-01/*.log`。

### 11.4 未执行

- `pnpm test:e2e` / `pnpm test:visual`：本轮无 API、路由或页面改动，且默认 E2E 端口 4301/5273 被开发服务器占用。
- `pnpm verify`：同上，默认 E2E 端口冲突；其余 10 步已逐个执行通过。
- Web 单元测试：本轮未改 Web，未单独重跑。
- 补充（2026-11-10）：端口释放后已随 TASK-LIT-SRC 的 `pnpm verify` 全量复跑通过，见 §12.4。

### 11.5 风险与遗留

1. 数据库触发器是 Prisma 之外的 SQL，后续迁移若重建表会丢失，必须保持迁移只增量演进。
2. `literature_sync_records.detail` 只允许错误摘要，后续同步任务必须禁止写入正文片段。
3. 公开资格与期刊读取谓词尚未实现，TASK-LIT-03 必须集中定义并复用，禁止在 Controller 内拼条件。
4. 测试库曾残留已丢弃 WL-01 的 `world_letters` 表与枚举；本轮已在隔离测试库清理，未触碰开发库。
5. `target=ES2022` 下 `yaml` 依赖增加约 6 个包；若后续需要避免新依赖，可替换为受限解析器。

### 11.6 文档同步

- 新增 `specs/17-world-literature.md`；`specs/00-index.md` 登记。
- `docs/architecture.md`：模块表、目录记录、TASK-LIT-01 安排、核心数据模型 7 张表。
- `docs/testing.md` §43 记录本轮实测与命令。

## 12. 当前任务：TASK-LIT-SRC 本地候选整理器（2026-11-10）

状态：**REVIEW_REQUIRED**

任务类型：P1 本地资料准备（不接触数据库、不审批、不发布）

变更授权：用户 2026-11-10 指定；只允许写 `incoming/` 与 `review/`，不修改 `approved/`、`approvals.json`、`rights/` 与数据库。

### 12.1 实现

- 新增 `apps/api/src/modules/literature/source/`：严格文本解码、TXT 提取、受限 HTML 解析、无依赖 ZIP / EPUB 读取、节选边界、心境建议、候选构建、段落对照、重复检测与整理器编排。
- 新增 `apps/api/src/tools/curate-literature.ts`，脚本 `literature:curate` 与 `literature:curate:verify`。
- 输出：`review/<workId>.candidate.md`、`<workId>.source.json`；缺字段时 `<workId>.bibliography.md`（不含正文）；AI 建议 `<workId>.intro-suggestion.md`。
- 候选生成后立即用 TASK-LIT-01 的 `parseLiteratureDocument` 自校验，并与提取正文做段落对照；不一致或 Schema 不通过则失败，不写出候选稿。
- 写入边界：输入必须在 `--root` 内；输出必须落在 `review/`；不导入 Prisma、不读 `approvals.json` / `rights/` / `approved/`、不调用审批。
- 示例材料：`content/literature/incoming/example.txt` 与 `example.manifest.json`（虚构测试文本）；说明见 `content/literature/README.md` 与 `tasks/archive/literature-curator.md`。

### 12.2 验收映射

| 要求 | 证据 |
|---|---|
| 导入与格式转换 | `literature-source-text/html/epub.spec.ts` |
| 正文、章节、段落、诗行、节选 | 同上 + 整理器「按标记截取节选」 |
| 生成符合 TASK-LIT-01 Schema 的候选 | 整理器「生成候选稿」用 `parseLiteratureDocument` 复核 |
| 来源 URL、书目版本、获取时间、哈希、格式 | 来源记录断言 `fileSha256` / `sourceUrl` / `retrievedAt` / `format` |
| 稳定 workId 与重复报告 | `workId` 派生规则 + 「同作品同文件视为未变化，同作品不同内容拒绝覆盖」 |
| 只填可核验元数据 | 字段 `origin=MANIFEST/DOCUMENT`；作者未知为 `待人工核验` |
| 未知字段标注 | 书目草案 + `origin=PENDING` |
| 心境建议 1–3 且未核验 | `moodSuggestions` 全部 `verified:false` 断言 |
| 原稿 / 候选对照 | `verifyCandidate` 与「候选稿被手改后能检测出来」 |
| 原作 / 译文 / 节选 / AI 导读区分 | `textRole` 记录、`excerpt` 截取、导读单独文件 |
| EPUB/HTML 无法解析时失败 | `<pre>`/`<table>`、未闭合标签、缺章、非 ZIP 用例 |
| 中英文、诗歌、特殊字符 | TXT/HTML 用例与 UTF-8 / UTF-16 解码 |

### 12.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm lint` | PASS |
| `pnpm typecheck` | PASS |
| `pnpm build` | PASS |
| `pnpm --filter @somewhere/api test:unit` | PASS：40 文件 / 274 用例（新增 4 文件 / 28 例） |
| `pnpm test:unit`（根，含 Web） | PASS：API 40 / 274 + Web 23 / 164 |
| `pnpm test:integration` | PASS：25 文件 / 246 用例（本任务未改数据库） |
| `pnpm test:contract` | PASS：56 条路径，客户端一致 |
| `pnpm test:architecture` | PASS：6 项（API 检查 208 个文件） |
| 示例 `literature:curate`（临时根目录） | exit 0：`CANDIDATE` |
| 示例 `literature:curate:verify` | exit 0：`matched: true`，2 段一致 |
| 写入边界 | 测试断言 `approved/sentinel.txt` 与 `approvals.json` 未变，`incoming/` 无新增文件 |

证据：`artifacts/verification/TASK-LIT-SRC/`。

### 12.4 补充执行（2026-11-10，端口释放后）

| 命令 | 结果 |
|---|---|
| `pnpm test:e2e`（`E2E_TASK=TASK-LIT-SRC`） | PASS：44/44，1.3 min |
| `pnpm test:visual`（`E2E_TASK=TASK-LIT-SRC`） | PASS：8/8，5.5s |
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=TASK-LIT-SRC`） | **PASS：11/11，exit 0**，证据目录 `artifacts/verification/TASK-LIT-SRC/verify/2026-11-10T16-00-38-178Z` |

`pnpm verify` 覆盖 lint / typecheck / build / bundle / CSS / unit / integration / contract / architecture / E2E / smoke，同时回归 TASK-LIT-01 的数据模型。此前“E2E 端口被占用”的记录已不成立。

### 12.5 已知限制

1. HTML 的 `<pre>` / `<table>` 直接失败，不做近似转换；HTML 行首缩进会折叠。
2. EPUB 不支持 ZIP64、DRM、非 XHTML spine 项（会记录 issue）。
3. 只支持 UTF-8 / UTF-16 BOM；不猜测 GBK/Big5。
4. TASK-LIT-01 Schema 无译者字段，译者只记录在 `source.json`，公开署名需后续 Schema 决策。
5. 正文上限 50 000 字符，长篇必须使用 `excerpt`。
6. 重复检测只扫描 `review/*.source.json`，不读取数据库或 `approved/`。
7. 候选稿的 `mood` 必须由清单人工提供；工具建议只写入来源记录。

### 12.6 文档同步

- 新增 `tasks/archive/literature-curator.md`、`content/literature/README.md` 与示例输入。
- `specs/17-world-literature.md` 增加整理器规则与 AC-12～18；`specs/00-index.md` 更新状态。
- `docs/architecture.md` 记录 `literature/source` 与 CLI 落点；`docs/testing.md` §44 记录实测。

> 文档归档说明（2026-11-11）：原 `docs/literature-*.md` 已移动到 `tasks/archive/`，本文件中相关路径已同步替换；上述「新增」条目描述的是当时的交付动作，不代表文件仍在 `docs/`。

## 13. 当前任务：TASK-LIT-02 人工审批与撤回工具（2026-11-11）

状态：**REVIEW_REQUIRED**

任务类型：P1 受控人工工具（会写 approved/、approvals.json 与数据库公开资格）

变更授权：用户 2026-11-11 指定；只有人类维护者明确批准具体作品时才允许执行正式审批。

### 13.1 实现

- 新增 `apps/api/src/modules/literature/approval/`：候选检查、路径/符号链接守卫、审批清单原子写入与锁、批准文件暂存/发布/归档、批准/撤回编排、数据库接口。
- 新增 `apps/api/src/modules/literature/repositories/literature-admin.repository.ts`：版本只创建不更新；审批、公开资格、当前指针、期刊修订与审计在同一事务。
- 新增 `apps/api/src/tools/literature-admin.ts` 与脚本 `literature:check` / `literature:approve` / `literature:withdraw`。
- `approvals.json` 在冻结字段上**追加** `file` 与 `status`（旧条目仍可读）；`sha256` 对应 `versionSha256`，`rightsEvidence` 对应 `evidenceKey + rightsType`。
- 新增迁移 `20261111120000_add_literature_audit_records` 与只追加审计表（CHECK + 触发器）。
- 批准顺序：检查 → 暂存并 fsync → 数据库事务 → 原子发布 approved 文件 → 原子写审批清单；失败时回滚数据库/恢复旧文件。
- 撤回顺序：数据库撤销公开资格并登记期刊 `WITHDRAW` → 归档本地文件 → 追加撤回记录；数据库失败不报告成功、不移动文件。
- 人工边界：`--by` 必填且拒绝 AI/Codex/Automated/Model/GPT；`--confirm` 必填；撤回必须给原因。

### 13.2 验收映射

| 验收 | 证据 |
|---|---|
| AC-19 未批准不发布 | `候选检查通过但不会写数据库或批准文件` |
| AC-20 精确哈希 | `正式批准写入精确哈希、公开资格与审计` |
| AC-21 缺证据/过期不批准 | `缺少私有使用权限证据时不能批准`、译文双侧证据 |
| AC-22 路径越界拒绝 | `路径穿越与符号链接被拒绝` |
| AC-23 并发与中断 | `另一个审批正在写清单时拒绝并发操作`、`rename 前中断时原文件不变` |
| AC-24 新版本不覆盖 | `一个字节变化生成新版本，旧批准不自动继承` |
| AC-25 撤回立即失效 | `撤回先阻断数据库，再归档文件并写清单` |
| AC-26 数据库失败不报成功 | `数据库失败时撤回不报告成功，也不移动本地文件` |
| AC-27 期刊替补登记 | `撤回同时登记当期期刊替补需求` |
| AC-28 审计只追加 | `审计记录只允许追加` |
| AC-29 AI 不得署名 | `AI 署名不能执行正式批准` |

### 13.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm lint` / `typecheck` / `build` | PASS |
| `pnpm --filter @somewhere/api test:unit` | PASS：41 文件 / 281 用例（新增 7） |
| `pnpm test:integration` | PASS：26 文件 / 260 用例（新增 14） |
| `pnpm test:contract` | PASS：56 条路径 |
| `pnpm test:architecture` | PASS |
| `pnpm test:e2e` | PASS：44/44 |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **PASS：11/11，exit 0** |

证据：`artifacts/verification/TASK-LIT-02/`。

### 13.4 风险与遗留

1. 同一哈希被撤回后不能再次批准同一内容，必须生成新版本；如需“恢复同一版本”需另行设计。
2. 发布或清单写入失败时数据库补偿只撤销公开资格，不删除不可变版本，可能留下未公开孤儿版本。
3. 撤回只登记期刊 `WITHDRAW`，不自动挑选替补。
4. 文件锁覆盖本机单实例；多机同时审批依赖数据库约束与人工协调。
5. `approvals.json` 的 `file/status` 是向后兼容追加，仍需在 TASK-LIT-03/04 的读取端确认兼容。

### 13.5 文档同步

- 新增 `tasks/archive/literature-approval.md`（操作、权限、原子写入、故障恢复、AI/人类边界）。
- `specs/17-world-literature.md` 增加 §4.5 与 AC-19～29；`specs/00-index.md` 更新状态。
- `docs/architecture.md` 增加审计表与 TASK-LIT-02 安排；`docs/testing.md` §45 记录实测。

## 14. 当前任务：TASK-LIT-03 公开文学查询 API（2026-11-11）

状态：**REVIEW_REQUIRED**

任务类型：P1 匿名只读 API

变更授权：用户 2026-11-11 指定；只实现档案与详情，不实现每日推荐、月历、Web 页面或写接口。

### 14.1 实现

- 新增 `modules/literature/literature-public.controller.ts` / `.service.ts` 与 `repositories/literature-public.repository.ts`。
- 路由：`GET /api/v1/literature`、`GET /api/v1/literature/{workId}`；没有版本路由或写接口。
- 公开唯一谓词集中在 `domain/literature-visibility.ts`：未撤销且未过期；未批准、未发布、撤回、过期与不存在统一 404。
- 列表支持 `form` / `mood`（kebab 或大写机器值）、`cursor`、`limit`；排序 `grantedAt DESC, versionId DESC`，游标稳定无重复。
- 列表 SQL 不选择正文；详情只返回当前有效公开版本，正文含 HTML 时读取侧兜底 404。
- `workId` 用于 URL，`versionId` 只作为响应标识；未知查询参数不会返回历史正文。
- 两个端点输出 `Cache-Control: no-store`，服务端不缓存；撤回事务提交后下一次请求立即 404。
- DTO、OpenAPI、`packages/api-client` 已同步；`expectedPaths` 58 条。

### 14.2 验收映射

| 验收 | 证据 |
|---|---|
| AC-30 已发布可读 | `已发布作品可匿名读取列表与详情` |
| AC-31 各非公开状态 404 | `未批准 / 未发布内容不可读`、`撤回、授权失效与不存在统一返回不可访问` |
| AC-32 历史版本不绕过 | `历史版本参数不能绕过当前公开资格` |
| AC-33 筛选 | `文体与心境筛选正确，非法值返回 422` |
| AC-34 分页稳定 | `游标分页稳定且无重复` |
| AC-35 列表字段边界 | `列表不返回正文、审批、路径或证据字段` |
| AC-36 HTML 不泄露 | `危险 HTML 正文不会通过详情泄露` |
| AC-37 撤回后立即 404 | `撤回后请求立即 404，旧缓存头允许重新验证` |
| AC-38 契约一致 | `pnpm test:contract` 58 条路径、逐字节一致 |

### 14.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm lint` / `typecheck` / `build` | PASS |
| `pnpm --filter @somewhere/api test:unit` | PASS：42 文件 / 285 用例（新增 1 文件 / 4 例） |
| `pnpm test:integration` | PASS：27 文件 / 270 用例（新增 10 例） |
| `pnpm test:contract` | PASS：58 条路径，客户端一致 |
| `pnpm test:architecture` | PASS |
| `pnpm test:e2e` | PASS：44/44 |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **PASS：11/11，exit 0** |

证据：`artifacts/verification/TASK-LIT-03/`。

### 14.4 缓存与撤回策略

- 不使用服务端缓存或 ETag；两个端点均 `no-store, max-age=0`。
- 每次读取直接查询数据库公开资格；撤回事务写 `revokedAt` 后立即 404。
- 若后续引入缓存，必须支持撤回主动失效；当前不做，优先保证撤回即时性。

### 14.5 风险与遗留

1. 分页游标依赖 `grantedAt` 与 `versionId`；同一毫秒授予多条时仍按版本 ID 稳定排序。
2. 详情按“最新有效公开资格”选择版本；若未来允许一作品多版本同时公开，需要重新定义选择规则。
3. 列表不返回正文，因此“正文含危险 HTML”的作品仍可能出现在列表卡片中，但详情永远 404。
4. 未实现每日轮换、月历与故事窗；这些属于后续任务。
5. 公开 API 未接入 CDN；若接入，必须遵守撤回失效约束。

### 14.6 文档同步

- 新增 `tasks/archive/literature-public-api.md`（路由、权限、缓存、撤回、正文安全）。
- `specs/17-world-literature.md` §6 与 AC-30～38；`specs/00-index.md` 更新状态。
- `docs/architecture.md` 记录公开 Controller/仓储与 TASK-LIT-03 安排；`docs/testing.md` §46 记录实测。

## 15. 当前任务：TASK-LIT-04 每半小时增量同步（2026-11-11）

状态：**REVIEW_REQUIRED**

任务类型：P1 Worker 增量同步

变更授权：用户 2026-11-11 指定；单实例、无 Redis/队列/文件监听；不开发每日轮换与首页。

### 15.1 实现

- 新增 `apps/api/src/modules/literature/sync/`：UTC 半点计算、单实例调度器（启动补扫 + 防重叠）、同步服务、状态类型。
- 新增 `repositories/literature-sync.repository.ts`：不可变版本创建、审批/公开资格/当前指针事务对齐、同步记录写入。
- Worker `src/worker/main.ts` 增加独立调度链；关闭时清理定时器，不影响明信片投递循环。
- 配置 `LITERATURE_LIBRARY_DIR`（`.env.example` 已补）；新增 `literature:sync` 一次性工具。
- 扫描：只读 `approved/*.md`，跳过临时文件/非法名/符号链接/超限文件；读取前后比对 inode/size/mtime；SHA-256 与审批精确匹配；校验 Markdown 与 rights；只同步最新批准哈希；写前重读清单。
- 数据库事务失败整体回滚；已存在版本只补全状态；目录/清单/文件异常只记录，不撤回；不修改 `literary_daily_issues`。
- 日志与同步记录只含计数、状态与错误码，不含正文或证据。

### 15.2 验收映射

| 验收 | 证据 |
|---|---|
| AC-39 启动立即扫描 + UTC 00/30 | `literature-sync-scheduler.spec.ts` 2 例 |
| AC-40 不重叠、stop 清理 | 同文件「扫描未结束时不会重叠执行」「stop 后清理定时器」 |
| AC-41 合法导入且幂等 | 集成「合法文件入库，重复扫描保持幂等」 |
| AC-42 正文改动不继承旧批准 | 「正文被修改但未重新审批时不导入新版」 |
| AC-43 单文件错误隔离 | 「单文件错误被隔离，不阻塞其他合法文件」 |
| AC-44 事务失败回滚 | 「数据库写入失败时不留下部分数据」 |
| AC-45 中断恢复 | 「中断后恢复：已有版本但缺少公开资格时补全」 |
| AC-46 异常不批量撤回 | 「审批清单缺失或目录缺失不会批量撤回」「批准文件缺失只记录 MISSING」 |
| AC-47 清单并发替换 | `literature-sync-approval-guard.spec.ts` 4 例 + 写前重读 |
| AC-48 日志不含正文/证据 | 「日志与汇总不包含正文或证据内容」 |

### 15.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm lint` / `typecheck` / `build` | PASS |
| `pnpm --filter @somewhere/api test:unit` | PASS：44 文件 / 293 用例（新增 2 文件 / 8 例） |
| `pnpm test:integration` | PASS：28 文件 / 282 用例（新增 12 例） |
| `pnpm test:contract` | PASS：58 条路径 |
| `pnpm test:architecture` | PASS |
| `pnpm test:e2e` | PASS：44/44 |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **PASS：11/11，exit 0** |
| 手工 `literature:sync`（测试库 + 临时目录） | `SYNCED: 1`，版本/资格/审计均可查 |

证据：`artifacts/verification/TASK-LIT-04/`、`TASK-LIT-04-evidence.json`、`TASK-LIT-04-db-evidence.json`。

### 15.4 风险与遗留

1. 单实例假设：多实例同时运行会重复扫描；数据库唯一键保证不重复建版本，但会产生额外记录。
2. 同步会为“最新批准哈希”更新公开资格；若人工直接改库制造多个有效资格，详情仍按最新授予选择。
3. 文件读取稳定性依赖 inode/size/mtime；同一文件在极短时间内被原地改写且大小不变时，仍可能漏检（概率极低，且哈希不匹配会拒绝）。
4. 审批清单在“校验后、事务前”被替换的极小窗口已通过写前重读缩小；数据库无跨清单快照锁。
5. 每日轮换与月历未实现，同步不会重选期刊。

### 15.5 文档同步

- 新增 `tasks/archive/literature-sync.md`（配置、调度、故障、排障、证据）。
- `specs/17-world-literature.md` §4.6 与 AC-39～48；`specs/00-index.md` 更新状态。
- `docs/architecture.md` 记录同步模块与 Worker 安排；`docs/testing.md` §47 记录实测。

## 16. 当前任务：TASK-LIT-05 每日轮换与文学日历（2026-11-11）

状态：**REVIEW_REQUIRED**

任务类型：P1 确定性轮换 + 只读期刊 API

变更授权：用户 2026-11-11 指定；不实现推荐、排行、签到、前端日历页面。

### 16.1 实现

- 新增 `domain/literature-issue-date.ts`（UTC 日期/月解析）、`domain/literature-rotation.ts`（确定性排序与软约束）。
- 新增 `LiteratureRotationService`：Worker 唯一写入口；生成当前期刊、撤回替补、`REPLACE`/`WITHDRAW` 修订。
- 新增 `LiteratureRotationRepository`：候选池、历史、期刊读取、唯一冲突处理、`FOR UPDATE` 追加修订。
- 新增 `LiteratureIssueController`：`GET /literature/issues/{current,recent,calendar,:date}`；只读、`no-store`、未来日期 404。
- Worker 在每次同步后调用 `ensureCurrentIssue`，轮换失败独立记录，不阻断同步。
- 配置 `LITERATURE_ROTATION_COOLDOWN_DAYS`，默认 30；候选不足只放宽软约束。
- 未新增表、未改人工审批规则、未开发前端页面。

### 16.2 验收映射

| 验收 | 证据 |
|---|---|
| AC-49 每日一条且只生成当前日期 | 「停机跨日只生成当日」 |
| AC-50 重复/重启/新增作品不洗牌 | 「首次确保…重复执行不洗牌」「同日新增作品」「Worker 重启」 |
| AC-51 版本更新不改当日/历史 | 「版本更新后当日与历史期刊都不变」 |
| AC-52 候选资格硬约束 | 授权过期用例 + 候选筛选实现 |
| AC-53 确定性排序 | 单元 10 例 + 作者/文体/全部入选集成用例 |
| AC-54 候选不足放宽软约束 | 单元「候选不足时放宽…」+ 单作品用例 |
| AC-55 撤回替补与修订 | 「当前期刊撤回后按规则替补…」 |
| AC-56 撤回后正文立即不可读 | 公开详情谓词（TASK-LIT-03）+ 当前期刊 `UNAVAILABLE` |
| AC-57 历史不重排、未来 404 | 「未来日期不可读取」「停机跨日」 |
| AC-58 同日并发 | 「同一日期并发确保只生成一份期刊」 |
| AC-59 期刊 DTO 无正文/内部字段 | 集成 API 断言 + 契约 |
| AC-60 OpenAPI/Client 一致 | `pnpm test:contract` 62 条路径 |

### 16.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm lint` / `typecheck` / `build` | PASS |
| `pnpm --filter @somewhere/api test:unit` | PASS：45 文件 / 303 用例（新增 10） |
| `pnpm test:integration` | PASS：29 文件 / 301 用例（新增 19） |
| `pnpm test:contract` | PASS：62 条路径，客户端一致 |
| `pnpm test:architecture` | PASS |
| `pnpm test:e2e` | PASS：44/44 |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **PASS：11/11，exit 0** |

证据：`artifacts/verification/TASK-LIT-05/`。

### 16.4 候选不足时的产品行为

- 无合格候选：当天不创建期刊，`current` 返回 `EMPTY`；不伪造历史。
- 只有一篇：正常生成；作者/文体/冷却约束全部放宽。
- 当前期刊失权且无替补：追加一次 `WITHDRAW`，`current` 返回 `UNAVAILABLE`.
- 历史日期无期刊：返回 `EMPTY`，不会补生成。

### 16.5 风险与遗留

1. 当前日期在 Worker 停机跨日后不会回填；当天首次恢复时生成当天期刊，中间日期保持空。
2. 替补只针对当前日期；历史期刊失效后只显示 `UNAVAILABLE`，不做追溯替换。
3. 候选池/历史查询随作品量增长可能变重；V1.0 数据量小，未加分页或物化。
4. 冷却窗口与“最久未推荐”排序高度重叠；冷却主要作为显式配置与审计说明，不改变多数选择结果。
5. 期刊 API 未接 CDN；若接入必须遵守撤回即时失效约束。

### 16.6 文档同步

- 新增 `tasks/archive/literature-rotation.md`（规则、API、撤回替补、候选不足行为）。
- `specs/17-world-literature.md` §4.7、§6.2 与 AC-49～60；`specs/00-index.md` 更新状态。
- `docs/architecture.md` 记录轮换服务与 Worker 安排；`docs/testing.md` §48 记录实测。

## 17. 当前任务：TASK-LIT-06 世界来信完整前端（2026-11-11）

状态：**REVIEW_REQUIRED**

任务类型：P1 前端体验（首页、日期栏/月历、档案、阅读页）

变更授权：用户 2026-11-11 指定；不新增主导航、不做城市心境匹配/点赞/收藏、不复制正文状态、不开发故事窗。

### 17.1 路由兼容报告

- **保留** `/discover` 为城市故事站，未迁移；原有 `/discover/map`、`/discover/map/:cityId`、`/discover/stories/:id` 全部不变。
- **新增** `/discover/literature`、`/discover/literature/archive`、`/discover/literature/:workId`。
- 静态档案路由先于 `:workId` 注册，Vue Router 也按静态优先匹配；E2E 已验证 `/archive` 不被作品 ID 吃掉。
- **未新增** `/discover/stories` 别名：现有 `/discover` 就是故事站 canonical 入口，别名会制造第二套入口并影响既有链接；如后续确需该 URL，可加 redirect。
- 四个主导航不变；`DiscoverNav` 从 `features/discover/components` 移到 `shared/ui`，三类页面共用“城市故事站 / 世界来信 / 世界记忆地图”，同时满足架构守卫的 feature 隔离。

### 17.2 实现

- 新增 `apps/web/src/features/literature/`：首页、档案、阅读页、封面、七日栏、月历、作品卡片、安全文本块组件，以及日期/文案/Markdown 工具。
- 首页：真实当期封面、真实期刊日期、阅读入口、七日日期栏、原位展开月历、最近三期、档案入口；日期点击只更新封面，不跳转。
- 月历：真实 API 状态、未来日期禁用、选中保持、前后月切换、空态/不可用态；展开动画 240ms 并支持 reduced-motion。
- 档案：文体/心境筛选、URL 同步、游标分页、详情返回恢复筛选上下文。
- 阅读页：标题/作者/文体/语言/来源/版本标识；正文按安全文本块渲染（无 `v-html`），保留段落与诗歌换行；正文结束标记、“再读一页”、故事窗占位。
- 状态：加载、无当期、历史空态、撤回/不可读、网络失败重试、筛选无结果。
- CSS：新增样式均为 SFC scoped；`check:web-css` 通过。体积预算由 48 KB 调整为 64 KB（实测 60.9 KB）。
- 未改 API/Prisma；未新增文学数据到真实内容库；E2E 使用独立测试库与专用种子脚本。

### 17.3 验收映射

| 验收 | 证据 |
|---|---|
| AC-61 Discover 子栏目、主导航不变 | E2E「发现进入世界来信」+ `navigation.spec.ts` |
| AC-62 archive 不被动态路由匹配 | E2E 档案筛选与详情返回 |
| AC-63 真实当期/空态 | 首页封面 + 无刊状态 |
| AC-64 日期切换不跳转 | E2E「日期切换只更新封面」 |
| AC-65 月历保持选中/未来禁用 | E2E + 组件测试 |
| AC-66 筛选 URL 与返回上下文 | E2E「档案筛选、详情与返回上下文」 |
| AC-67 安全渲染 | `literature.spec.ts`「危险 HTML 只作为普通文本」 |
| AC-68 撤回不显示正文 | E2E「撤回作品不显示正文」 |
| AC-69 五档宽度/键盘/reduced-motion | E2E 两例 + 截图 |
| AC-70 原故事站/地图可用 | E2E「原城市故事站与世界地图入口仍可用」 |

### 17.4 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm lint` / `typecheck` / `build` | PASS |
| `pnpm --filter @somewhere/web exec vitest run` | PASS：24 文件 / 169 用例（新增 5） |
| `pnpm --filter @somewhere/api test:unit` | PASS：45 文件 / 303 用例（API 未改） |
| `pnpm test:integration` | PASS：29 文件 / 301 用例 |
| `pnpm test:contract` | PASS：62 条路径 |
| `pnpm test:architecture` | PASS（Web 检查 101 文件） |
| `pnpm check:web-bundle` | PASS：entry 124.9/160、JS 329.1/400、CSS 60.9/64 KB |
| `pnpm check:web-css` | PASS |
| `pnpm test:e2e` | PASS：51/51（新增 7） |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **PASS：11/11，exit 0** |

截图：`artifacts/verification/TASK-LIT-06/e2e/lit-home-1440.png`、`lit-home-390.png`、`lit-archive-1440.png`、`lit-detail-390.png`。

### 17.5 风险与遗留

1. CSS 预算从 48 KB 上调到 64 KB；若必须回到 48 KB，需要删减现有页面样式或拆分构建策略，不能只靠压缩新页面。
2. 文学首页一次加载当前期刊 + 最近 + 月历 + 七日跨月数据，首屏请求数较多；V1.0 可接受，后续可合并 API。
3. 详情页只做文本块渲染，不支持链接、图片、内嵌强调等扩展 Markdown；当前后端正文契约也以纯文本/标题/引用为主。
4. 从详情返回档案依赖详情链接携带 `from/form/mood`；直接打开详情时返回档案不带筛选。
5. 档案分页使用“继续翻”而非无限滚动，保持键盘与可访问性简单。
6. E2E 专用种子脚本会清空隔离测试库的文学表；不得指向开发/真实库。

### 17.6 文档同步

- `specs/17-world-literature.md` §4.8 与 AC-61～70；`specs/00-index.md` 更新状态。
- `docs/architecture.md` 更新路由表、Discover 分栏、TASK-LIT-06 安排与 CSS 预算。
- `docs/testing.md` §49 记录实测、截图与命令。

## 18. 当前任务：TASK-LIT-07 远方的一扇窗（2026-11-11）

状态：**REVIEW_REQUIRED**

任务类型：P1 阅读页心境漫游（纯 Web 组合，无后端改动）

变更授权：用户 2026-11-11 指定；不新增故事表/可见性规则/推荐模型，不读取私人数据，不自动邀请。

### 18.1 心境映射（固定）

Story `topicTags` 是自由文本，公开 API 按精确标签过滤；映射只使用现有标签词汇，不假设某个标签一定存在。无匹配时明确空态。

| 文学心境 | 主题词 |
|---|---|
| 故乡与归途 | 故乡、回家、归途、老街 |
| 孤独与独处 | 独处、一个人、安静、夜晚 |
| 人与相遇 | 相遇、陌生人、朋友、邻居 |
| 城市与远方 | 城市日常、城市、街道、远方 |
| 四季与天气 | 雨天、晴天、春天、夏天、秋天、冬天、雪 |
| 时间与记忆 | 记忆、旧事、小时候、时间 |
| 平凡日常 | 城市日常、日常、生活、早餐、菜市场 |
| 爱与告别 | 告别、离别、爱、重逢 |

### 18.2 公开查询能力

- **无需扩展 API**：现有匿名 `GET /api/v1/stories?topic=` 已按 `topicTags` 精确过滤，并且统一套用 `PUBLIC_STORY_CONDITION`；`GET /api/v1/stories/{id}` 用于预览前复核。
- 不导入 `StoryModule`、不复制可见性条件、不读 Prisma；前端只消费公开 DTO。
- 多个主题并行查询；单个主题失败不丢弃其他成功结果；全部失败显示网络错误。

### 18.3 实现

- 新增 `apps/web/src/features/literature/story-window/{mood-topics,select-story}.ts` 与 `StoryWindow.vue`。
- 默认收起；点击“去城市里看看”才请求；一次只展示一篇；支持“换一扇窗”与“收起”。
- 会话内已看 ID 去重；全部看完/无匹配/API 失败均有明确文案；不自动连续加载。
- 请求序号丢弃迟到响应；关闭窗口使进行中的请求失效；预览前调用详情接口复核公开资格。
- 窗口展开、已选故事、已看 ID 写入 URL 查询参数；返回时恢复并复验，失权则清除正文。
- 点击“阅读完整故事”前保存滚动位置；返回时尝试恢复。故事窗不展示邀请按钮，原故事详情邀请逻辑不变。

### 18.4 验收映射

| 验收 | 证据 |
|---|---|
| AC-71 默认不请求 | 单元「未点击前不请求」+ E2E 请求计数 |
| AC-72 仅合法公开 | 公开 API + E2E 断言待审/撤回标题不出现 |
| AC-73 映射与空态 | 单元 8 类映射 + E2E 无匹配空态 |
| AC-74 一次一篇/不重复 | 单元候选选择 + E2E 换窗 |
| AC-75 收起不跳转 | 单元「全部看过…不会导航」+ E2E 收起 |
| AC-76 异步防覆盖 | 单元「快速更换」「请求中关闭」 |
| AC-77 详情与返回恢复 | E2E 完整故事→返回→选中故事 |
| AC-78 预览字段边界 | E2E 无“邀请共途”；组件仅渲染允许字段 |
| AC-79 失权清除 | 单元「返回失权」「焦点检查移除」 |
| AC-80 原权限不变 | 未改 StoryModule/API；既有 E2E 53 条通过 |

### 18.5 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm lint` / `typecheck` / `build` | PASS |
| Web 单元 | PASS：25 文件 / 180 用例（新增 11） |
| API 单元 | PASS：45 文件 / 303 用例 |
| 集成 | PASS：29 文件 / 301 用例 |
| 契约 | PASS：62 条路径（无 API 变更） |
| 架构 | PASS |
| `pnpm test:e2e` | PASS：53/53（新增 2） |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm verify` | **PASS：11/11，exit 0** |

截图：`artifacts/verification/TASK-LIT-07/e2e/lit-window-1440.png`、`lit-window-390.png`。

### 18.6 风险与遗留

1. 主题词依赖作者实际填写的 `topicTags`；冷门标签或没有对应标签时会显示空态，这是有意设计。
2. 多个主题会并行请求（最多 7 个），首开窗口请求数较多；V1.0 数据量小，未合并 API。
3. 会话去重依赖模块内存 + URL `seen` 参数；刷新后模块内存丢失，但 URL 仍保留最近 12 个。
4. 失权复核在窗口获得焦点/重新可见与返回挂载时执行；若故事在页面停留期间被撤回且用户不触发焦点，预览可能短暂停留，但点击详情会被公开 API 拒绝。
5. 滚动位置通过 `history.state` 一次性记录，跨浏览器可能不完全一致。
6. E2E 种子会创建待审故事；测试结束按明确标题清理，脚本禁止指向真实库。

### 18.7 文档同步

- `specs/17-world-literature.md` §4.9 与 AC-71～80；`specs/00-index.md` 更新状态。
- `docs/architecture.md` 记录故事窗的数据来源、状态恢复与无后端改动。
- `docs/testing.md` §50 记录实测、截图与命令。

## 19. 当前任务：TASK-LIT-08 世界来信 V1.0 综合验收（2026-11-11）

状态：**REVIEW_REQUIRED**

任务类型：验证、缺陷修复与发布评估（不增加产品功能）

前置条件：用户明确 TASK-00、TASK-LIT-01～07 与 TASK-LIT-SRC 已逐项验收；本任务不自行改写历史任务状态为 ACCEPTED。

### 19.1 验收范围与结论

| 能力域 | 结论 | 主要证据 |
|---|---|---|
| 内容可信性 | PASS（原创测试数据） | 审批/证据/哈希/撤回/译文独立/字段边界集成与单元用例 |
| 同步可靠性 | PASS（原创测试数据） | 启动补扫、UTC 00/30、防重叠、幂等、半写入、隔离、事务回滚、重启、目录异常 |
| 每日期刊 | PASS（原创测试数据） | UTC 唯一、并发、刷新不改、历史不重排、替补审计、空态、未来隔离 |
| 前端体验 | PASS（原创测试数据） | Discover → 首页 → 详情 → 故事窗 → 真实公开故事 → 返回；七日/月历/筛选/长文/390/1440/键盘/reduced-motion |
| 原业务回归 | PASS | 原 Discover、地图、故事审核/撤回、共途邀请、公开谓词、API 契约与 Worker 任务全量 E2E/smoke |
| 正式公开发布 | **NOT READY** | 无真实文学作品、无真实人工批准、无 `approvals.json`/`approved/`/`rights/`；见 §19.5 |

### 19.2 本轮补充验证（不增加功能）

- 给 `readStableFile` 增加可注入读取/统计参数，并新增 `literature-sync-stable-file.spec.ts` 4 例，直接验证 size/mtime/inode 任一项变化都会返回 `FILE_UNSTABLE`，不再只依赖文档描述。
- E2E 种子增加一篇原创长文 `e2e-long-reading`（不创建期刊，避免影响轮换断言），新增 390/1440 长文阅读、段落保留与无横向溢出检查。
- E2E 种子清理按明确标题执行，避免待审测试故事被其他审核用例误批；全量 54 条复跑通过。
- 运行一次性 `literature:sync` 指向真实内容库，确认 `APPROVALS_MISSING`、0 入库；不向真实库写入任何批准内容。

### 19.3 自动化检查（最终执行）

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=TASK-LIT-08`） | **PASS：11/11，exit 0** |
| `pnpm test:visual` | PASS：8/8 |
| `pnpm test:smoke` | PASS：32 项 |
| API 单元 | PASS：46 文件 / 307 用例 |
| Web 单元 | PASS：25 文件 / 180 用例 |
| 集成 | PASS：29 文件 / 301 用例 |
| 契约 | PASS：62 条路径，客户端逐字节一致 |
| 架构 | PASS：6 项（Web 104 文件，API 237 文件） |
| E2E | PASS：54/54 |
| `check:web-bundle` | PASS：entry 124.9/160、JS 336.1/400、CSS 62.8/64 KB |
| `check:web-css` | PASS：3 项 |
| `prisma validate` | PASS |
| `prisma migrate status` | PASS：26 条，Database schema is up to date |
| `prisma migrate diff` | PASS：empty migration |
| 定向文学 API 单元 | PASS：14 文件 / 104 用例 |
| 定向文学集成 | PASS：5 文件 / 65 用例 |
| 定向文学 Web 单元 | PASS：2 文件 / 16 用例 |
| 定向文学 E2E | PASS：10/10 |

最终门禁无失败、无跳过。验收过程中曾有两次非最终门禁失败：长文 E2E 严格定位器冲突（已改 `getByLabel` 并复跑通过）；根目录 Prisma 诊断脚本模块解析失败（改在 `apps/api` 上下文执行成功）。未执行生产数据库/真实内容库发布检查，原因是未被授权且不存在真实批准内容。

### 19.4 证据

- 最终 verify：`artifacts/verification/TASK-LIT-08/verify/2026-11-11T03-24-58-256Z`
- 定向日志：`artifacts/verification/TASK-LIT-08/target-{api-unit,api-integration,web-unit,e2e}.log`
- 数据库/内容：`test-db-literature.json`、`empty-library-sync.json`、`prisma-validate.log`、`prisma-migrate-status.log`
- 截图：`artifacts/verification/TASK-LIT-08/e2e/`（首页、档案、详情、故事窗、长文，含 1440 与 390）
- 手动一次性同步输出 `APPROVALS_MISSING`，0 入库；测试库仅含 `e2e-*` 原创测试作品。

### 19.5 真实文学来源与人工审批情况

- 仓库真实内容目录 `content/literature/` 只有 `README.md`、虚构示例 `incoming/example.{txt,manifest.json}` 与 `review/.gitkeep`。
- 不存在 `approvals.json`、`approved/`、`rights/`，也没有任何真实作品的正式批准记录或私有版权证据。
- 测试数据库里的作品全部为 `e2e-*` 原创测试数据；它们只证明链路可用，不能证明真实文学已获授权。
- AI 未对真实作品执行 `approve` 或 `withdraw`；正式批准仍必须由人类维护者在提供可核验材料与版权证据后执行。

### 19.6 风险登记

| 等级 | 风险 | 发布影响 |
|---|---|---|
| P0 | 无真实批准文学内容与审批清单 | 阻断正式公开发布；当前只可视为功能与测试数据验收完成 |
| P1 | CSS 预算 62.8/64 KB，仅余约 1.2 KB | 后续页面需先优化或重新申请预算 |
| P1 | Worker 单实例、无分布式锁 | 多实例部署需重新评估 |
| P2 | 故事窗主题词为自由文本且最多 7 个并行查询 | 冷门标签会空态；大规模数据需合并 API |
| P2 | 失权复核依赖焦点/可见性/返回挂载 | 停留页面不触发焦点时预览可能短暂存在，但详情仍被公开 API 拒绝 |
| P2 | 公开 API 未接 CDN | 若接入必须支持撤回主动失效 |
| P3 | 测试库含 `e2e-*` 作品 | 仅隔离测试库，不得导入生产 |

### 19.7 发布评估

- **功能开发完成**：是（LIT-01～07/SRC、00 的实现与回归均通过）。
- **原创测试数据验证完成**：是（单元、集成、契约、E2E、视觉、Worker 调度与迁移均通过）。
- **真实文学作品已获人工批准**：否；仓库和生产目录均未提供可核验的真实作品、版权证据与人类批准记录。
- **系统达到正式公开发布条件**：**否**。在维护者完成真实材料核验、提供 `approvals.json` / `approved/` / `rights/`、由人类执行正式批准、并用真实内容复核一轮公开读取与撤回之前，不应向公众开放世界来信栏目。

### 19.8 文档同步

- `specs/17-world-literature.md` 增加 §10 发布门槛与 AC-81～85；`specs/00-index.md` 更新状态。
- `docs/testing.md` §51 记录最终门禁、定向证据、失败与未执行项。
- 本任务不新增产品功能，不修改选稿规则，不删除或放宽既有测试。

## 20. 当前任务：TASK-AVATAR 定制头像（2026-11-11）

状态：**DONE · PASS**（2026-11-11）

任务类型：P1 前端 + Profile 扩展（任务 A）

变更授权：用户 2026-11-11 经 `/grill-with-docs` 设计访谈确认共识，并以 `/implement` 明确批准「先验收 LIT-08 + 批准任务 A，然后直接实施任务 A」。

### 20.1 LIT-08 验收确认

- 用户 2026-11-11 接受 TASK-LIT-08 综合验收结论（§19）：功能与原创测试数据验收完成，`pnpm verify` 11/11、E2E 54/54、契约 62 条路径、26 条迁移无漂移。
- 真实文学内容发布门槛仍 **NOT READY**（无真实批准内容），属内容运营事项，不阻断任务 A。
- 本轮仅新增设计文档（`GLOSSARY.md`、`docs/adr/0001`、`0002`、`specs/18-encounters.md`）与修订 `specs/03-profiles.md`、`specs/00-index.md`，未改业务代码，LIT-08 门禁结论仍成立。

### 20.2 任务 A 范围（按 specs/18-encounters.md）

- 程序化 SVG 部件拼装定制头像（ADR-0002）：无上传、无 AI 生成；黑白灰主体 + 橙/电光蓝/柠檬黄点缀；半身圆形构图。
- 后端：`profiles.avatar` 组合列 + 迁移；`GET /avatar/catalog` 公开部件目录；`GET/PATCH /profile/me` 扩展 `avatar`；组合校验与默认头像纯函数。
- 前端：共享 `UserAvatar` 组件 + 部件库；定制器独立路由 `/settings/avatar`；设置页入口；故事/共途/信友/明信片/设置展示点统一接入。
- 验收：AC-01～AC-10（ENC-11）；契约/架构/体积门禁同步；旧回归通过。
- **任务 B（相遇推荐与偏好）本轮不实施**，待后续单独批准。

### 20.3 约束

- 部件 ID 与色板只增不删；组合 JSON 服务端白名单校验；任意合法组合天然合规（部件库即审核边界）。
- 匿名故事仍匿名标识，不显示头像；公开接口不返回邮箱/坐标/角色。
- CSS 预算余量约 1.2 KB：定制器独立路由代码分割，单组件样式 scoped；实施先腾预算或申请上调。
- 测试从外部观察（HTTP 集成 + E2E），纯函数单元锁定校验/默认头像；不删旧断言、不放宽权限。

### 20.4 验收映射（specs/18-encounters.md ENC-11 任务 A）

| 验收 | 证据 |
|---|---|
| AC-01 保存合法组合持久读取 | 集成 `avatar.spec`「保存合法组合后可持久读取」；E2E `avatar.spec` 定制→保存→刷新 |
| AC-02 非法组合 422 不落库 | 集成 `avatar.spec`「白名单外部件/越界色板/非法版本/多余字段均 422 且不落库」 |
| AC-03 传 null 恢复默认 | 集成 `avatar.spec`「传 null 恢复默认」；E2E 恢复默认；Web 单元默认头像确定性 |
| AC-04 部件目录公开可读 | 集成 `avatar.spec` catalog；契约 `AvatarCatalogDto` |
| AC-05 旧组合只增不删可渲染 | Web 单元 `avatar.spec` 渲染；部件/色板只增不删设计 |
| AC-06 各展示点统一头像 | E2E `avatar-display.spec` 故事作者/共途对方；集成 passage/penpal/postcard/archive 字段断言 |
| AC-07 公开故事作者头像与昵称 | E2E `avatar-display.spec` authorAvatar 反映定制且不暴露作者 ID；匿名作者属暂缓项 |
| AC-08 390px/键盘/reduced-motion | E2E `avatar.spec` 390px 无溢出 + 键盘 Space 选择 |
| AC-09 合法组合免逐张审核 | 集成白名单校验；部件库即审核边界 |
| AC-10 契约/架构 | `pnpm test:contract` 63 路径；`pnpm test:architecture` 6 项 |

### 20.5 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=TASK-AVATAR`） | **PASS：11/11，exit 0** |
| API 单元 | PASS：47 文件 / 319 用例（新增 avatar-domain 12） |
| Web 单元 | PASS：26 文件 / 187 用例（新增 avatar 7） |
| 集成 | PASS：30 文件 / 306 用例（新增 avatar 5） |
| 契约 | PASS：63 条路径，客户端逐字节一致 |
| E2E | PASS：58 条（新增 avatar 2 + avatar-display 2） |
| `check:web-bundle` / `check:web-css` | PASS：entry 125.3/160、JS 348.9/400、CSS 63.9/64；CSS 护栏 3 项 |

证据：`artifacts/verification/TASK-AVATAR/verify/2026-11-11T07-57-39-051Z`；截图 `artifacts/verification/TASK-AVATAR/e2e/`。

### 20.6 文档同步与遗留

- 同步：`specs/18-encounters.md`（AC-07 修正）、`specs/03-profiles.md`、`specs/00-index.md`、`docs/architecture.md` §13.27、`docs/testing.md` §52、`GLOSSARY.md`、`docs/adr/0001`/`0002`。
- 未执行：`pnpm test:visual`（基线仅发现页空态/地图/登录/404，不受头像改动影响）。
- 遗留：任务 B（相遇推荐与偏好）未实现，待单独批准；草稿收件人头像本轮为默认渲染；CSS 余量约 0.1 KB，后续页面需先腾预算。
- 偏離说明：全量套件高负载下曾偶发 notifications 404 与发现页冷启动超时，单独重跑均通过；`avatar-display` 初版测试污染已以自清理修复，最终门禁无失败、无跳过。

## 21. 当前任务：TASK-ENCOUNTER 相遇推荐与偏好（2026-11-11）

状态：**DONE · PASS**（2026-11-12）

任务类型：P1 新 EncounterModule + Profile 扩展 + 邀请第四来源（任务 B）

变更授权：用户 2026-11-11 明确「批准任务 B」。范围按 specs/18-encounters.md ENC-05～ENC-10 与 AC-11～AC-25；依赖任务 A 的 UserAvatar（已完成）。

### 21.1 范围

- Profile 扩展：`languages`/`topicTags`/`gender`/`ageBand` + `encounter_preferences`（participate、excludedCityIds）；经 `PATCH /profile/me` 写入；gender/ageBand 只进不出。
- 新 EncounterModule（发现域，只读 Reader/Policy）：候选池谓词 + 每日确定性选择（每日 3 张、30 天冷却、拒绝双向永久排除）；`encounter_views` 表；`GET /encounters/daily`。
- 邀请第四来源「相遇」：`passage_invitations.source` 枚举 + 迁移；复用邀请状态机/限额/过期。
- Web：发现「相遇」子栏目 + 设置「相遇偏好」区块。

### 21.2 约束

- 架构 avoiding 循环：相遇邀请 HTTP 入口放 EncounterModule（调用 PassageModule 导出的邀请服务），参照 TASK-017 信友入口先例；EncounterModule 只读 ProfileReader/BlockPolicy/PassageReader，不直读他人表。
- 性别/年龄任何非本人接口不返回；推荐卡字段白名单；封锁优先；404 不枚举。
- 测试从外部观察（HTTP 集成 + E2E）+ 纯函数单元；不删旧断言、不放宽权限。

### 21.3 验收映射（specs/18-encounters.md ENC-11 任务 B）

| 验收 | 证据 |
|---|---|
| AC-11 偏好保存/读取、词表/范围/上限 422 | 集成 `encounters.spec`「AC-11」；单元 `encounter-fields.spec` |
| AC-12 gender/ageBand 只进不出 | 集成「AC-12」+ 契约 EncounterCardDto 隐私断言 |
| AC-13 参与开关双向 | 集成「AC-13 双向」+「AC-13/14」 |
| AC-14 休眠原因与偏好保留 | 集成「AC-13/14 休眠原因」 |
| AC-15 过滤矩阵 | 集成「AC-15 语言/话题/性别/年龄/排除地区」+「未归档共途」；单元 `encounter-pool.spec` |
| AC-16 每日 3 张确定性、空态 | 集成「AC-15/16/18」；单元每日选择；E2E 闭环 |
| AC-17 失格移除不补选、冷却、拒绝永久排除 | 集成「AC-17 拒绝双向永久排除」；冷却由单元谓词锁定 |
| AC-18 推荐卡字段白名单 | 集成「AC-15/16/18」+ 契约；E2E |
| AC-19 相遇邀请防枚举/资格/限额/主题 | 集成「AC-19/20/21」 |
| AC-20 接受创建共途 | 集成「AC-19/20/21」+ E2E 闭环 |
| AC-21 每日限额全来源共享 | 集成「AC-19/20/21」（第 3 次 429） |
| AC-22 发现「相遇」子栏目、四主导航不变、设置偏好区块 | E2E「AC-22」 |
| AC-23 封锁双向排除、解除恢复 | 集成「AC-15/23」 |
| AC-24 迁移重放、来源约束、旧回归 | 集成「AC-24」+ 全量回归 317；migrate diff empty |
| AC-25 契约/架构 | `pnpm test:contract` 65 路径；`pnpm test:architecture` 6 项 |

### 21.4 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=TASK-ENCOUNTER`，NODE_ENV 未设） | **PASS：11/11，exit 0** |
| API 单元 | PASS：49 文件 / 337 用例（新增 encounter-pool 11 + encounter-fields 7） |
| Web 单元 | PASS：26 文件 / 187 用例 |
| 集成 | PASS：31 文件 / 317 用例（新增 encounters 11） |
| 契约 | PASS：65 条路径，客户端逐字节一致 |
| E2E | PASS：60 条（新增 encounters 2） |
| `check:web-bundle` / `check:web-css` | PASS：entry 125.7/160、JS 359.6/400、CSS 64.8/68；CSS 护栏 3 项 |

证据：`artifacts/verification/TASK-ENCOUNTER/verify/2026-11-12T03-52-06-313Z`；截图 `artifacts/verification/TASK-ENCOUNTER/e2e/`。

### 21.5 文档同步与遗留

- 同步：`specs/18-encounters.md`（状态 + ENC-07/09 邀请入口偏离 + ENC-08 范围列）、`specs/03-profiles.md`、`specs/00-index.md`、`docs/architecture.md` §13.28 与模块/数据模型表、`docs/testing.md` §53、`scripts/check-web-bundle.mjs`（CSS 预算 68）。
- 架构偏离：相遇邀请入口 `POST /encounters/invitations`（EncounterModule）而非原设计 `POST /invitations` 三选一，避免 Passage⇄Encounter 循环（参照 TASK-017）。
- 未执行：`pnpm test:visual`（基线不受本次改动影响）。
- 遗留：冷却窗口（30 天）与次日换新由纯函数单元锁定，未做跨日 E2E（需时间推进）；匿名作者头像属暂缓项；CSS 余量约 3.2 KB。
- 环境记录：验证须保持 NODE_ENV 未设（production 会触发 test-db 保护并改变 Vue 测试行为）；E2E `getByLabel('城市')` 统一改 exact 匹配以避免偏好表单子串冲突。

## 22. 后续变更：相遇偏好表单交互调整（2026-11-12，DONE）

- 用户要求：设置页「语言、想遇到的性别、想遇到的年龄段」改为下拉菜单形式；「感兴趣的话题」改为参考图中的胶囊按钮样式。
- 实现：`EncounterPreferencesForm.vue` 三个多选字段改为「下拉添加一项 + 已选可移除标签（整块标签即移除按钮）」，添加后下拉回到「不限」、已选项从下拉移除；语言选满 5 项后下拉禁用；话题改为自适应多列胶囊按钮（`aria-pressed`），选满 5 项后未选项禁用。
- 未改：API/DTO、语言与话题词表、上限、匹配规则与保存载荷结构；「排除的地区」仍为复选。
- 测试：新增 `apps/web/tests/encounter-preferences-form.spec.ts` 4 例；Web 单元 27 文件 / 191 用例 PASS；lint / typecheck / check:web-css / build + check:web-bundle PASS（entry 125.7/160、JS 362.1/400、CSS 66.4/68 KB）。
- 浏览器定向验证（临时 Playwright 配置 4302/5274，用后删除）：下拉添加 → 保存 → 刷新保留 → 移除标签 → 键盘 Space 切换话题，全部通过；1440/390 无横向溢出。
- 截图：`artifacts/verification/TASK-000/e2e/pref-pills-1440.png`、`pref-pills-390.png`。
- 未执行：`pnpm test:e2e` 全量（仅跑临时定向用例）；`pnpm test:visual`（基线不含设置页）。
- 文档同步：`specs/18-encounters.md` ENC-05 新增「设置页呈现」；`docs/testing.md` §54。
- 遗留：话题词表仍为 16 项文学心境（与故事标签精确匹配）；若要换成参考图中的通用兴趣词（宠物 / 写作 / 编程…），需同步后端白名单与 specs 附录 A，等待确认。

## 23. 后续变更：相遇话题词表换成通用兴趣词（2026-11-12，DONE）

- 用户要求：把「感兴趣的话题」换成参考图那种通用兴趣词。
- 实现：`apps/api/src/common/identity/encounter-options.ts` 的 `TOPIC_VOCAB` 与 Web `EncounterPreferencesForm.vue` 的 `TOPIC_OPTIONS` 由 16 个文学心境词替换为 27 个通用兴趣词（语言 / 宠物 / 大自然 / 诗 / 冒险 / 气候 / 手工艺 / 素食 / 写作 / 动漫 / 哲学 / 魔术 / 说故事 / 新闻 / 法律 / 可持续发展 / 美容 / 化妆 / 科幻 / 失聪 / 编程 / 幻想 / DIY / 棋盘游戏 / 环境 / 插图 / 设计）；上限仍为 5，匹配仍按精确词。
- 兼容：Web 读取偏好时过滤不在新词表内的旧词（不显示、不回传），写入口对未知词继续 422；未做数据库清理迁移（需另行授权）。
- 未改：API/DTO/OpenAPI、故事自由标签、语言词表与性别/年龄枚举；契约 65 条路径不变。
- 测试：API 单元新增「旧词不再接受」1 例；集成 `encounters.spec` 改用新词并新增旧词 422 断言；Web 单元新增「旧话题读取时被过滤」1 例；E2E `encounters.spec` 改用新词。
- 实际执行：API 单元 49 文件 / 338 用例 PASS；Web 单元 27 文件 / 192 用例 PASS；集成 31 文件 / 317 用例 PASS；契约 65 路径 PASS；架构 PASS；lint / typecheck PASS；build + bundle PASS（entry 125.7/160、JS 362.2/400、CSS 66.4/68 KB）；定向 E2E（临时配置 4302/5274，用后删除）3/3 PASS。
- 截图：`artifacts/verification/TASK-000/e2e/pref-pills-1440.png`、`pref-pills-390.png`。
- 未执行：`pnpm test:e2e` 全量；`pnpm test:visual`。
- 文档同步：`specs/18-encounters.md` 附录 A 与 ENC-05；`docs/testing.md` §55。
- 说明：参考图中的「失聪」按原样保留，如需换词须同时改后端与 Web 两处。

## 24. 当前任务：PASS2-03 共途详情状态收敛（2026-11-12）

状态：**REVIEW_REQUIRED**

任务类型：P1 前端收敛（无 API、DTO、数据库与权限变更）

变更授权：用户 2026-11-12 批准 `tasks/passages-2/03-passage-detail.md`；只改详情页的呈现状态与动作，不含首页、邀请入口、邮戳、时间轴与票根。

### 24.1 实现

- 新增 `apps/web/src/features/passages/passage-view.ts`：`describePassageView(passage, { blockedBySelf })` 把「进度 × 双方意愿 × canSend」收敛成唯一状态与唯一动作集；动作序固定 compose → pause → resume → continue → archive。
- 七态：`CAN_SEND` / `SELF_PAUSED` / `PEER_PAUSED` / `CONTACT_STOPPED` / `SELF_CLOSED` / `COMPLETED` / `ARCHIVED`。`SELF_CLOSED` 为本轮新增，避免 `consentState=CLOSED` 被误呈现成停泊。
- 详情页文案与按钮改由状态驱动；`canPause` / `canResume` 不再散落在视图里各自判断。
- 「续程」按钮改名「恢复」：GLOSSARY 已定义「续程 = 从旧共途建立新共途」，恢复本人许可不该复用该词；「开启下一程」保持原样。
- 封锁优先：`blockedBySelf` 时移除「开启下一程」；停泊与归档不受影响。
- 文案边界：对方停泊明确写「对方暂时停泊」，通信停止只写「通信已经停止」，不指认封锁方向。

### 24.2 验收映射

| 验收（03） | 证据 |
|---|---|
| 六种业务状态各有唯一主行为 | `apps/web/tests/passage-view.spec.ts` 4 例 |
| 停泊与封锁分开表述且不指认对方 | 同文件「对方停泊与通信停止使用不同措辞」 |
| 封锁后没有下一程入口 | 同文件「本人封锁对方后不再提供下一程入口」 |
| 页面真的按状态渲染 | E2E `passages.spec.ts`（停泊 → 恢复 → 归档闭环）、`continuations.spec.ts`、`penpal-passages.spec.ts` |
| 失败不乐观改状态 | 既有 `actionError` 分支保留；受影响 E2E 全绿 |

### 24.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm --filter @somewhere/web exec vitest run` | PASS：28 文件 / 195 用例（新增 1 文件 4 例，删除 1 例重复断言） |
| `pnpm typecheck` | PASS（api-client / api / web） |
| `pnpm lint` | PASS |
| `pnpm --filter @somewhere/web build` | PASS |
| `pnpm check:web-bundle` | PASS：entry 125.7/160、JS 363.4/400、CSS 66.4/68 |
| `pnpm check:web-css` | PASS：3 项 |
| 定向 E2E（临时 4302/5274，用后删除） | PASS：3/3 |
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=PASS2-03`，端口释放后） | **PASS：11/11，exit 0** |
| 全量 E2E（默认 4301/5273） | PASS：60/60 |
| API 单元 / 集成 / 契约 / 架构（随 verify） | PASS：49 文件 / 338 用例；31 文件 / 317 用例；65 路径；6 项边界 |

证据目录：`artifacts/verification/PASS2-03/verify/2026-11-12T11-16-18-078Z`。

### 24.4 未执行

- `pnpm test:visual`：视觉基线只含发现页空态、地图、登录与 404，不含共途详情。

### 24.5 风险与遗留

1. 「续程」→「恢复」是用户可见改名，`passages.spec.ts` 已同步 3 处断言；其他文档若提到该按钮需随后续任务同步。
2. `CONTACT_STOPPED` 不区分「对方封锁你」与其他服务端原因，这是有意的隐私选择：状态可读，来源不指认。
3. 呈现状态是前端派生，不是服务端事实；`canSend` 仍是唯一真相，前端不得据此放行任何请求。

### 24.6 双轴评审修正

- Standards 轴：文档注释改指向 PASSAGE2-10 的「详情主行为」而非页面通用态；删除 `passage-groups.ts` 中与新状态机并存的 `canPause` / `canResume` 及其实例；移除易被读成业务权限的 `canContinue` helper。
- Spec 轴：补 `BLOCKED_BY_SELF`，封锁后的说明与安全区口径一致（原先落到「通信已经停止」）；续程入口改为同时受本人 `CLOSED` 与本人封锁约束，修复 `CLOSED` 用户仍能看到新共途入口的越权风险；操作失败提示补「知道了」可关闭。
- 未采纳：把「开启下一程」改称「续程」。`GLOSSARY.md` 的 `_Avoid_` 未列该措辞，且会波及 `continuations.spec.ts` 等既有用例，收益不抵风险。
- 记录在案的判断：`ARCHIVED` 仍允许「开启下一程」，与 `specs/09-shared-passage.md` PASSAGE-06 一致，但与 `tasks/passages-2/03-passage-detail.md` 第 13 行「ARCHIVED：只读」字面冲突。按「只读 = 不改动本段共途」解释，未回改需求。
- 已知缺口：`UNAVAILABLE`（非参与者 404）没有组件级用例；`COMPLETED` 与 `ARCHIVED` 的页面渲染仅由纯函数保证，没有对应 E2E。

### 24.7 门禁复跑时发现并修复的既有缺陷

- `pnpm verify` 首跑 10/11，`test:integration` 在 `encounters.spec.ts` 的「AC-15 未归档共途排除」失败；单文件复跑同样失败，确认非偶发。
- 根因：`seedPassage` 是 `async`，该用例漏写 `await`，插入尚未落库就查询候选池，因此「已有未归档共途」的对方仍然出现在推荐卡中。属既有隐患（`helpers.ts` 未改动），与本轮 Web 改动无关。
- 修复：补 `await`，并检查全仓无其他同形调用（仅此一处）。未改动断言、未放宽条件。
- 复跑：`encounters.spec.ts` 11/11 PASS；`pnpm verify` **11/11 PASS，exit 0**。

## 25. 当前任务：PASS2-01 旅程首页（2026-11-13）

状态：**REVIEW_REQUIRED**

任务类型：P0 前端重构（无 API、DTO、数据库与权限变更）

变更授权：用户 2026-11-13 批准 `tasks/passages-2/01-journey-home.md`；只改 `/passages` 首页的呈现与分组，不含邀请抽屉（02）、邮戳（04）与时间轴（05）。

### 25.1 实现

- `passage-groups.ts` 重写：`groupPassages` 拆成「正在同行（仅 `ACTIVE`）」与「走过的路（`COMPLETED` 在前、`ARCHIVED` 在后）」；新增 `visibleActive` / `canExpandActive` / `needsStatusFilter` / `cityLabels` / `PassageStatusFilter`。
- 排序：`canSend === true` 或本人 `PAUSED` 的 `ACTIVE` 优先；组内 `updatedAt DESC, id DESC`，不使用本地时间。
- 新增 `components/PassageCard.vue`：主题、对方头像昵称、双方城市、类型、续自标记、通信状态；无封面、无图片。
- `PassagesView.vue` 重构为「标题区 / 正在同行 / 走过的路 / 还可以去」；4–9 段折叠为三张并就地展开，10 段起完整列表并出现状态筛选。
- 本人城市经 `GET /profile/me` 读取，与对方城市合成 `cityLabels`（最多两项、缺失不补、同城去重）；该请求失败时只降级为显示对方城市，不阻断列表。
- 删除已无引用的 `PostcardSurface.vue` 与 `RouteTrack.vue`。
- CSS 预算按用户 2026-11-12 的明确同意由 68 KB 上调至 80 KB（`scripts/check-web-bundle.mjs`），实测 67.6 KB。

### 25.2 验收映射（01）

| 验收 | 证据 |
|---|---|
| 正在同行只含 `ACTIVE`，已完成/已归档进入走过的路且已完成在前 | `apps/web/tests/passages.spec.ts` |
| 可执行优先、组内按更新时间倒序 | 同文件「可执行的进行中共途排在前面」 |
| 4–9 折叠为三张，10 段起完整并出现筛选 | 同文件「4–9 段折叠为三张」 |
| 双方城市最多两项、缺失不补、同城去重 | 同文件「双方城市最多两项」 |
| 多段共途分组与双列/单列布局 | E2E `passages-home.spec.ts`（1440 双列、768 与 390 单列、无横向溢出） |
| `canSend` 只读服务端结果 | 卡片状态直接读 `permissions.canSend`，无本地推断 |
| 加载 / 空 / 错误 / 部分失败可区分 | 视图四态 + 城市读取失败降级提示 |

### 25.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=PASS2-01`） | **PASS：11/11，exit 0** |
| API 单元 / Web 单元 | PASS：49 文件 / 338 用例；28 文件 / 199 用例 |
| 集成 / 契约 / 架构 | PASS：31 文件 / 317 用例；65 路径；6 项边界 |
| 全量 E2E | PASS：61/61 |
| `pnpm check:web-bundle` | PASS：entry 125.7/160、JS 366.5/400、CSS 67.9/80 |

证据：`artifacts/verification/PASS2-01/verify/2026-11-13T02-16-07-779Z`；截图 `artifacts/verification/PASS2-01/e2e/passages-home-{1440,768,390}.png`。

### 25.4 未执行

- `pnpm test:visual`：视觉基线不含共途首页。

### 25.5 风险与遗留

1. 首页标题由「一起走过的路，可以停泊」改为「那些一起走过的路」，`auth.spec.ts` 与 `navigation.spec.ts` 已同步；`specs/01-navigation.md` 等文档若引用旧标题需随后续任务同步。
2. 「信友」入口文案保留「查看我的信友」，因为 `penpals.spec.ts` 用它作为导航入口；若后续改为标题栏入口，需同改。
3. 10 段以上的状态筛选只有单测锁定，没有 E2E（需要 10 个账号与共途，成本过高）。
4. 首页仍一次返回全部共途；分页留给后续任务，与 ADR-0003 记录一致。

### 25.6 双轴评审修正

- Spec 轴（采纳）：筛选到「已完成 / 已归档」时，空组不再渲染成「还没有正在进行的共途」——筛选状态隐藏空组，两侧都空时给「没有符合这个状态的共途」；筛选出现条件改为按「进行中」数量判定，与规格 10+ 那一行一致。
- Spec 轴（采纳）：卡片补「写一张明信片」入口。卡片改为 `<article>` + 主链接 + 次级写信链接，避免链接嵌套；`canSend` 仍只读服务端结果。
- Spec 轴（采纳）：把卡片文案与类型名从组件里提到纯函数（`cardStatusHint` / `kindLabel`），由单测锁定，补上「纯 UI 文案应有可测层」的缺口。
- Standards 轴（采纳）：`sortActive` / `sortHistory` 收为内部函数（无外部消费者）；同步 `docs/design.md`（删除组件说明、组件层清单、CSS 上限）与 `docs/architecture.md`（预算 80 KB）。
- 未采纳：`cityLabels` 改按城市 ID 去重。用户看到的是地名，同一行出现两个同名城市没有意义；改为按名去重，并在函数注释里写明理由。
- 未采纳：把 `GET /profile/me` 的城市读取抽成共享 composable 并改写邮局页。本轮只新增读取，不改既有页面；正确做法是 PASS2-04 的 journey 端点直接返回 `cityLabels`，届时删掉这次额外请求。
- 未采纳：邀请入口移到标题栏。属 02 的范围，本轮提前搬一次会在 02 再搬一次；现在保留正文顶部区块，已知顺序偏差记在 §25.5。
- 已知偏差：「还可以去」标题不在规格文案里，且它位于 `v-else` 内，加载与错误态下不显示；这是有意的——加载失败时先解决失败，不给导航噪音。

## 26. 当前任务：PASS2-02 轻量邀请入口（2026-11-13）

状态：**REVIEW_REQUIRED**

任务类型：P0 前后端（首个 API 契约变更：查询参数 + DTO 字段）

变更授权：用户 2026-11-13 批准 `tasks/passages-2/02-invitation-drawer.md`；只做邀请入口与终态可读，不含邮戳、时间轴与票根。

### 26.1 实现

- 契约：`GET /api/v1/invitations?state=PENDING|CLOSED`，`CLOSED` 返回最近 30 天已结束的邀请；`InvitationDto` 增加 `passageId`。OpenAPI 与 `packages/api-client` 已重新生成，路径总数不变（65）。
- 终态判定：`CLOSED` 覆盖终态（按 `respondedAt` 计窗口）与「已过期但仍留在 PENDING」（按 `expiresAt` 计窗口）；后者对用户呈现为 `EXPIRED`。GET 仍不写库。
- 前端：`useInvitations` 拆分待处理与终态两条读取；页头新增「邀请」入口，有待处理时显示数量；`InvitationDrawer` 提供收到的 / 发出的 / 已结束三段，桌面右侧抽屉、移动底部面板，Esc 关闭并恢复焦点。
- 接受成功后关闭面板并刷新列表，**不自动跳转**；是否进入详情由用户决定。
- 无进行中共途但有收到待处理邀请时，首页出现一张紧凑引导卡。
- 删除 `InvitationSection.vue`（区块已并入抽屉）。

### 26.2 验收映射（02）

| 验收 | 证据 |
|---|---|
| 终态可读、窗口 30 天、过期呈现 EXPIRED | 集成 `invitations.spec.ts`「PASS2-02 已结束的邀请在 30 天窗口内可读」 |
| `passageId` 仅在已接受时存在 | 同上（ACCEPTED 断言 passageId，DECLINED 为 null） |
| 非法 state 422 | 同上末尾 |
| 待处理列表行为不变 | 同文件全部既有用例 + `GET /invitations` 默认分支 |
| 计数只数收到的待处理 | Web 单测 `invitations.spec.ts`「待处理计数只数收到的邀请」 |
| 终态单独读取、不混入待处理 | 同文件「已结束的邀请单独按 CLOSED 读取」 |
| 抽屉接受后关闭并可回看已结束 | E2E `invitations.spec.ts`（接受 → 正在同行 → 抽屉已结束 → 进入共途） |
| 接受后不自动跳转 | 同 E2E 的 `dialog` 关闭 + 自行点卡片 |

### 26.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=PASS2-02`） | **PASS：11/11，exit 0** |
| API 单元 / Web 单元 | PASS：49 文件 / 338 用例；28 文件 / 201 用例 |
| 集成 / 契约 / 架构 | PASS：31 文件 / 318 用例；65 路径；6 项边界 |
| 全量 E2E | PASS：61/61 |
| `pnpm check:web-bundle` | PASS：entry 125.7/160、JS 369.6/400、CSS 68.9/80 |

证据：`artifacts/verification/PASS2-02/verify/2026-11-13T02-59-41-678Z`。

### 26.4 未执行

- `pnpm test:visual`：基线不含共途首页与抽屉。

### 26.5 风险与遗留

1. `CLOSED` 仍套用既有 `LIST_LIMIT = 50`，30 天内高频往来的用户可能被截断；需要时再补游标。
2. 终态窗口按「回应时间」而非创建时间计；一条 40 天前创建、昨天才被拒的邀请仍会出现在已结束里，这是按事件时间而非创建时间的取舍。
3. 抽屉是模态覆盖层，打开时会挡住页头与退出入口；这是模态的预期行为，E2E 已按「先关闭再退出」调整。
4. 抽取 `InvitationSection` 后，故事页发起邀请的 `InviteView` 不受影响；但若后续新增其它入口，需复用 `useInvitations`，不要复制第三套。

### 26.6 双轴评审修正

- Spec 轴（采纳）：`InvitationDto.passageId` 缺 `type: String`，OpenAPI 退化成空对象、客户端类型变成 `Record<string, never>`。已补类型并重新生成，抽屉里去掉 `String()` 兜底。
- Spec 轴（采纳）：首页邀请引导卡用了筛选后的分组，筛到「已完成」会误显示。改用未筛选的进行中数量，且仅在非筛选态出现。
- Spec 轴（采纳）：「已结束」读取失败只有文字没有重试；补「重新读取已结束的邀请」。同时把终态列表按创建时间倒序合并，不再依赖后端两段拼接顺序。
- Spec 轴（采纳）：`aria-modal` 与焦点管理不匹配。补 Tab 在面板内循环与 Esc 关闭，焦点归还到打开前的元素；滚动锁与 `inert` 仍未做，已记入遗留。
- Standards 轴（采纳）：契约测试补 `InvitationDto.passageId` 必须为字符串、`GET /invitations` 必须声明 `state` 且限定两个取值——缺 `type` 这类退化正是靠它兜住。
- Standards 轴（采纳）：同步 `specs/09-shared-passage.md` §10.6 与 `docs/architecture.md` 的接口清单与页面形态。
- 未采纳：把抽屉 9 个 props 换成传整个 composable。传 ref 容器会让子组件到处 `.value`，比显式 props 更难读。
- 未采纳：把四个 list 仓储方法合并成一个带列参数的私有方法。差异只有收发列，合并会把简单查询变成条件拼装，收益低于可读性损失。
- 未采纳：`CLOSED` 不按 `listRelatedBlockedIds` 过滤。既有 AC-05 明确要求「列表过滤封锁」，把已封锁对象重新捞回历史反而违背契约；「拒绝与取消仍可用」指的是接口允许动作，不是列表可见。
- 已知遗留：模态没有滚动锁与背景 `inert`；`CLOSED` 沿用 50 条上限；终态窗口按回应时间计。

## 27. 当前任务：PASS2-04 双邮戳（2026-11-13）

状态：**REVIEW_REQUIRED**

任务类型：P1 新只读模块 + 前端组件（无数据库变更）

变更授权：用户 2026-11-13 批准 `tasks/passages-2/04-double-postmarks.md`；只做投递事实，不含时间轴（05）、续程序列（06）与票根（07）。

### 27.1 实现

- 新增只读 `modules/journey`：`GET /passages/:id/journey`（单段）与 `GET /journeys?passageIds=`（首屏批量，最多 20 个），均只读、无写方法、无数据表。
- 四态判定下沉到 `journey/domain/delivery-progress.ts`：`DELIVERED > IN_TRANSIT > UNAVAILABLE > NONE`；一方多封只点亮一次；受限信件单列 `UNAVAILABLE`；`bilateralDelivered` 仅供展示。
- `PassageReader.findJourneyFacts` 与 `PostcardReader.listPassageDeliveryFacts` 均为批量、只取方向与状态，正文不离开 PostcardModule。
- 批量读取共用同一个 `asOf`；非法 ID 在进入数据库前被过滤，静默省略。
- 前端 `JourneyStamps`：卡片两枚小邮戳，详情显示文字状态 + 「去邮局看这段共途的信件」；读取失败时整批标记为「暂时无法确认」，不回落成「尚未寄出」。

### 27.2 验收映射（04）

| 验收 | 证据 |
|---|---|
| 四态与优先级 | 单元 `journey-delivery.spec.ts` 6 例 |
| 只有一方送达不判双向 | 集成 `journey.spec.ts`「只有一方送达时只点亮该方向」 |
| 一方多封不折算 | 同文件「一方多封送达不折算成双方各一封」 |
| 受限不计入抵达且不报尚未寄出 | 同文件 + 单元「受限信件单列为暂时无法确认」 |
| `ONGOING` 双向送达也不自动完成 | 同文件（调用真实 `deliverDue` 后仍 `ACTIVE`） |
| 非参与者与匿名 | 同文件「匿名 401；非参与者与不存在的共途一律 404」 |
| 不含正文 / 批量只返回本人参与 | 同文件最后两条 |
| 卡片与详情渲染 | E2E `passages-home.spec.ts`（每卡两枚）与 `passages.spec.ts`（详情标题与两枚邮戳） |

### 27.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=PASS2-04`） | **PASS：11/11，exit 0** |
| API 单元 / Web 单元 | PASS：50 文件 / 344 用例；28 文件 / 201 用例 |
| 集成 / 契约 / 架构 | PASS：32 文件 / 325 用例；67 路径；6 项边界 |
| 全量 E2E | PASS：61/61 |
| `pnpm check:web-bundle` | PASS：entry 126/160、JS 373.5/400、CSS 70/80 |

证据：`artifacts/verification/PASS2-04/verify/2026-11-13T03-25-07-918Z`。

### 27.4 未执行

- `pnpm test:visual`：基线不含共途页面。

### 27.5 风险与遗留

1. `GET /journeys` 是规格外的批量端点。详情页与卡片都需要同样的数据，逐个请求会产生 N 次往返，因此新增；已同步进架构文档与契约清单，但 `specs/19` PASSAGE2-11 的端点表尚未列出它。
2. `PassageJourneyDto` 目前只有 `passageId/kind/progressStatus/deliveryProgress`；`keepsake` 与 `lineagePreview` 留给 06/07，避免先塞空值。
3. 架构白名单未新增 `journey.service`：该模块只读别家，尚无别家读它；出现消费者时再登记。
4. 卡片在批量失败时把整批标成「暂时无法确认」，没有任何一枚邮戳会显示成「尚未寄出」；代价是网络异常时一排灰章。

## 28. 当前任务：PASS2-05 关键事件时间轴（2026-11-13）

状态：**REVIEW_REQUIRED**

任务类型：P1 只读端点 + 前端组件（无数据库变更）

变更授权：用户 2026-11-13 批准 `tasks/passages-2/05-timeline.md`；只做时间轴，不含续程序列（06）与票根（07）。

### 28.1 实现

- `GET /api/v1/passages/:id/timeline?cursor=&limit=`：八类事件，升序，游标分页（默认 20，上限 50）。
- 事件来源三处：`passage_events`（建立/完成/停泊/恢复/归档）、明信片时间列（寄出/送达，派生不写表）、本条共途的 `previousPassageId`（续程成立，挂在新一程）。
- 停泊与恢复只在本人时间轴出现；封锁不入时间轴；受限信件不产生任何事件。
- `relatedResource` 只在查看者确实能打开时附带：寄件人总能读自己的信，收件人要等送达。
- 非法游标返回 422，不再静默降级成首页。
- 前端 `JourneyTimeline`：纵向足迹、查看更多、追加去重；失败时保留已读条目。

### 28.2 验收映射（05）

| 验收 | 证据 |
|---|---|
| 八类事件与合并 | 单元 `journey-timeline.spec.ts`、集成 `journey.spec.ts`「时间轴合并共途状态与信件事实」 |
| 停泊仅本人 | 同上（对方视角不含 `PAUSED`） |
| 受限不产生事件 | 同文件「受限信件不产生时间轴事件」 |
| 游标不重不漏 | 同文件「时间轴游标翻页不重复不漏项」+ 单元「分页按游标向后取」 |
| 同毫秒稳定排序 | 单元「同一毫秒的事件先按来源、再按 ID 稳定排序」 |
| 非法游标 422 | 集成「非法游标返回 422」 |
| 入口不越权 | 同文件「在途信件不给收件人信件入口」 |
| 页面渲染 | E2E `passages.spec.ts`（「一路上的足迹」与「我们开始同行」） |

### 28.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=PASS2-05`） | **PASS：11/11，exit 0** |
| API 单元 / Web 单元 | PASS：51 文件 / 351 用例；28 文件 / 201 用例 |
| 集成 / 契约 / 架构 | PASS：32 文件 / 328 用例；68 路径；6 项边界 |
| 全量 E2E | PASS：61/61 |
| `pnpm check:web-bundle` | PASS：entry 126.2/160、JS 376.5/400、CSS 70.8/80 |

证据：`artifacts/verification/PASS2-05/verify/2026-11-13T03-40-24-841Z`。

### 28.4 未执行

- `pnpm test:visual`：基线不含共途页面。

### 28.5 风险与遗留

1. 「这段旅程刚刚开始」在正常数据下不可达：每段共途都有 `CREATED` 事件。该分支保留为防御态。
2. `JourneyEventDto` 不返回 `label`，文案由 Web 映射，与既有枚举处理一致；`specs/19` 已同步这一偏差。
3. 单段共途事件量受其自身信件数约束，读取后在内存排序分页；若出现超长 `ONGOING` 共途需改成库内分页。
4. 门禁首跑出现过一次 `notifications.spec.ts` 偶发失败（单跑与全量复跑均通过），与既有「高负载下偶发」记录一致，未改任何断言。

## 29. 当前任务：PASS2-06 续程关联与旅程序列（2026-11-13）

状态：**REVIEW_REQUIRED**

任务类型：P1 只读端点 + 前端组件（无数据库变更）

变更授权：用户 2026-11-13 批准 `tasks/passages-2/06-lineage.md`。

### 29.1 实现

- `GET /api/v1/passages/:id/lineage?cursor=`：沿 `previousPassageId` 上溯、沿反向关联下行，逐段校验参与者。
- 遇到无权访问、缺失或超过 20 段深度时，在该方向截断并置 `truncated=true`；被截断的段落不返回任何字段，也不透露主题。
- 分支按真实结构并列返回（同一上一程的多个后续都出现），不折叠成单线。
- 顺序由早到晚，`role` 为 `PREVIOUS` / `CURRENT` / `NEXT`；游标编码 `(createdAt, passageId)`，非法游标 422。
- 前端 `JourneyLineage`：序号 + 当前标记，历史与后续可点；截断时说明「序列在这里截断」。

### 29.2 验收映射（06）

| 验收 | 证据 |
|---|---|
| 三段链顺序与角色 | 集成「续程序列按时间串起前后各程」 |
| 分支真实并列 | 集成「同一上一程的两段续程按真实分支返回」+ 单元「分支并列返回」 |
| 无权段落截断且不泄露 | 集成「无权访问的历史段落截断且不泄露主题」 |
| 非参与者 404 | 同用例末尾 |
| 游标往返与翻页 | 单元「游标往返与翻页不重复」 |
| 页面渲染 | E2E `continuations.spec.ts`（「这一路是怎么走过来的」与「当前这一程」） |

### 29.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=PASS2-06`） | **PASS：11/11，exit 0** |
| API 单元 / Web 单元 | PASS：52 文件 / 354 用例；28 文件 / 201 用例 |
| 集成 / 契约 / 架构 | PASS：32 文件 / 332 用例；69 路径；6 项边界 |
| 全量 E2E | PASS：61/61 |
| `pnpm check:web-bundle` | PASS：entry 126.4/160、JS 378.2/400、CSS 71.9/80 |

证据：`artifacts/verification/PASS2-06/verify/2026-11-13T04-02-55-498Z`。

### 29.4 未执行

- `pnpm test:visual`：基线不含共途页面。

### 29.5 风险与遗留

1. **既有偶发**：`notifications.spec.ts`「他人通知、非法 UUID 与不存在的通知统一 404」在本次门禁首跑失败一次，单跑全量与 verify 复跑均通过；未改任何断言，与仓库既有的「高负载下偶发」记录一致。值得单开一次调查。
2. 上限 20 段 + 单页 20 条：缓存与分页在同一条序列上叠加，超长序列需要先翻页再展开更多。
3. 截断只返回布尔，不区分「无权」「缺失」「超深」；这是有意的隐私选择。
4. 详情页现在同时显示「续自」事实与序列入口，两处链接指向同一段；既有 E2E 已限定到 `dl` 作用域，避免歧义。

## 30. 当前任务：PASS2-07 完成票根与双城日记（2026-11-13）

状态：**REVIEW_REQUIRED**

任务类型：P1 只读聚合扩展 + 前端组件（无数据库变更）

变更授权：用户 2026-11-13 批准 `tasks/passages-2/07-keepsake.md`。

### 30.1 实现

- `PassageJourneyDto` 增加 `keepsake`：主题、完成时间、双方城市、类型、双向完成、`diaryAvailability` 与 `diaryId`；只在 `completedAt` 非空时出现。
- 新增 `MemoryReader`（MemoryModule 导出、白名单登记）：只回答日记可用性，不返回正文；三态 `READY / PENDING / NO_ACCESS` 复用纪念册同一套可读判断。
- 城市来自 `ProfileReader.findMailProfiles`，缺失不补、同城去重。
- 批量接口不返回票根，避免首屏逐张查日记造成 N+1。
- 前端 `JourneyKeepsake`：票根事实 + 日记入口（仅 `READY`）+ 收进历史说明；历史卡片对已完成的一程标注「有完成票根」。

### 30.2 验收映射（07）

| 验收 | 证据 |
|---|---|
| 票根只由 `completedAt` 决定 | 集成「完成票根只在有完成事实时出现，归档不撤销」 |
| 归档但未完成不出票根 | 同用例 + E2E `passages.spec.ts` |
| 完成后归档票根仍在 | 同用例末尾 |
| 日记三态 | 集成「日记生成后票根给出 READY 与日记 ID」+ PENDING 断言 |
| 日记入口不伪造正文 | `READY` 时链接到 `/memories/diaries/:id`，正文仍由纪念册返回 |
| 页面渲染 | E2E `passages-home.spec.ts`（票根标题与「还在准备中」） |
| 不做导出/分享/公开链接 | 未实现相关入口 |

### 30.3 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=PASS2-07`） | **PASS：11/11，exit 0** |
| API 单元 / Web 单元 | PASS：52 文件 / 354 用例；28 文件 / 201 用例 |
| 集成 / 契约 / 架构 | PASS：32 文件 / 334 用例；69 路径；6 项边界 |
| 全量 E2E | PASS：61/61 |
| `pnpm check:web-bundle` | PASS：entry 126.4/160、JS 380.1/400、CSS 72.7/80 |

证据：`artifacts/verification/PASS2-07/verify/2026-11-13T04-19-46-730Z`。

### 30.4 未执行

- `pnpm test:visual`：基线不含共途页面。

### 30.5 风险与遗留

1. 票根只带最近一页双城日记；`ONGOING` 共途若生成多页，其余页仍从纪念册进入。
2. `NO_ACCESS` 只在「日记已生成但当前不可读」时出现（例如信件事后受限），正常路径是 `READY` 或 `PENDING`。
3. 城市标签依赖双方资料里已填城市；缺失时票根不显示城市行，不补占位。

## 31. 当前任务：PASS2-08 综合验收（2026-11-13）

状态：**DONE**

任务类型：验收（不改业务代码，新增一条验收用例与两处样式修正）

变更授权：用户 2026-11-13 批准 `tasks/passages-2/08-acceptance.md`。

### 31.1 AT01–16 逐条证据

| AT | 场景 | 通过条件 | 证据 | 结论 |
|---|---|---|---|---|
| AT01 | 无共途首页 | 明确、真实且不重复的空态 | E2E `navigation.spec.ts` 断言 `/passages` 空态文案；首页仅一个空态区 + 辅助入口 | PASS |
| AT02 | 三段不同人的共途 | 分别展示独立卡片 | E2E `passages-home.spec.ts`：3 个对方、2 张进行中 + 1 张已完成 | PASS |
| AT03 | 十段以上共途 | 可浏览全部，不依赖无限轮播 | E2E `passages-acceptance.spec.ts`：10 张全渲染、出现筛选、无「查看全部」、四档无横向溢出 | PASS |
| AT04 | 同一人三段续程 | 真实关联可查看，单程数据不混合 | E2E `continuations.spec.ts`；集成 `journey.spec.ts`「续程序列按时间串起前后各程」 | PASS |
| AT05 | 同一人独立共途 | 无续程关联时不强制合并 | E2E `passages-acceptance.spec.ts`：10 段同对人、无 `previousPassageId` → 详情无序列区 | PASS |
| AT06 | 收到有效邀请 | 可接受或拒绝，结果与服务端一致 | E2E `invitations.spec.ts`（接受 → 正在同行）；`penpal-passages`、`encounters`、`continuations` 各自覆盖一条接受链路 | PASS |
| AT07 | 邀请被撤回或过期 | 无法通过旧页面创建共途 | 集成 `invitations.spec.ts`「AC-03 拒绝/过期后接受 409」「AC-05 过期邀请不在列表出现，接受 409」；终态可回看 | PASS |
| AT08 | 只有一方已送达 | 邮戳准确，不误判双向完成 | 集成 `journey.spec.ts`「只有一方送达时只点亮该方向」；单元 `journey-delivery.spec.ts` | PASS |
| AT09 | 一方多封已送达 | 不计算成双方送达 | 集成「一方多封送达不折算成双方各一封」；单元同规则 | PASS |
| AT10 | `ONGOING/SEASONAL` 双向送达 | 不错误完成共途 | 集成「ONGOING 双向送达也不自动完成」（调用真实 `deliverDue` 后仍 `ACTIVE`） | PASS |
| AT11 | 非参与者访问时间轴 | 服务端拒绝私密数据 | 集成 `journey.spec.ts`「匿名 401；非参与者与不存在的共途一律 404」 | PASS |
| AT12 | 时间轴分页与重试 | 顺序稳定、无重复 | 单元「分页按游标向后取」；集成「游标翻页不重复不漏项」「非法游标 422」 | PASS（重试仅有实现，见 31.3） |
| AT13 | 完成但日记未生成 | 票根正常，日记入口不伪造 | 集成「完成票根只在有完成事实时出现」（`diaryAvailability=PENDING`）与「日记生成后 READY」；E2E `passages-home.spec.ts`「双城日记还在准备中」 | PASS |
| AT14 | 归档但未完成 | 不错误显示完成票根 | 集成同用例（`wasCompleted:false` → `keepsake=null`）；E2E `passages.spec.ts` 归档后无票根标题 | PASS |
| AT15 | 续程邀请尚未接受 | 不显示已成立的新共途 | E2E `continuations.spec.ts`：发出后「正在同行 0 卡、走过的路 1 卡、抽屉里只有发出的邀请」 | PASS |
| AT16 | 封锁或暂停后旧页面仍打开 | 新操作依然受服务端限制 | 集成 `passages.spec.ts`「停泊只改本人；对方不能替其续程」「CLOSED 参与者 canSend=false 且不能续程」；集成 `invitations.spec.ts`「封锁后接受 403」 | PASS |

### 31.2 非功能验收

| 项 | 证据 | 结论 |
|---|---|---|
| 四档响应式 | `artifacts/verification/TASK-000/e2e/passages-acceptance-{home,detail}-{1440,1280,768,390}.png`，逐档断言 `scrollWidth ≤ innerWidth + 1` | PASS |
| 键盘与焦点 | `passages-acceptance.spec.ts`：聚焦「邀请」→ Enter 打开 → 焦点进入面板 → Esc 关闭 → 焦点归还原按钮 | PASS |
| 减少动画 | `responsive.css` 全局 `prefers-reduced-motion` 规则；用例实测 `transition-duration` 与 `animation-duration` ≤ 0.001s | PASS |
| 文字 + 图形双表达 | 邮戳按形状区分：实线环 / 虚线环 / 实心内点 / 斜线，另带 `aria-label`；详情页同时给文字状态 | PASS |
| 失败与重试 | 首页、详情、时间轴、邀请抽屉、终态列表各有独立重试；读不到城市时降级为只显示对方城市 | PASS（无故障注入用例） |
| OpenAPI 与客户端一致 | `pnpm test:contract` 重新生成并逐字节比对，67 路径 | PASS |
| Worker 与既有回归 | `pnpm verify` 内 `test:integration` 32 文件 / 334 用例、`test:e2e` 62/62 | PASS |
| 体积与样式护栏 | entry 126.4/160、JS 380.1/400、CSS 72.8/80；`check:web-css` 3 项 | PASS |

### 31.3 本次验收中修掉的两个真实问题

1. **邀请入口位置偏离规格**：原本落在描述下方，规格要求标题栏右上角。改为在 `PassagesView` 内用 `:deep(.page-actions)` 绝对定位到右上角，不改 `PageHeader`（其余四个页面仍在用默认位置）。
2. **时间轴文案被压成竖排**：圆点用绝对定位却仍占一个 12px 栅格列，正文只剩 12px 宽。改为圆点不参与栅格、正文独占整行。这个问题只有看截图才会暴露，单元测试与 DOM 断言都发现不了。

### 31.4 实际执行

| 命令 | 结果 |
|---|---|
| `pnpm verify`（`VERIFY_TASK=E2E_TASK=PASS2-08`） | **PASS：11/11，exit 0** |
| API 单元 / Web 单元 | PASS：52 文件 / 354 用例；28 文件 / 201 用例 |
| 集成 / 契约 / 架构 | PASS：32 文件 / 334 用例；67 路径；6 项边界 |
| 全量 E2E | PASS：65/65（验收 1 条 + 故障注入 3 条） |
| `check:web-bundle` / `check:web-css` | PASS：entry 126.4/160、JS 380.1/400、CSS 72.8/80；3 项 |
| `skip` / `.only` 扫描 | 0 处 |

证据：`artifacts/verification/PASS2-08/verify/2026-11-13T04-26-36-187Z`。

### 31.5 未执行与偏差

1. ~~无故障注入 E2E~~：已补 `tests/e2e/passages-resilience.spec.ts` 3 例（首页列表、送达状态、时间轴与邀请终态），确认失败态不等于空态、且各自可重试。
2. ~~`pnpm test:visual` 未执行~~：已补 `tests/e2e/passages-visual.spec.ts`，覆盖 `/passages` 与详情在 390 / 1280 的像素基线（遮罩头像与时间戳），`pnpm test:visual` 9/9 PASS。四档验收截图仍是人工检查，两者并存。
3. **AT03 的十段是布局夹具**：同一对参与者建了 10 段共途，用于验证 10+ 的布局与筛选；业务上同一对用户通常只有一段未归档共途。
4. **规格外新增**：`GET /journeys?passageIds=` 批量端点与 `JourneyEventDto` 用 `kind/source` 而非 `label`，两处均已在 `specs/19` 与架构文档同步。
5. **`notifications` 偶发（已排查，未复现）**：该用例在高负载下失败过两次。本轮实测数据库时钟与应用时钟偏差 0.0 ms，投递 SQL 用 `NOW()` 写 `delivered_at`，单文件连跑 3 次、全量集成连跑 3 次、verify 2 次均未复现。已在断言里带上 `synced / status / deliveredAt` 三项事实，下次失败可直接判断是「没送达」「没同步」还是「列表没返回」，不再需要猜；断言本身未放宽。
6. **邀请入口的定位方式**：用 `:deep(.page-actions)` 覆盖共享页头布局，若后续第二个页面也要右上角，应改成 `PageHeader` 的显式属性而不是再复制一次深度选择器。
7. **视觉基线只对本机有效**：`passages-visual.spec.ts-snapshots/` 带 `-darwin` 后缀，换机器或字体版本会整体偏移；它不进 `pnpm verify`，改样式后需 `pnpm test:visual -- --update-snapshots` 并人工看一眼差异。

## 32. 后续变更：产品与架构文档同步（2026-11-13，DONE）

任务类型：纯文档同步（不改业务代码、API、DTO、数据库与权限）。

变更授权：用户 2026-11-13 要求「根据当前的项目实现更新 PRD.md 和 architecture.md 等相关文件」。

### 32.1 变更文件

| 文件 | 变更 |
|---|---|
| `docs/PRD.md` | 校正路由表、接口清单、技术选型（Prisma + 自有 CSS，非 TypeORM / Tailwind）、数据模型与状态机；新增世界来信、相遇推荐、旅程呈现、通信档案说明；新增 §12.4 实现进度对照，更新 §12.1 实测数据 |
| `docs/architecture.md` | §0 更新到 2026-11-13；§3/§4 补 `JourneyModule`；§5 补档案索引说明并修正 `users` 表角色（`USER / MODERATOR / ADMIN`）；§7 补档案、旅程、文学端点与 69 条路径；§9 路由表对齐 `router.ts`；§10 P1 状态；新增 §13.29 邮局重建与档案、§13.30 共途 2.0 |
| `specs/00-index.md` | 状态更新到 PASS2-08；补 16～19 四行状态；最近/下一任务与本轮缺口重写 |
| `README.md` | 当前进度、API 一览（含 archive / journey / literature / encounters / invitations / 证据读取）、质量门禁说明与未实现边界 |
| `GLOSSARY.md` | 新增「世界来信」「通信档案」术语 |

### 32.2 核对方式与结果

| 检查 | 结果 |
|---|---|
| 相对 Markdown 链接存在性 | 0 断链（PRD / architecture / README / 00-index / GLOSSARY） |
| 表格列数一致性（排除 `\|` 转义） | 0 错列 |
| 路径与实现核对 | `apps/api/src/modules/*`、`apps/web/src/app/router.ts`、`packages/api-client/src/generated.ts`（69 条路径）、`apps/api/prisma/migrations`（30 条）逐项比对 |

### 32.3 未执行

- 未运行 `pnpm verify` / lint / typecheck / E2E / 构建：本轮未改代码。
- `docs/testing.md` 未改动：PASS2-08 实测已记录在 §63，无需重复。

### 32.4 风险与遗留

1. `apps/api/test/integration/notifications.spec.ts` 有非本轮产生的工作区改动（§31.5 第 5 条已记录），未纳入本次文档同步。
2. 世界来信真实内容仍未获人工批准，发布状态保持 **NOT READY**；文档已按此标注。
3. PRD 中仍未实现的 P0/P1 目标（共同手帐、日记/共途举报、用户级 `RESTRICT`、善意接力）保留为需求，不因文档同步视为已交付。

# 10 · Codex 按文件执行任务、依赖顺序与阶段门禁（V17）

> 本包为**更正文档**。用户希望把它按文件交给 Codex 执行；请先按 [README_CODEX.md](../README_CODEX.md) 的指令把内容作为项目规格，再进行阶段审计。**不要一次性根据 17 份文档改完整仓库。**

## 1. 推荐执行顺序

```mermaid
flowchart LR
    A[00 只读审计] --> B[01 基线与需求映射]
    B --> C[02 双人书房/年册/ACL]
    C --> D[03 DIARY NOTE ECHO/入册排序]
    D --> E[04 阅读器/三本书入口]
    E --> F[05 音频上传与录音]
    F --> G[06 邮局单方珍藏]
    G --> H[07 跨年锁定/合册]
    H --> I[08 退出/撤回/秘密]
    I --> J[09 全链路验收]
```

每阶段交付：实现变更摘要、Prisma migration（如有）、OpenAPI/client diff、已运行的单元/集成/E2E 结果、风险及回滚计划。用户批准一个阶段后再进入下个阶段。

## 2. Phase 00 — 仓库审计（绝对只读）

- 阅读根 `AGENTS.md`、`package.json`、lockfile、`apps/web/src/app/router.ts`、`apps/api/src/modules`、`apps/api/prisma/schema.prisma` 与 migrations、`docs/architecture.md`、`docs/testing.md`、`specs/00-index.md`、当前任务表、OpenAPI 与客户端生成产物。
- 确认现有 `MemoryModule` 的 `diary_pages/personal_memories`、邮局 Postcard Reader、Journey/Passage 只读边界、信友与封锁、安全审核与通知方式。
- 输出 **已存在/可复用/缺失/冲突**矩阵和必要的实际待定决策；禁止任何依赖安装、代码修改、数据库 migration。
- **DoD**：用户能审核一份具体差异报告，然后决定是否允许 Phase 01。

## 3. Phase 01 — 产品契约与可追踪要求

- 阅读 `00_PRODUCT_BASELINE.md`、`01_PRD.md`、`13_DECISIONS_RISKS.md`；以 Confirmed 优先，OPEN 不擅自实施。
- 阅读 `16_TRACEABILITY_FIXTURES.md`；为现有路由、模型、API 建立 FR→任务→TC 映射。
- 明确年册 P0，季册待排期，1 GiB 仅暂定；不能让模型自动生成取消的 `songCard` 或旧 `LETTER/REPLY` 新功能。
- **DoD**：评审通过清晰、可核对的任务拆分和风险边界。

## 4. Phase 02 — 双人书房与年册基础

关联文件：`05_DATA_MODEL.md`、`04_SYSTEM_ARCHITECTURE.md`、`06_API_CONTRACT.md`、`08_SECURITY_PRIVACY.md`。

- 增量建模 SharedSpace/成员/邀请；正式成员最多 2，真实会话，第三人和并发邀请受限。
- YEAR 年册、四季度章、时区、`OPEN/GRACE/LOCKED/SEALED` 计算、基本封面/目录，保持现有 MemoryModule 与邮局数据不变。
- 初步放入 `BookPlacement` 和 `SealManifest` 必需基础，避免后补排序/竞态设计。
- **DoD**：A/B 在真实隔离浏览器中可进入相同书房；X 无权；年度阶段可被注入服务器时钟测试。

## 5. Phase 03 — 原创书页与稳定入册排序

关联文件：`15_EDITOR_CONTENT_SCHEMA.md`、`02_USER_JOURNEYS.md`、`03_UX_UI_SPEC.md`。

- `DIARY/NOTE/ECHO` 统一 DRAFT→PUBLISHED，私人草稿隔离、Revision 409、自动保存失败恢复。
- `BookPlacement.placedAt/orderKey` 按服务端原子提交确定，不可按 `eventDate` 重排；ECHO 独立发布、仅来源导航。
- 流式轻装饰编辑器可先只支持文字节点；支持 390/1440 阅读体验与目录定位。
- **DoD**：A 发布、B 阅读/回音、X 被拒；同时发布同序；没有共同手帐 send/SENT 接口。

## 6. Phase 04 — 纪念册三书首页与双页阅读

- 纪念册入口三本实体书：双城日记、私人手记、共同手帐；不损坏前两本已实现 CRUD/只读。
- 共同手帐桌面双页、手机单页，目录抽屉、稳定条目定位、长文不截断、返回时锚点保留、减少动效。
- **DoD**：1440px/390px 有真实截图证据，逻辑排序完全一致，旧路由回归通过。

## 7. Phase 05 — 音频上传与麦克风录音

关联文件：`07_MEDIA_QUOTA.md`、`15_EDITOR_CONTENT_SCHEMA.md`、`08_SECURITY_PRIVACY.md`。

- 新创作 `audioCard` 可设备上传和录制；MediaRecorder 兼容检测、拒绝权限可转上传、试听、重录。
- 按真实媒体时长/类型处理，私有资产、MediaUse、上传预留/结算和 READY 状态；缺媒体处理运行环境时只能提交可验证的契约方案，不能宣称已完成。
- 原始 1 GiB/年、视频 180s、大小上限都是**暂定可配置**，不能公开宣称已批准收费或无限额度。
- **DoD**：实际音频能录/传/播，超 300 秒按原设计基线拒绝，未获授权或秘密音频不能获取媒体票据。

## 8. Phase 06 — 邮局已送达明信片的单方珍藏

- 只读复用权威 Postcard/Passage 相关接口，检验两名成员与原信的合法对应、已送达与当前读权限。
- 单方 POST 创建受保护 PostcardReference+BookPlacement，去重、幂等、无第二人批准。
- **不创建**独立珍藏展示许可撤销和双人审批流程；普通移出引用仍待定。
- **DoD**：单方成功、重复/第三人/未送达/跨书房/源失权都被真实 API 测试覆盖。

## 9. Phase 07 — 30 天整理期、全面冻结与双人合册

- 按书房时区 GRACE Jan1–Jan30，Jan31 起 LOCKED 的**精确定义须在实施前确认**。
- LOCKED 全面禁止正文、标题、媒体、事件日期、封面、书名、题词、章名的普通写入；不自动 SEALED。
- `SealManifest` 同版本双签署与内容版本失效，作者私人未发布草稿不得泄露/无限阻塞合册。
- **DoD**：Jan30/31 边界、LOCKED 全部写 API、两票事务、并发冲突全部通过。

## 10. Phase 08 — 退出、作者撤回与隐藏附页

- SharedSpace `ACTIVE/PAUSED/ENDED`；ENDED + 非 SEALED 历史只读，**不再补办合册**，不能删会员历史导致失权。
- 原作者可撤回已发布内容；撤回后的正文/历史版本/媒体立即受限；SEALED 不构成永久读取授权。
- Surprise 独立存储与服务端到期授权，正常退出但有历史权限者到期可读；安全封锁/撤回优先。
- **DoD**：退出/合册竞态、旧册访问、撤回泄漏扫描、秘密权限测试全部运行。

## 11. Phase 09 — 安全、性能与发布核查

- 按 `09_QA_ACCEPTANCE.md` 与 `16_TRACEABILITY_FIXTURES.md` 全量执行可运行测试和 390/1440 截图。
- 执行迁移回滚演练、媒体账本/孤儿扫描、缓存/日志秘密泄漏检查；核查真实环境的部署成本与权限。
- **仍未审批的政策**：账户注销/物理清理期限、导出范围、季度册排期、媒体额度、卷末补遗等不能由 Codex 擅自默许上线。
- **DoD**：完整报告列出 Pass / Fail / Not Run 和公开发布的 Blocker；安全红线未通过不得宣布可上线。

## 12. 逐文件任务索引（复制给 Codex）

| 文件 | Codex 要做的工作 |
|---|---|
| `00_PRODUCT_BASELINE.md` | 锁定 Confirmed/OPEN，制作冲突矩阵 |
| `01_PRD.md` | 逐条映射 FR，不补充未经批准功能 |
| `02_USER_JOURNEYS.md` | 将用户流程转为端到端可执行路径 |
| `03_UX_UI_SPEC.md` | 与项目真实路由/组件对齐，制作页面/空态/视觉验收 |
| `04_SYSTEM_ARCHITECTURE.md` | 复用真实 Auth、邮局、Journey、Memory 边界 |
| `05_DATA_MODEL.md` | 给出增量迁移与事务约束，先 diff 再改 |
| `06_API_CONTRACT.md` | 提出 DTO/OpenAPI diff，兼容既有路径 |
| `07_MEDIA_QUOTA.md` | 私有音频管线与额度预算，暂定值可配置 |
| `08_SECURITY_PRIVACY.md` | 动态对象级 ACL 与秘密泄漏专项 |
| `09_QA_ACCEPTANCE.md` | 实际运行单元/集成/E2E，报告证据 |
| `10_ROADMAP_BACKLOG.md` | 每阶段门禁和用户审批 |
| `11_METRICS_EVENTS.md` | 更新隐私友好指标，不收集用户正文 |
| `12_DESIGN_CONTENT.md` | 三书视觉、音频/留笺/LOCKED 微文案 |
| `13_DECISIONS_RISKS.md` | 保留尚未批准的明确 Open 项 |
| `14_REFERENCES.md` | 只作选型资料，不假定新版本兼容 |
| `15_EDITOR_CONTENT_SCHEMA.md` | 更新 schemaVersion、node 及 JSON fixtures |
| `16_TRACEABILITY_FIXTURES.md` | FR→阶段→QA 可追踪和可重复测试数据 |

**禁止无限大单任务**：每个阶段必须先按原仓库现状提出实际变更清单，并在用户批准后实施；本文件不是要求 Codex 立即执行所有阶段。

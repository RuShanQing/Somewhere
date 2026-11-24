# ADR 0007 · 媒体前置策略与上传栈架构变更（MEM2-06）

状态：**已认可**（2026-11-15 用户明确认可；MEM2-06 的 AC-04 已闭环）
日期：2026-11-15
上游：`docs/adr/0006`（允许引入私有上传，但先补四项前置策略）、`docs/adr/0005`（书册一律私人、无举报）、`specs/20-memories-2.md`（后续 C、`MEM2-AC-11`、Out of Scope O-01～O-10）、`specs/11-memories.md` MEMORY-05、`docs/architecture.md §11`

## 1. 原因（Why）

`specs/11-memories.md:79` 是硬要求：多媒体上传前必须规划**病毒扫描、版权提示、存储清理、元数据去除**。V17 附加包覆盖了 EXIF 与格式探测，但病毒扫描全文零命中、清理与保留期仍是 O-08 OPEN；ADR 0006 因此用一张独立的 media readiness 票据显式阻塞图片 / 音频上传。仓库目前零上传先例：无 `media` 模块、无对象存储 / FFmpeg / Sharp 依赖、Worker 仍是单进程数据库轮询。允许任何真实文件上传之前，必须先有可执行、可验收的治理策略与完整的架构变更文档。

## 2. 选项（Options）

| 选项 | 结论 | 理由 |
|---|---|---|
| A. 只做纯文本、永不上传 | 拒绝 | 用户已明确选择带图片 / 音频卡的编辑器（ADR 0006）。 |
| B. 票据 06 直接接 S3 / FFmpeg / 转码 Worker 并启用上传 | 拒绝 | 违反 ADR 0006「本轮不安装依赖、不改 `package.json`、不接生产凭据」；治理策略尚未验收。 |
| C. **本票只交付治理策略、本地可审计替身、可空配置与本 ADR；07 才安装依赖并建 `media` 模块** | **采纳** | 满足四项前置要求且零基础设施风险；未批准数值保持 OPEN。 |
| D. 公开 CDN 或长期有效 URL | 拒绝 | 书册是私人内容，必须短时票据 + 私有 key，且对象 key 不得进入内容 JSON / 日志 / 推送（ADR 0005 / 0006）。 |

## 3. 取舍（Trade-offs）

- 得到：四项策略各有可执行断言；短时票据授权模型可测；私有 key 泄漏有净化函数与静态断言；07 可在明确边界下开工。
- 放弃 / 代价：**本地可审计替身不是生产杀毒器**，只识别虚构隔离标记；`SCAN_DISCLOSURE` 明确「未接入生产病毒扫描前不得启用上传，不得宣称『无扫描也安全』」。短时票据目前是纯策略，没有 HTTP 端点，因此不能从浏览器观察真实 `READY` 状态——该观察留到 07 的真实上传链路，本票用 404 探针证明「没有假接口」。
- 元数据剥离只处理 JPEG 的 APP1(EXIF/XMP) / APP13(IPTC) / 注释段；非 JPEG 或段损坏时返回 `ok=false` 并保留原字节，不假装已清理。真实格式探测（ffprobe / Sharp）属 07。
- 配置缺省即 OPEN：`MEDIA_RETENTION_DAYS` / `MEDIA_TICKET_TTL_SECONDS` 留空时为 `null`，不写死任何配额、画质、时长或保留期数值。测试里注入的数值只用于验证策略分支，不是产品默认值。

## 4. 受影响 Spec

| 文档 | 影响 |
|---|---|
| `specs/11-memories.md` MEMORY-05 | 四项要求从「必须规划」变为「已有本地替身与可空配置证据」，真实上传仍未启用（MEM2-06 当时状态；票据 07 已实现本地替身上传，见 `docs/adr/0008`）。 |
| `specs/20-memories-2.md` | 后续 C 完成；`MEM2-AC-11` 的前置策略部分有证据，上传启用仍待 07；Out of Scope 的 O-01～O-10 不替用户选默认值。 |
| `docs/architecture.md §5 / §7 / §10 / §11` | 零迁移、零新增路径；媒体栈仍属未实现；本文登记为 §11 变更文档。 |
| `docs/adr/0005` | 书册内容仍无人工审核 / 举报通道；不因本票改变。 |
| `apps/api/openapi.json` / `packages/api-client/src/generated.ts` | **不变**，当时 80 条路径；不建假媒体端点（MEM2-06 当时状态；票据 07 实施后为 86 条，2026-11-16 独立评审移除两条客户端媒体上下文写端点后为 84 条，当前 91 条，见 `docs/adr/0008` §10 / §11）。 |

## 5. 迁移 / 回滚

- 本票**零迁移、零 DTO、零契约、零依赖、零生产凭据**：新增 `apps/api/src/common/media-readiness.ts`（纯函数）、`apps/api/scripts/media-readiness-audit.ts`（本地审计替身）、单元 / 集成 / E2E 用例；`app-config.ts` 新增两个可空字段；`.env.example` 只追加未批准的注释行。
- 回滚：删除上述纯策略、脚本与测试，移除 `AppConfig` 的两个字段及 `.env.example` 注释，并恢复两个既有测试夹具中的对应行。无数据库行、无对象、无外部资源受影响。
- 07 迁移计划（**仅预告，不实施**）：独立 `media` 模块（须登记 `tests/architecture/check-boundaries.mjs` 白名单）、对象存储 bucket / 凭据隔离、媒体资产与引用表、DTO → OpenAPI → 生成客户端 → 契约检查、异步媒体 Worker、显式 SQL 迁移与孤儿资源扫描。每一步仍需按 §11 单独决策，不得由 AI 自动决定破坏性变更。

## 6. 验证

| 层次 | 证据 |
|---|---|
| 单元 | `apps/api/test/unit/media-readiness.spec.ts` 17 条（扫描拦截 / 声明、版权清单、配置 OPEN / 注入、dry-run 保留期、票据六种决策、JPEG EXIF 剥离、敏感键与私有 key 净化、审计汇总、全局配置）。 |
| 集成（真实 PostgreSQL + HTTP） | `apps/api/test/integration/media-readiness.spec.ts` 3 条：三条媒体路径 404、书房对象级 ACL 仍 404、测试进程配置保持 OPEN。 |
| 旁路黑盒 | `tests/e2e/media-readiness.spec.ts`：真实浏览器无上传控件 / 自动播放媒体，HTTP 探针 404，四主导航可见，截图 `media-readiness-no-upload.png`。 |
| 本地审计替身 | `pnpm exec tsx apps/api/scripts/media-readiness-audit.ts` → `artifacts/verification/MEM2-06/audit/media-readiness.json`，7 项策略检查。 |
| 门禁 | `VERIFY_TASK=MEM2-06 E2E_TASK=MEM2-06 pnpm verify` 11 项；当时 `pnpm test:contract` 80 路径（当前 91）、`pnpm test:architecture` 6 项；体积 / CSS 预算不预先放宽。 |

## 7. `specs/11-memories.md` 四项要求逐项映射

| 要求 | 实现 | 单元断言 | 替身检查 |
|---|---|---|---|
| 病毒扫描 | `scanUpload()` + `SCAN_DISCLOSURE` | RED-01 / 02 / 03 | `VIRUS_SCAN_QUARANTINE`、`VIRUS_SCAN_CLEAN` |
| 版权提示 | `COPYRIGHT_NOTICE` + `uploadEntryChecklist()` | RED-04 / 05 | `COPYRIGHT_NOTICE` |
| 存储清理与保留期 | `readMediaReadinessConfig()` + `retentionDecision()`（只 dry-run） | RED-06 / 07 / GREEN-17 | `RETENTION_OPEN` |
| 元数据去除 | `stripImageMetadata()` + `stripSensitiveMetadata()` | RED-12 / 13 / 14 | `METADATA_STRIP` |
| 附加：私有 key 与票据 | `toPublicMediaReference()` / `redactForLog()` / `evaluateMediaTicket()` | RED-08～11 / 15 / 16 | `PRIVATE_KEY_REDACTION`、`SHORT_LIVED_TICKET` |

## 8. 边界与未决（不得越线）

- **O-04（配额 / 画质 / 保留期）、O-05（浏览器录音兼容）、O-08（账户注销与物理清理）、O-10（30 天精确窗口）仍 OPEN**：本票未替用户选默认值，也未写死数值；O-04 / O-05 / O-08 的逐项批准需在用户表态后另行记录。
- 本票不启用真实上传、不接生产凭据、不安装媒体依赖、不改 `package.json`；`uploadEnabled` 恒为 `false`。
- 病毒扫描只是本地可审计替身，**不得宣称「无扫描也安全」或「已完成生产级安全扫描」**；07 接线前必须替换或叠加真实扫描器并补断言。
- 书册内容仍无人工审核 / 举报通道（ADR 0005）；07 若需人工处置通道，必须单独决策并补票。
- 本文已于 2026-11-15 取得用户明确认可（MEM2-06 AC-04 闭环）。认可只解除前置策略阻塞；票据 07 已于 2026-11-15 逐张领取、按 `docs/adr/0008` 实施，并于 2026-11-16 完成归档（`tasks/archive/MEM2-07.md`，11/11 PASS）。生产凭据、病毒扫描与对象存储仍未接入，本地替身不得描述为生产级安全能力。

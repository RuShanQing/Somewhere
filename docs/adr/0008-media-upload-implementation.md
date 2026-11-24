# ADR 0008 · 媒体上传栈实施：私有图片 / 音频卡（MEM2-07）

状态：**已认可**（2026-11-15 用户明确「认可 ADR 0008」；四项决策点已于同日确认）
日期：2026-11-15
上游：`docs/adr/0005`（书册一律私人、无举报）、`docs/adr/0006`（允许私有上传但先补四项前置策略）、`docs/adr/0007`（治理层已认可，预告 07 迁移计划）、`specs/20-memories-2.md`（后续 D / `MEM2-AC-11` / Out of Scope O-01～O-10）、`specs/11-memories.md` MEMORY-05、`tasks/memories-2/07-image-and-audio-cards.md`、`tasks/archive/MEM2-07.md`

## 1. 原因（Why）

票据 07 同时触发 `docs/architecture.md §11` 的四个条件：新增跨模块 `media` 模块、新增媒体资产与配额表、异步处理形态调整、受控内容协议扩展。ADR 0007 的认可**只解除前置策略阻塞**，其 §5 明确「07 迁移计划每一步仍需按 §11 单独决策，不得由 AI 自动决定破坏性变更」；§8 明确「不得据此自动开工」。此外，MEM2-06 的负向断言（无上传端点 / 无文件控件）与 07 的正向行为直接冲突，必须在实施前定稿转换方式。

用户 2026-11-15 已确认四项决策点：

| 编号 | 已确认内容 |
|---|---|
| D1 | 按 §11 补架构变更文档并取得认可后再实施 |
| D2 | **方案 A**：仅本地可审计替身 + 显式披露「未接入生产病毒扫描」，同步修改 `SCAN_DISCLOSURE` 与 `uploadEnabled`；不接生产扫描器、不宣称生产级安全扫描、不接生产凭据 |
| D3 | 零新增前端大型依赖；体积预算不预先放宽，越线按实测单独申请；后端不接 S3 / 对象存储生产凭据；复用现有单进程 Worker 节拍，不新增队列 / Redis |
| D4 | 06 负向断言转为正向守卫并留痕；O-04 / O-05 / O-08 保持 OPEN，只做可空配置并标注「暂定未批准」 |

## 2. 选项（Options）

| 选项 | 结论 | 理由 |
|---|---|---|
| A. **零新增 npm 依赖 + 本地私有文件替身 + Node 内置头解析 + 复用 06 策略函数 + 现有单进程 Worker 节拍** | **采纳** | 满足「从 HTTP 黑盒观察真实 `READY` / 票据」与七条验收，零凭据、零云依赖、零前端大依赖；本机已有 `ffprobe` / `ffmpeg` / `psql`，若启用须按实测记录，缺失时诚实保持 `PENDING`。 |
| B. S3 兼容 SDK + Sharp + FFmpeg 转码 + 独立媒体 Worker + 生产扫描器 | 拒绝（超出本次确认范围） | 需大型依赖、新基础设施、生产凭据与人工处置通道，须另行单独批准与补票。 |
| C. 继续只做纯文本、永不上传 | 拒绝 | 07 已领取且 ADR 0006 已批准私有上传方向。 |
| D. 公开 CDN 或长期有效 URL | 拒绝 | 违反 ADR 0005 / 0006：书册私人，必须短时票据 + 私有 key，对象 key 不得进入内容 JSON / 日志 / 推送。 |

## 3. 取舍（Trade-offs）

- 得到：可观测的上传 → `PENDING` → `READY` 链路、精确上下文授权、孤儿资源可扫描、契约与权限可回归；全部在本地可审计替身与测试数据库中验证。
- 放弃 / 代价：本地可审计替身**不是生产杀毒器**；不接真实对象存储与跨实例扩展；格式 / 时长探测覆盖以本机可用能力为界，能力缺失时状态保持 `PENDING` 或 `FAILED`，**绝不产生假 `READY`**；私有缩略图与音频时长精度以实测为准，不写死未批准画质 / 时长数值。
- 本机二进制（`ffprobe` / `ffmpeg`）若参与处理，属环境依赖而非 npm 依赖；CI / 演示环境缺失时不得静默跳过校验，必须可诊断地拒绝。

## 4. 受影响 Spec 与契约

| 文档 / 文件 | 影响 |
|---|---|
| `specs/20-memories-2.md` | 后续 D 落地、`MEM2-AC-11` 上传启用证据；Out of Scope O-01～O-10 仍不替用户选默认值 |
| `specs/11-memories.md` MEMORY-05 | 多媒体上传从「已规划」变为「本地替身链路已实现」，仍不得宣称生产级扫描或内容已审核 |
| `docs/architecture.md` | §0 实现状态、§4 模块表、§5 数据模型与迁移数、§7 路径数、§10 版本范围、§11 本文登记 |
| `apps/api/openapi.json` / `packages/api-client/src/generated.ts` / `tests/contract/check-contract.ts` | 新增媒体路径与 DTO；顺序固定「DTO → OpenAPI → 生成客户端 → 契约检查 → Web」，逐字节比对不可跳过 |
| `tests/architecture/check-boundaries.mjs` | 登记 `media` 模块公开 API；跨模块只依赖导出的 Reader / Policy / Service |
| `apps/api/test/integration/helpers.ts` | TRUNCATE 清单同步新增媒体表，避免集成测试串数据 |

## 5. 实施设计（原则；不锁死未批准数值）

- **模块**：`apps/api/src/modules/media/`，两本书共用；不各自直连存储。私有 `storage_key` 只存在于仓储层，任何 DTO、内容 JSON、日志、通知、错误文案都经 `redactForLog` / `assertNoPrivateKeys` 净化。
- **端点**：最终落地为 `POST /api/v1/media/uploads/stream`（二进制流上传）、`GET /api/v1/media/assets/{id}/bytes`、`POST /api/v1/memories/notebooks/media/tickets`、`GET /api/v1/media/quota`；均为会话 + 对象级 ACL 保护，不新增公开 URL、不做假接口。**没有** `POST /api/v1/media/uploads`（JSON base64，已在 §12 删除），也**没有** `/api/v1/memories/personal/media`（私人手记复用同一媒体端点与上下文授权）。
- **状态机**：`PENDING → READY | QUARANTINED | FAILED`；扫描、真实类型 / 时长探测、EXIF 与敏感元数据去除、私有缩略图生成全部通过才 `READY`。未 `READY` 不可发布、不可播放、不可插入书页；失败或超时释放预留，不产生假 `READY`。
- **数据**：新增 `media_assets` 与最小配额 / 预留账本表，显式 SQL 迁移只建表、不改写旧行；`storage_key` 私有列不进 DTO；配额从 `AppConfig` 可空字段读取，缺省 OPEN、并发用事务条件更新保证不突破。
- **内容协议**：`common/memory-content.ts` 白名单增加 `imageCard` / `audioCard`，只存 `mediaId` 与无害展示属性；`schemaVersion` 由项目自有规则管理，服务端 / Web / Tiptap 三方同步，未知节点与任意 HTML / JS 继续拒绝。
- **授权**：每次读取重新判定身份、书房成员 / 私人手记所有者、条目是否已发布、隐藏附页是否解锁、封锁与安全状态；复用 `evaluateMediaTicket`，票据 TTL 只从可空配置读取，未批准数值不写死；无权第三方、未发布条目、未解锁秘密都拿不到票据或缩略图。
- **前端**：在既有 Tiptap 依赖内增加卡片节点与 `MediaRecorder` 录音，麦克风被拒回落上传路径；懒加载、不自动播放、不一次下载全年文件；390 / 1440 可用、键盘可达、`prefers-reduced-motion` 可跳过动效。
- **处理形态**：复用现有单进程 Worker 的扫描节拍处理 `PENDING` 资产与超时释放；不新增进程、队列、Redis 或生产凭据。

## 6. 迁移 / 回滚

- 实施：显式 SQL 迁移建表 → 模块与 DTO → OpenAPI / 客户端 / 契约检查 → Web → 测试；`apps/api/.env.example` 只追加标注「暂定未批准」的可空配置注释，不写数值、不提交 `.env` 或密钥。
- 回滚：删除新增迁移对应的表、模块、端点、DTO 与前端节点；恢复 `generated.ts` / 契约白名单 / 架构白名单 / TRUNCATE 清单；把 06 的正向守卫恢复为负向断言；本地私有文件目录可整体删除，无外部对象或生产资源受影响。
- 不改写 `personal_memories` / `notebook_entries` 既有行；不建第二条投递管线；不新增公开分享或导出端点。

## 7. 验证（Verification）

1. **RED**：先写因目标行为缺失而失败的单元 / 集成 / Playwright 黑盒用例，记录失败证据；不得以语法错误、环境缺失或恒真断言制造假红灯。06 的三条负向断言按 D4 转为「无授权拿不到票据 / 仍不自动播放 / 无假接口」的正向守卫，转换留痕，不静默删除断言。
2. **GREEN**：最小实现，保持接口契约、权限、送达与时间规则不变；补边界用例（并发上传、配额、失败恢复、非法输入、封锁、源失权）。
3. **门禁**：定向测试 → 受影响旧回归（含私人明信片可见性、书房对象级 ACL、四导航）→ `VERIFY_TASK=MEM2-07 E2E_TASK=MEM2-07 pnpm verify` 11 步；孤儿资源扫描有结果；`pnpm test:visual` 为手动项，不进 verify；纯文档轮不得宣称跑过应用测试。
4. **报告**：逐项列 Pass / Fail / Not Run、迁移 / 回滚风险与最新 `git status`，不把计划写成已通过。

## 8. 边界与未决（不得越线）

- 生产病毒扫描**未接入**：D2 只允许本地替身 + 显式披露；不得宣称「无扫描也安全」「已完成生产级安全扫描」或「内容已审核」。
- 书册内容仍无人工审核 / 举报通道（ADR 0005）；若需人工处置通道须单独决策补票。
- O-04（配额 / 画质 / 保留期）、O-05（浏览器录音兼容）、O-08（账户注销与物理清理）、O-10（30 天精确窗口，属票据 09）保持 OPEN；不写死数值、不替用户选默认值。
- 体积预算当前 entry 129/160、JS 703.4/720、CSS 77.1/80 KB（`pnpm check:web-bundle` 实测 PASS）。越线须按实测给出前后数值与理由单独申请，不预先放宽 `scripts/check-web-bundle.mjs`。
- 生产凭据、`.env`、密钥、测试账号明文密码一律不入仓；真实对象存储与跨实例扩展仍属未来单独决策。
- 06 遗留的本地可审计替身、通知集成偶发竞态、视觉基线不覆盖 `/memories` 等风险不变。

## 9. 认可记录

用户于 2026-11-15 明确「认可 ADR 0008」，状态转为**已认可**。按 §7 顺序进入 RED → GREEN → 11 步 `verify`，不再新增决策请求；实施中仍不接生产凭据、不预先放宽门禁、不宣称生产级安全扫描。

## 10. 实施结果（2026-11-16）

`VERIFY_TASK=MEM2-07 E2E_TASK=MEM2-07 pnpm verify` **11/11 PASS、每步 exit 0**（`artifacts/verification/MEM2-07/verify/2026-11-15T16-31-05-743Z/summary.json`）；前两轮完整门禁因内存 / 交换抖动分别 8/11、9/11，失败证据原样保留在 `artifacts/verification/MEM2-07/verify/` 与 `diagnostics/`。当时契约 86 条路径（当前 91）、`generated.ts` 由脚本生成；当时 36 条显式迁移（当前 40）；零新增 npm 依赖、零生产凭据、零对象存储；当时体积 JS 713.2/720 KB、CSS 77.9/80 KB（阈值未放宽）。

落地范围：本地私有文件替身 + 系统 `ffprobe` / `ffmpeg`（**外部运行依赖**，缺失时诚实 `FAILED`）；真实探测 / 像素缩放 / 音频转码、`READY` 门控、并发配额账本与幂等预留、上下文授权与书页发布联动、Worker 进程级超时清理、孤儿扫描默认 dry-run 与安全回收、受控内容协议媒体卡、安全占位渲染、`MediaRecorder` 录音试听与无障碍。

**生产边界**：本地扫描替身不是生产病毒扫描器；生产病毒扫描 / 对象存储 / 生产凭据 / 人工审核与举报通道均未接入，O-04 / O-05 / O-08 / O-10 保持 OPEN；不得宣称「无扫描也安全」或「内容已审核」。完整证据与剩余风险见 `tasks/archive/MEM2-07.md`。

## 11. 独立评审更正（2026-11-16）

§5 已经写了「只有服务端在书页发布流程里推进 `published`」，但实施时额外提供了 `POST /media/contexts` 与 `POST /media/contexts/{id}/publish` 两个客户端写端点，与本决策直接冲突。独立评审按「授权事实不得由客户端写入」定案：

- 删除上述两条端点及其 DTO / Service / Repository 方法；`media_contexts` 的唯一写入方是 `MediaReaderRepository.syncEntryContexts` / `publishEntryContexts`，由 `NotebookEntryService` 在草稿写入与正式发布时调用。当时契约 86 → **84** 条（§10 的 86 为评审前数字；当前 91 条）。
- `findContext` 改为按显式上下文键精确 `findFirst`，不再「取第一条」，避免授权结果依赖数据库物理行序。
- 隐藏附页的 `surpriseId` / `unlockAt` / `recipientId` 分支保留为纯策略（`decideMediaAccess` 单测覆盖），但当前没有任何 HTTP 写入方；票据 08/09 落地时必须由服务端写入这些字段。
- 同时修正两处与隐私断言不符的实现：未批准缩略图宽度时不再把全尺寸原图复制成 `.thumb.png` 冒充缩略图（`variant=thumbnail` 如实 404）；PNG 的 `tEXt` / `zTXt` / `iTXt` / `eXIf` / `tIME` 块与 JPEG 的 APP1 / APP13 / COM 一样真实剥离。音频容器标签（ID3 / webm tags）仍不在剥离范围，不得宣称音频已净化。

评审与复测记录见 `tasks/archive/MEM2-07.md` §8。

## 12. 补丁轮：真实上传能力与错误契约（2026-11-16）

AUDIT 证明「JSON base64 + bodyParser 默认 100 KB」把真实上传限死在约 76.7 KB，AC-1 / AC-4 未满足。裁定为补丁修复，不缩减验收范围。

- **入口改为原始二进制流**：`POST /api/v1/media/uploads/stream?fileName=&copyrightConfirmed=&requestKey=`，请求体是文件字节，`Content-Type` 限定 `image/*` / `audio/*` / `application/octet-stream`。JSON base64 入口**删除**，不保留「第二条管线」；multer / multipart 未采用，避免新增类型依赖。
- **上限来自显式配置**：`MEDIA_MAX_UPLOAD_BYTES`；未配置时使用 `TECHNICAL_UPLOAD_CEILING_BYTES`（25 MB）作为防无界缓冲的技术上限，并在代码、`.env.example` 与归档里标注「不是产品配额」。产品数值仍待批准，本决策不为它选值。
- **错误契约**：超限 413 `PAYLOAD_TOO_LARGE`（`AppError.payloadTooLarge`），`exception-mapping` 不再把 body-parser 的 4xx 兜底成 500；响应只含 `code` / `message` / `requestId`，不含字节数、配置名、路径或堆栈。
- **在途闸门**：`MEDIA_MAX_INFLIGHT_UPLOADS`（缺省 4，`MediaUploadGate`），超出 429「已有上传正在处理」。它**不消除** `execFileSync` 的同步阻塞（实测 1 个在途请求即可让健康检查峰值 111–140 ms），异步化仍需单独决策。
- **一致性**：建行成功后不再因结算异常回滚文件与配额（D7）；`findMissingAssetFiles` 增加「账本有行、磁盘缺文件」的反向审计。
- **验收补齐**：真实 481 KB / 519 KB / 1.7 MB 图片与 51 KB / 381 KB 录音全链路；配置开启后真实缩略图（320×247）；1 ms 处理超时的释放路径；隐藏附页上下文的时间锁与接收人分支（DB 夹具 + HTTP 判定）。

复测与剩余风险见 `tasks/archive/MEM2-07.md` §10。
## 13. RELEASE-01 附注：服务端上传硬闸门与媒体目录（2026-11-18）

发布阻塞项调查（`tasks/release-gate/2026-11-18-discover.md` B-17）证实：此前的 `uploadEnabled: false` 只是 `MediaReadinessConfig` 的字面量，没有任何端点读取它——真实 HTTP 上传在未配置时仍返回 201。RELEASE-01 把它改成真实开关，不改变本 ADR 的既有范围（仍不接对象存储 / 生产扫描 / 生产凭据）。

- **fail-closed**：`MEDIA_UPLOAD_ENABLED` 缺省关闭；只有大小写不敏感的 `true` 才开启，`1` / `yes` / `on` / 空值一律按关闭处理。生产默认关闭，测试 / 开发在各自配置里显式开启。
- **双道检查**：HTTP 侧 `MediaUploadGuard` 在读取请求体前返回 403 `MEDIA_UPLOAD_DISABLED`；`MediaService.upload()` 再做一次同源检查，防止未来新增调用方绕过控制器。读取与票据不经过该闸门，历史授权媒体仍可读。
- **目录强校验**：`NODE_ENV=production` 且 `MEDIA_STORAGE_DIR` 为空时 `loadConfig` 抛错，进程拒绝启动；开发 / 测试仍可回落系统临时目录。这是「不允许生产误用临时目录」的硬约束，不是存储方案变更。
- **未改变**：上传大小上限、在途闸门、扫描 / 剥元数据、配额账本、孤儿回收策略与 `READY` 门控全部保持原样；`openDecisions` 仍含 O-04 / O-05 / O-08 / O-10。
- 证据与回滚见 `tasks/archive/RELEASE-01.md`。

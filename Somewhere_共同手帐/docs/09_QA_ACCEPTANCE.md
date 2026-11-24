# 09 · V17 QA 验收与可运行检查计划（尚未执行）

> 本文是要求 Codex **在实际仓库实现后运行**的测试。`Pass/Fail/Not Run` 必须分开汇报；本包没有运行任何应用测试。优先复用项目现有 `pnpm verify`、Vitest/Jest、PostgreSQL 集成、Playwright 与视觉回归脚本；不能把过去共途/邮局测试的结果当作共同手帐新功能的验收证据。

## 1. 测试环境和伪数据

| 层级 | 推荐工具 | 验收重点 |
|---|---|---|
| 静态检查 | typecheck、lint、Prisma validate、OpenAPI diff | 兼容真实仓库 |
| 单元 | Vitest / 现有框架 | 状态机、时间/排序、schema、内容撤回 |
| API 集成 | NestJS HTTP + **隔离测试 PostgreSQL** | 两人权限、事务、唯一约束、合册竞争 |
| 媒体 | 本地私有 S3/可模拟私有资源 + 实际 ffprobe | 格式/时长、引用、配额、秘密 ACL |
| 浏览器 | Playwright 双登录上下文 | 创建/读/录音/珍藏/退出/合册完整流程 |
| 视觉 | 390x844、1440x900 截图 | 三本书、双/单页、各种空错状态 |
| 安全/恢复 | ID 猜测、资源泄漏扫描、worker 中断 | 永不提前泄密、无数据误覆写 |

测试账户：`user_a`,`user_b` 属于 `space_ab`（固定 `Asia/Shanghai`）；`user_x` 属于另一空间；UTC 服务端时钟可控。`SECRET_MARKER_NEVER_LEAK_123` 只允许出现在秘密测试对象中，任何普通 DTO/日志/通知禁止包含。

## 2. 单元规则（应使用服务端 UTC 与空间 IANA 时区）

| ID | Given/When | Then |
|---|---|---|
| TC-RULE-01 | `eventDate` 早于 `placedAt` 1 年 | 保留事实 eventDate，但顺序/章节按正式入册确定 |
| TC-RULE-02 | 两次发布服务端时间相同 | orderKey 稳定，所有客户端同序 |
| TC-RULE-03 | DRAFT 创建超过一年后发布 | 草稿创建时不占入册位置 |
| TC-RULE-04 | ECHO 关联旧 NOTE | ECHO 按自己的 placedAt，不强制左右相邻 |
| TC-RULE-05 | Jan30 23:59:59.999（书房固定时区）提交 | 仍可合法入旧册 GRACE |
| TC-RULE-06 | Jan31 00:00:00.000 同时尝试新增/修订 | 拒绝，状态 LOCKED |
| TC-RULE-07 | LOCKED 后更改 cover/title/epigraph/Chapter.label | 全部拒绝 |
| TC-RULE-08 | LOCKED 后进行作者安全撤回 | 可经过独立授权操作生效，不是 PATCH |
| TC-RULE-09 | AUDIO 300s | 满足原文基线时允许；300.001s 拒绝 |
| TC-RULE-10 | VIDEO 180s | 满足原文基线时允许；180.001s 拒绝 |
| TC-RULE-11 | 格式/时长 0、NaN、损坏元数据 | 拒绝，不假 READY |
| TC-RULE-12 | `surpriseRef` 被添加 payload/signedUrl | schema 拒绝 |
| TC-RULE-13 | 旧 songCard 样例 | 新创作拒绝；历史阅读根据实际迁移策略显式兼容 |
| TC-RULE-14 | 已 SEALED 书册中的隐藏附页到期 | 书页位置不变，授权时内容可读 |
| TC-RULE-15 | 两名成员退出/封锁状态变化 | 权限组合生效，历史访问不得绕过安全限制 |

## 3. 身份、空间与对象级隔离

**TC-INV-01：成员席位上限**。A/B 已为正式成员，X 接受邀请 → 拒绝；X 不能访问任何正文/音频。  
**TC-INV-02：邀请并发**。只有 A 在场，B 和 X 同时尝试占位 → 至多一人成功，总成员数 2。  
**TC-INV-03：邀请重放**。同一 token 第二次使用 → 幂等或明确拒绝，不产出第三人。  
**TC-ACL-01：草稿隔离**。A 未发布日记/录音草稿 → B 与 X 列表/详情/历史版本/媒体票据均不可读。  
**TC-ACL-02：历史会话**。退出后 A/B 获授权历史可读，但普通写入一律拒绝；X 仍不可读。  
**TC-ACL-03：第三方 ID 枚举**。越权 UUID/assetId/postcardRefId → 不泄露是否存在或内容。

## 4. 入册、留笺、回音与邮局珍藏

**TC-ENTRY-01：DIARY 发布**。A 的 READY 草稿发布 → `PUBLISHED`，服务端赋予 `placedAt/orderKey`，B 合法可读，仅一份 Placement。  
**TC-ENTRY-02：NOTE 发布**。NOTE 使用 publish 即可加入书册 → 不出现书内 `SENT/DELIVERED`，不要求邮局 worker。  
**TC-ENTRY-03：ECHO 独立性**。B 回应 A 的 NOTE → ECHO 自己入册、排序按 placedAt、不能修改 A 的 NOTE；取消 NOTE 可读性后不能通过 ECHO 显示原文摘要。  
**TC-ENTRY-04：并发修订**。同一作者两台设备带旧 revision PATCH → 409，内容不被静默覆盖。  
**TC-ENTRY-05：普通修改冻结**。LOCKED/SEALED/ENDED 中修改 `title/content/eventDate` 或新增媒体 → 返回稳定 409/403。  
**TC-ENTRY-06：排序不可伪造**。客户端提交 placedAt/orderKey/chapterId 伪造字段 → 忽略或拒绝；真实入册顺序一致。  
**TC-ENTRY-07：发布重复请求**。相同 Idempotency-Key 重放 N 次 → 唯一 Entry/Placement，无重复通知。  
**TC-PC-01：单方珍藏**。A 收入与 A/B 对应、已送达、合法可读的原信 → 立即新增引用，无 B 审批。  
**TC-PC-02：重复收藏**。A/B 同时珍藏同一 postcard → 唯一 `(volumeId,postcardId)` 成立。  
**TC-PC-03：非法源信**。未送达、第三人参与、原信已失权 → 服务端拒绝，不复制正文。  
**TC-PC-04：源权限变化**。引用已存在但源内容失权 → 旧直接读 URL、缩略图与附件均不再提供，书册可显示不泄密占位。  
**TC-PC-05：不出现审批/许可撤销 API**。实际 OpenAPI 不包含共同珍藏双人审批或独立展示许可撤销接口；普通移出仍待定。

## 5. 音频、媒体与配额

| ID | Given | When | Then |
|---|---|---|---|
| TC-AUDIO-01 | 浏览器允许麦克风 | 录 20 秒、预览、上传、发布 | 成功插入私有 `audioCard`，不自动播放 |
| TC-AUDIO-02 | 麦克风拒绝或不支持 | 使用录音入口 | 明确反馈，仍可选择本地音频上传 |
| TC-AUDIO-03 | 浏览器声称 60s，文件实际 301s | 完成上传 | 服务端拒绝，释放配额预留 |
| TC-AUDIO-04 | 上传未 READY | 尝试发布正式引用 | `MEDIA_NOT_READY`，保留私人草稿 |
| TC-AUDIO-05 | A 私人音频、B 无权草稿 | B 请求 playback-ticket | 拒绝，不能取得私有 URL |
| TC-AUDIO-06 | 已获授权音频所在 Entry 被撤回 | 使用旧 assetId 新申请票据 | 拒绝；旧有效票据需短 TTL/必要撤销 |
| TC-MEDIA-01 | 文件 MIME/扩展伪造 | Worker 探测 | 明确失败，不假 READY |
| TC-MEDIA-02 | used+reserved 只够一个 50MB 文件 | 并发预留两次 | 至多一个成功，数据库上限未破 |
| TC-MEDIA-03 | 同一 complete 事件重放10次 | Worker 完成 | 仅结算一次 |
| TC-MEDIA-04 | 同一资产有两个合法 MediaUse | 移除其中一个引用 | 不误删另一合法引用的物理资源 |
| TC-MEDIA-05 | 上传于 2027 年 1 月，入 2026 GRACE 册 | 计入额度 | 按实际上传年 2027，不挪回 2026 |
| TC-MEDIA-06 | LOCKED 后仍在处理旧上传 | Worker READY | 不得自动附加媒体到旧册；保留作者可处理状态 |

## 6. 隐藏附页时间锁与动态权限

**TC-SECRET-01** A 发布未来 surprise，B 当日直接 GET → 未到期且无正文/真实封面。  
**TC-SECRET-02** 普通 Entry、目录、历史修订、通知、SSR、日志对 `SECRET_MARKER_NEVER_LEAK_123` 扫描 → 零命中。  
**TC-SECRET-03** 服务端时间正好等于 unlockAt，B 有效授权 → 可以读取；客户端时间提前而服务端未到 → 不能读取。  
**TC-SECRET-04** X 猜中 assetId/surpriseId → 不可获得正文、poster、音频播放。  
**TC-SECRET-05** SEALED 后未来附页到期，未撤回且授权有效 → 原位解锁，不修改 manifest/order。  
**TC-SECRET-06** 普通书房 ENDED 但历史授权依然有效 → 按指定接收人/时间可解锁；有安全封锁或撤回则禁止。  
**TC-SECRET-07** 创建者撤回秘密 → 旧历史版本、媒体票据与未解锁预览不得继续泄漏。

## 7. 合册、年度冻结与退出竞态

**TC-SEAL-01：单票不足**。A 确认当前 manifest，B 未确认 → Volume 不进入 SEALED。  
**TC-SEAL-02：同版双人**。A/B 分别确认同一 manifestHash → 原子 SEALED，`sealedAtUtc` 真实生成一次。  
**TC-SEAL-03：版本过期**。A 已确认后 OPEN/GRACE 内容/装帧更新 → A 的旧确认失效，B 不能用旧 hash 完成合册。  
**TC-SEAL-04：草稿隐私**。只有 A 的私人未发布草稿 → 不暴露给 B，也不成为不可结束的硬阻断。  
**TC-SEAL-05：LOCKED 不自动 SEALED**。进入次年 Jan31 → 内容及封面只读，但无伪双票/封存时间。  
**TC-SEAL-06：内容和装帧全面冻结**。Jan31 后修改 title、eventDate、body、audio、封面、题词、章名、postcardRef → 服务端均拒绝。  
**TC-SEAL-07：退出竞态**。A 点击 END 与 B 最后一次确认并发 → 根据事务顺序只有合法的 SEALED 或 ENDED+非SEALED 结果，无双票伪造。  
**TC-SEAL-08：退出未合册**。旧册在 OPEN/GRACE/LOCKED 任何阶段遇 ENDED → 显示「未合册 · 历史只读」且不再允许补办合册。  
**TC-SEAL-09：作者撤回**。已合册内容由作者撤回 → 原 Placement 和 sealedAt 不变、共享正文/修订/媒体失权。  
**TC-SEAL-10：WAITING**。LOCKED 后一方长期不确认 → 书册可一直处于待合册/未合册，系统不自动封存、不催促。

## 8. Playwright 用户 E2E

- E2E-A：纪念册三本实体书首页 → 共同书房邀请、双人同意 → 年册 → A 发布 DIARY → B 阅读，B 无法看到 A 私人草稿。
- E2E-B：A 发布 NOTE → B 创建 ECHO → 双方严格时间顺序阅读，来源跳转不改变排列；与邮局正式明信片发送链路独立。
- E2E-C：A 上传音频 / 浏览器录音（不支持则走替代） → READY → 发布 `audioCard` → B 按授权播放。
- E2E-D：A 已收已送达原信，单方珍藏 → B 直接从书册阅读合法引用；第三人/未送达/重复拒绝。
- E2E-E：模拟年册 GRACE 截止前可写、之后全面冻结含装帧 → 双人同版本合册 → 已封存历史仍按授权可读。
- E2E-F：A 结束未合册书房 → B 仍读授权历史但不能编辑/合册；A 撤回原创页 → B 不能通过旧链接读正文。
- E2E-G：未解锁隐藏附页内容不泄漏；模拟服务端到期后合法接收者读取；安全失权拒绝。

## 9. 视觉、无障碍和性能

| 截图 | 视口 | 必须核对 |
|---|---|---|
| 三本书首页 | 390x844、1440x900 | 实体书入口完整、文字不裁切 |
| 年度书架/目录 | 两种 | 当前册/GRACE/LOCKED/SEALED/ENDED 均可分辨 |
| 阅读器 | 两种 | 桌面双页、移动单页、长文完整、时序一致 |
| 编辑器 | 两种 | 输入法/光标/标题/媒体插入/失败提示 |
| 音频录制与上传 | 移动+桌面 | 麦克风拒绝、时长、试听、无自动播放 |
| 邮局珍藏 | 两种 | 单方成功、重复提示、源无权占位 |
| 隐藏附页 | 两种 | 未到期不闪现真实图、键盘可拆封 |
| 退出/撤回/合册 | 两种 | 不误导已合册、正确清理秘密、确认可用 |

性能参考原稿：200 条目录首批按 cursor 取 20，不整年预取媒体；含约 8,000 字和 20 张媒体卡的编辑器不丢输入；测试网络下 P95 自动保存 ACK 目标 ≤2s（**需要实测**）；浏览器减少动效时不强制翻页/信封动效。

## 10. 阶段验收报告模板

```text
阶段编号：
已实施 FR / TC：
改变文件与 migration：
实际运行命令与环境：
Pass：
Fail：
Not Run（原因）：
数据库事务与权限证据：
媒体与秘密泄漏检查：
390 / 1440 截图对比结果：
OpenAPI/客户端一致性：
已知风险和回滚：
是否满足本阶段 DoD（附证据）：
```

**测试代码存在 ≠ 测试已经通过；原仓库已有测试结果不能当作 V17 新功能的测试结果。**

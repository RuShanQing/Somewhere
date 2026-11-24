# 16 · V17 需求追踪矩阵与测试 Fixtures（设计，未运行）

> 本文件保留原稿的 FR 编号，新增 `FR-213～215` 对应邮局单方珍藏；以 `01_PRD.md` 的已确认语义为准。不得把追踪表行数当成已经实现/通过的需求数。原稿 FR-102/103 季度制为待排期，FR-501 的 1 GiB 仍暂定。

## 1. 测试用户、书房与素材（全部为虚构样本）

| 标识 | ID | 用途 |
|---|---|---|
| 用户 A | `user_a` | DIARY/NOTE/音频作者，A/B 原信参与人 |
| 用户 B | `user_b` | 同一书房第二成员，ECHO 作者，合法历史阅读 |
| 第三人 X | `user_x` | 越权、跨书房/跨明信片校验 |
| 书房 SP1 | `space_ab` | 固定 `Asia/Shanghai` 时区 |
| 书房 SP2 | `space_x_y` | 与 SP1 完全隔离，`Europe/Helsinki` |

**时钟用例**：注入服务端时钟检验 2027-01-30 23:59:59.999、2027-01-31 00:00:00.000（SP1 当地时区）。年度书册 `vol_ab_2026`、四章；测试 GRACE 的跨年内容不可以由 eventDate 回插到已排列的 2026 季度条目。

**原创书页用例**：A `DIARY` 与 `NOTE`、B `ECHO`，状态 `DRAFT→PUBLISHED`；B 不能读 A 未发布草稿。A 的原日记 `eventDate=2026-10-01`、`placedAt=2026-11-08`；后一篇旧事 `eventDate=2025-03-01` 但 `placedAt=2026-11-09`，排序仍在后面。

**音频用例**：一条 `audioCard {assetId: ast_audio_123, caption: 窗边雨声}`，上传或录音时长边界 300/300.001 秒，测试麦克风拒绝、WebKit 不支持录制、ffprobe 与媒体 READY。图片/视频使用原稿 fixtures，视频限制 180 秒为暂定基线。

**珍藏用例**：`pc_ab_delivered_1` 已送达且两名参与者与书房 A/B 一致，单方成功；`pc_pending_2` 未送达；`pc_a_x_3` 参与者非本双人书房；并发 A/B 同时珍藏同一 `pc_ab_delivered_1` 仅生成一份引用。

**秘密用例**：A 创建未来给 B 的 `surpriseRef`，`SECRET_MARKER_NEVER_LEAK_123` 只放在受保护 Surprise payload。B 到期前不得通过普通 Entry/历史/媒体/通知/缓存读到；到期后仍需当前历史授权。

**退出/合册用例**：A/B 同版各确认一次形成 SEALED；A 在另一本非 SEALED 书房 ENDED 后，B 仍获授权历史只读，但不能补办合册；作者撤回后不再提供旧正文和媒体。

## 2. 测试执行规则

1. 不使用真实私人数据或生产存储；只注入服务器时间，不依赖浏览器本机时间作弊。
2. 两个浏览器上下文隔离 A/B Cookie/LocalStorage，第三人 X 独立会话。
3. 每个 FR 对应一个阶段、至少一组 TC；尚未批准的 Open 项可以只做只读审计/接口讨论，不自动写功能。
4. `songCard`, `LETTER/REPLY SENT`, 事件日期归册仅作旧文档的反向兼容/禁用测试，不作为新的正确输出。
5. 必须显式统计 Pass/Fail/Not Run；上传配额、合册、秘密泄漏需要真实 DB/HTTP 及浏览器证据。
6. 200 条目录、约 8,000 字 + 20 媒体节点的性能样本由固定随机种子生成，不使用生产内容。

## 3. 全量 FR → 阶段 → QA 对照（保留原 ID）

| 需求 ID | 优先级 | 更新后名称 | 计划阶段 | 至少验证的测试组 |
|---|---|---|---|---|
| FR-001 | P0 | 使用 Somewhere 真实会话 | 02 | TC-INV / TC-ACL |
| FR-002 | P0 | 双人共享空间 | 02 | TC-INV / TC-ACL |
| FR-003 | P0 | 邀请与接受 | 02 | TC-INV / TC-ACL |
| FR-004 | P0 | 最多两名正式成员 | 02 | TC-INV / TC-ACL |
| FR-005 | P0 | 跨书房对象隔离 | 02 | TC-INV / TC-ACL |
| FR-006 | P1/上线门禁 | 暂停、结束与历史访问 | 08 | TC-INV / TC-ACL |
| FR-101 | P0 | 每书房每年最多一本年册 | 02 | TC-RULE / TC-SEAL |
| FR-102 | 待排期 | 季度独立成册 | Open | TC-RULE / TC-SEAL |
| FR-103 | 待排期 | 若将来启用季册，同年年册/季册互斥 | Open | TC-RULE / TC-SEAL |
| FR-104 | P0 | 书架显示封面、状态和真实统计 | 04 | TC-RULE / TC-SEAL |
| FR-105 | P0 | 按服务端 `placedAt` 归序及归章 | 03 | TC-RULE / TC-SEAL |
| FR-106 | P0 | 章节目录、书页定位、分页 | 04 | TC-RULE / TC-SEAL |
| FR-107 | P1 | 双人同版本合册 | 07 | TC-RULE / TC-SEAL |
| FR-108 | P0 | 历史只读阅读 | 04/08 | TC-RULE / TC-SEAL |
| FR-109 | P1 | 年度装帧 | 04/07 | TC-RULE / TC-SEAL |
| FR-201 | P0 | 本人日记草稿 | 03 | TC-ENTRY / TC-AUDIO |
| FR-202 | P0 | 发布日记 | 03 | TC-ENTRY / TC-AUDIO |
| FR-203 | P0 | 留笺草稿 `NOTE` | 03 | TC-ENTRY / TC-AUDIO |
| FR-204 | P0 | 发布留笺 | 03 | TC-ENTRY / TC-AUDIO |
| FR-205 | P0 | 回音 `ECHO` | 03 | TC-ENTRY / TC-AUDIO |
| FR-206 | P0 | 受约束富文本 | 03 | TC-ENTRY / TC-AUDIO |
| FR-207 | P0 | 自动保存草稿 | 03 | TC-ENTRY / TC-AUDIO |
| FR-208 | P0 | revision 冲突 | 03 | TC-ENTRY / TC-AUDIO |
| FR-209 | P0 | 文字与媒体原子卡混排 | 03/05 | TC-ENTRY / TC-AUDIO |
| FR-210 | P0 | 作者/版本/时间审计 | 03 | TC-ENTRY / TC-AUDIO |
| FR-211 | P1 | 轻装饰 | 04 | TC-ENTRY / TC-AUDIO |
| FR-212 | P1 | 回顾与书签 | P2 | TC-ENTRY / TC-AUDIO |
| FR-213 | P1 | 选择已送达原明信片 | 06 | TC-PC |
| FR-214 | P1 | 单方直接珍藏 | 06 | TC-PC |
| FR-215 | P1/安全门禁 | 阅读引用 | 06 | TC-PC |
| FR-301 | P1 | 图片上传与插入 | 05 | TC-AUDIO / TC-MEDIA |
| FR-302 | P1 | 画作作为图片 | 05 | TC-AUDIO / TC-MEDIA |
| FR-303 | P1 | 音频卡（替换原音乐卡） | 05 | TC-AUDIO / TC-MEDIA |
| FR-304 | P1 | 音频/录音时长 | 05 | TC-AUDIO / TC-MEDIA |
| FR-305 | P2 | 视频上传 | P2 | TC-AUDIO / TC-MEDIA |
| FR-306 | P2 | 普通/特殊书页视频数量 | P2 | TC-AUDIO / TC-MEDIA |
| FR-307 | P1 | 私有上传及转码 | 05 | TC-AUDIO / TC-MEDIA |
| FR-308 | P1 | 媒体懒加载 | 05 | TC-AUDIO / TC-MEDIA |
| FR-309 | P1/安全门禁 | 精确上下文授权 | 05/08 | TC-AUDIO / TC-MEDIA |
| FR-310 | P2 | 开放期内的媒体替换 | P2 | TC-AUDIO / TC-MEDIA |
| FR-311 | P2 | 原生手绘画板 | P2 | TC-AUDIO / TC-MEDIA |
| FR-401 | P2 | 信封/折页样式 | 08/P2 | TC-SECRET |
| FR-402 | P2 | 独立秘密内容 | 08/P2 | TC-SECRET |
| FR-403 | P2 | 指定时间与 IANA 时区 | 08/P2 | TC-SECRET |
| FR-404 | P2/安全门禁 | 服务器时间锁及接收人权限 | 08/P2 | TC-SECRET |
| FR-405 | P2/安全门禁 | 未到期内容不泄露 | 08/P2 | TC-SECRET |
| FR-406 | P2 | 拆封/展开 | 08/P2 | TC-SECRET |
| FR-407 | P2 | 跨年与合册后解锁 | 08/P2 | TC-SECRET |
| FR-408 | P2 | 重要日子回顾 | 08/P2 | TC-SECRET |
| FR-409 | P2 | 温和到期提醒 | 08/P2 | TC-SECRET |
| FR-410 | 待定 | 复杂嵌套附页 | 08/P2 | TC-SECRET |
| FR-501 | P0 | 年度共享媒体额度 | 05 | TC-MEDIA |
| FR-502 | P0 | 不因成册重置 | 05 | TC-MEDIA |
| FR-503 | P0 | 真实配额预留 | 05 | TC-MEDIA |
| FR-504 | P0 | 显示已用/预留/剩余 | 05 | TC-MEDIA |
| FR-505 | P0 | 压缩存档 | 05 | TC-MEDIA |
| FR-506 | P0 | 上传失败回滚 | 05 | TC-MEDIA |
| FR-507 | P0 | 老书轻量化打开 | 05 | TC-MEDIA |
| FR-508 | P1 | 存储明细与可选清理 | 05 | TC-MEDIA |
| FR-601 | P0 | 仅自己可见的未发布草稿 | 02/08/09 | TC-ACL / TC-SEAL |
| FR-602 | P0 | 访问控制/会话过期 | 02/08/09 | TC-ACL / TC-SEAL |
| FR-603 | P0 | 删除前确认 | 02/08/09 | TC-ACL / TC-SEAL |
| FR-604 | P0 | 密钥/日志保护 | 02/08/09 | TC-ACL / TC-SEAL |
| FR-605 | P0 | 编辑异常恢复 | 02/08/09 | TC-ACL / TC-SEAL |
| FR-606 | P1 | 数据导出/关系解除 | 02/08/09 | TC-ACL / TC-SEAL |
| FR-607 | P1 | 可访问性与减少动效 | 02/08/09 | TC-ACL / TC-SEAL |
| FR-608 | P1 | 通知偏好 | 02/08/09 | TC-ACL / TC-SEAL |

## 4. 额外 V17 跨领域追踪

| 核心约束 | 规格位置 | QA |
|---|---|---|
| 全部普通排序按 `placedAt/orderKey` | 00/01/05/06 | TC-RULE-01～04、TC-ENTRY-06 |
| 单方珍藏、无独立撤销展示许可功能 | 00/01/05/06/08 | TC-PC-01～05 |
| 共同手帐新音频卡，上传+录音 | 01/03/07/15 | TC-AUDIO-01～06 |
| 次年 Jan30/31 年度边界与全面冻结 | 00/01/05/06/08 | TC-RULE-05～08、TC-SEAL-05～06 |
| 不自动合册，双方同版本 | 01/05/06 | TC-SEAL-01～04 |
| 退出后未合册历史只读、不补办 | 00/01/05/08 | TC-SEAL-07～08 |
| 作者在 SEALED 后仍可撤回内容 | 00/05/08 | TC-SEAL-09、TC-AUDIO-06 |
| 未来秘密不因封存/退出自动泄漏 | 05/06/08/15 | TC-SECRET-01～07 |

## 5. 报告输出格式

每阶段提交 `已完成 FR`、对应 `TC`、实际执行命令、环境/数据库版本、Pass/Fail/Not Run、截图和安全证据。版本兼容策略、迁移、回滚风险不可仅以「文档已更新」替代真实检查。

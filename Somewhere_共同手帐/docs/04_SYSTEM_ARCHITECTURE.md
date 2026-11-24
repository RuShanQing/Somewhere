# 04 · Somewhere 共同手帐 V17 系统架构（供 Codex 仓库核对，不是已实现现状）

## 0. 必须尊重的现有系统

Somewhere 是已有 Vue 3 + TypeScript / NestJS / Prisma / PostgreSQL 单仓。原始《Somewhere 产品 PRD 2.1》和《工程架构》标示已完成 Auth、邮局、Passage/Journey 只读接口、信友、`MemoryModule` 中双城日记和个人记忆。**共同手帐未实现**。Codex 首先只读检查 `apps/web/src/app/router.ts`、`apps/api/src/modules/`、Prisma migration、OpenAPI 与 `packages/api-client/src/generated.ts`，严禁假设本文件的新接口已存在。

## 1. 逻辑架构（候选）

```mermaid
flowchart TB
    WEB[Vue 3 / Somewhere 纪念册] --> API[NestJS / SharedBook API]
    API --> AUTH[现有 Auth / 会话]
    API --> POLICY[书房+作者+阶段+内容授权]
    API --> DB[(现有 PostgreSQL / Prisma)]
    API --> POST[现有 PostcardReader: 只读源权限]
    API --> PASS[现有 Passage/Penpal: 资格校验]
    API --> SECRET[Surprise 专项鉴权]
    API --> MEDIA[私有媒体/配额服务]
    MEDIA --> STORE[(Private Object Storage)]
    MEDIA --> WORKER[异步检测与优化]
```

新增共享书房应归属于独立的共同创作子领域，或作为已有 MemoryModule 的受控子模块。选择依据 Phase 00 仓库真实分层，不要新建第二个 Auth、邮局投递、通知或共途主数据源。

## 2. 模块职责建议

| 边界 | 主要职责 | 不应做的事 |
|---|---|---|
| `SharedSpace` | 双人邀请、成员席位、PAUSED/ENDED、时区快照 | 读取私人草稿或持久复制邮局信件 |
| `SharedVolume` | 年册、章节、OPEN/GRACE/LOCKED/SEALED、装帧和合册 | 通过页面日期重排原始条目 |
| `SharedEntry` | DIARY/NOTE/ECHO、版本、发布、撤回 | NOTE/ECHO 建立新的邮局发送状态机 |
| `BookPlacement` | 服务端入册时间及稳定次序 | 接受客户端伪造 placedAt、拖拽改变次序 |
| `PostcardReference` | 原邮局信件只读引用、单方珍藏幂等 | 复制明信片正文、替代源 ACL、双人批准珍藏 |
| `Surprise` | 独立秘密正文、时间锁、指定接收者、撤回 | 把 payload 塞进 Entry JSON |
| `Media/Quota` | 私有上传/录音资产、精确引用、转码、配额 | 把授权媒体 URL 永久持久化 |
| `Seal` | 同版本双人确认、manifest 原子冻结 | 自动合册、退出时伪造双方签名 |
| `Audit` | 无正文的安全事件和状态追踪 | 记录密码、私密音频、正文或长效播放票据 |

## 3. 数据流

### 3.1 发布原创页

1. 服务端取会话 userId；校验双方已正式加入、书房 ACTIVE、目标年册 OPEN/GRACE、作者是当前用户。
2. 解析受约束 Tiptap JSON，逐一验证媒体和独立秘密引用归属、READY 状态；客户端 `eventDate` 可保存但不得控制位置。
3. 在事务中执行草稿到 `PUBLISHED` 的状态变更，取**服务端提交时刻**的 `placedAt`，生成单调顺序标识，归入正确章节，递增 manifest/content revision。
4. 提交后再发不包含秘密的通知；重放同一个幂等键只生成一份正式 Entry 和 Placement。

### 3.2 发布书内回音

`ECHO` 独立创建、独立发布，`parentEntryId` 只能指向符合权限的已发布 `NOTE`。不再出现共同手帐 `send`、`SENT`、`deliveredAt`；邮局仍为唯一正式通信事实来源。

### 3.3 单方珍藏

1. 服务端通过既有 PostcardReader/Passage 权威服务读取源状态及查看者权限。
2. 验证被收藏信件确与这间双人书房的两位成员关联，已经正式送达；目标年册当前允许写入。
3. 幂等事务插入 `(volumeId, postcardId)` 唯一引用和 BookPlacement，使用珍藏提交时间排序；**不等待第二位成员确认**。
4. 每次详情读取仍询问邮局源权限；失权只返回不泄密占位；不创建独立撤销展示许可 API。

### 3.4 读取与媒体播放

`GET Entry` 只返回作者草稿或合法共享发布内容；`GET Surprise` 必须再次鉴权并验证服务器时间；`POST playback-ticket` 按 `assetId + targetContext` 检查 MediaUse、Entry/Surprise 状态及动态安全权限。正文与私有播放地址一律 `Cache-Control: private, no-store`。历史已 SEALED 不表示资产永久授权。

### 3.5 合册与退出并发

- 双人确认绑定完整 `SealManifest`（书页/顺序/修订/装帧）快照哈希，旧确认在版本改变时作废。
- 书房 END 与最终确认在数据库一致性事务中序列化；如果结束先提交则确认不能完成；合法合册先提交则保留 SEALED 事实。
- END 后所有未合册 Volume 只读，UI 呈现「未合册历史」，**不补办合册**；不能通过删除 Membership 记录逃逸历史权限。
- 作者撤回应立即让访问层失权；对已 SEALED 快照保留历史事实，不提供原文的历史版本漏洞。

## 4. 三个独立状态维度

1. 书房：`PENDING_PARTNER | ACTIVE | PAUSED | ENDED`。
2. 年册：`OPEN | GRACE | LOCKED | SEALED`，由服务端时钟/书房固定 IANA 时区计算年度状态；SEALED 可在任何合法阶段经双方确认提前进入。
3. 内容：`DRAFT | PUBLISHED | WITHDRAWN`，媒体资产与 Surprise 各自独立。`SEAL_PENDING` 是确认记录状态而不是年册的第 5 个强制线性阶段。

`LOCKED` 起普通内容及装帧写操作全拒绝，包括事件日期、书名、封面、题词、章名和媒体替换；**作者撤回是独立安全操作而不是普通 PATCH**。

## 5. 媒体与录音处理

- `audioCard` 既允许本地文件上传，也允许通过 MediaRecorder 录制后上传；浏览器能否录制须运行时检测，拒绝麦克风后可上传。
- 服务端凭实际媒体内容探测时长/格式（原文音频 300 秒、视频 180 秒暂列设计基线），媒体产物异步优化；READY 才能正式引用。
- `MediaAsset` 和 `MediaUse` 分离，多条合法引用避免误删；秘密资源不得通过普通 Entry 上下文申请播放票据。
- 存储桶私有、票据短 TTL、断点/失败预留及时结算；配额按**实际上传发生年度**计费而非 `eventDate` 或书册年份。
- 原文的 S3/Uppy/Sharp/FFmpeg 是技术候选，必须先核对仓库；不要因一份文档强制安装全部新依赖。

## 6. Tiptap 与前端复用

可优先采用已存在的 Vue 组件和设计 Token；如果仓库没有编辑器，再评估 Tiptap。正文只保留 schema 白名单节点 `imageCard/audioCard/videoCard/surpriseRef` 等（见 `15`），`songCard` **不再提供新的创建入口**。兼容历史内容时需显式迁移/阅读降级，禁止静默丢失旧块。桌面双页、移动单页，逻辑顺序稳定，长文不硬裁切。

## 7. 持久化、迁移和反模式

- 只做增量 migration；不得直接重构或复写已有 `postcards`, `passages`, `diary_pages`, `personal_memories` 语义。
- 服务端发布、珍藏、双人合册需幂等、事务与数据库唯一性；前端禁用按钮不能替代 ACL。
- 所有 Cross-space、Membership、Parent Entry、Postcard、MediaUse 引用需要对象级一致性校验。
- 不将 Surprise payload 放到通用列表、通知、SSR、导出、普通缓存、历史快照。
- 不在 LOCKED 后通过 PATCH 旧条目、上传素材或修改装帧变相继续创作。
- 不在历史退出后尝试自动重启书房或再次发起旧册合册。

## 8. 可验证的阶段输出

每个阶段必须有 schema diff、OpenAPI diff、可运行单元/真实 PostgreSQL 集成/双登录态 E2E 的实际报告；未执行的测试必须写 Not Run；不得把原项目过去通过的门禁当成新增共同手帐已经通过。详细执行顺序见 `10_ROADMAP_BACKLOG.md`。

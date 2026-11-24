# 06 · 共同手帐 V17 REST/OpenAPI 语义契约（拟新增，非既有接口）

> 下列路径统一省略项目已有 `/api/v1` prefix。**这些是给 Codex 的建议接口语义，不宣称现有仓库已经实现，也不应更改既有邮局/共途接口。** Phase 00 必须核对 Auth、Session、OpenAPI、PostcardReader/JourneyReader、DTO 和生成客户端后再决定最终 URI。

## 1. 通用协议与错误格式

- 用户 ID 只能从服务端会话获得，`authorId/placedAt/orderKey` 不接受客户端指定。
- 私人响应 `Cache-Control: private, no-store`；列表 cursor 分页、默认20/最大50（阈值可沿项目约定）。
- 创建/发布/珍藏/合册/退出优先用 `Idempotency-Key`；重试同一键不能产生新条目或重复占用配额。
- 普通 PATCH 需传 `revision`；不一致 HTTP 409 `REVISION_CONFLICT`，错误中不得回显别人的正文或秘密。
- 404 对未知/跨书房 ID 不泄露存在性；隐私封锁、撤回、未到期秘密必须在服务端执行业务检查。

错误结构（示意，沿用项目真实 envelope）：

```json
{"error":{"code":"VOLUME_LOCKED","message":"这本书的整理期已经结束，不能再修改","requestId":"req_demo"}}
```

## 2. 共同书房、邀请和生命周期

| HTTP | 建议路径 | 语义/强制校验 |
|---|---|---|
| GET | `/shared-spaces` | 本人当前有权访问的书房摘要；包含合法只读历史 |
| POST | `/shared-spaces` | 建立待第二成员接受的双人书房，时区需合法 |
| GET | `/shared-spaces/:id` | 检查当前有效/历史访问权限，返回安全元数据 |
| POST | `/shared-spaces/:id/invitations` | 受限邀请，复用现有关系、安全与反滥用规则 |
| POST | `/shared-space-invitations/accept` | 登录后一次性接受，事务阻止第三人 |
| POST | `/shared-spaces/:id/pause` | 符合规则的成员单方暂停新协作（具体恢复授权待对照现有系统） |
| POST | `/shared-spaces/:id/resume` | PAUSED→ACTIVE，校验合法的双方授权和安全状态 |
| POST | `/shared-spaces/:id/end` | 任一成员终止，END 后不补办未合册书册，幂等事务 |
| GET | `/shared-spaces/:id/contributions/mine` | 本人贡献/草稿/撤回入口，不暴露另一方草稿 |

创建请求示例：

```json
{"title":"我们的书房","timeZone":"Asia/Shanghai"}
```

退出成功响应示例：

```json
{"spaceId":"sp_ab","status":"ENDED","historyAccess":"CURRENT_AUTHORIZATION_ONLY","unsealedVolumes":"READ_ONLY_UNSEALED"}
```

`historyAccess` 是说明性返回示例，不表示永久授权；安全策略实时决定每次资源访问。

## 3. 年册、章节、装帧与合册

| HTTP | 建议路径 | 说明 |
|---|---|---|
| GET | `/shared-spaces/:id/volumes` | 年度书架摘要，包含 OPEN/GRACE/LOCKED/SEALED 和 ENDED 视图 |
| POST | `/shared-spaces/:id/volumes` | 创建当前支持的 YEAR 年册；QUARTER 功能未获当前阶段批准 |
| GET | `/volumes/:id` | 当前年度阶段、封面、四章、manifest 版本与授权操作 |
| GET | `/volumes/:id/chapters` | 章节与安全目录摘要 |
| PATCH | `/volumes/:id/appearance` | 封面/书名/题词/章节名；仅 ACTIVE + OPEN/GRACE |
| GET | `/volumes/:id/seal-preview` | 安全合册清单，含同版本标识；不列另一方私人草稿 |
| POST | `/volumes/:id/seal-confirmations` | 仅 ACTIVE，绑定 `manifestHash` 和 revision，两个不同用户同版完成合册 |
| DELETE | `/volumes/:id/seal-confirmations/mine` | SEALED 前撤回本人待确认票 |

装帧 PATCH 示例：

```json
{"revision":7,"title":"我们的第一本","coverTheme":"sage-linen","epigraph":"日子向前走，故事留在这里。","chapters":[{"id":"ch1","label":"第一章"}]}
```

`LOCKED` 后 `PATCH appearance` 与任何普通内容 PATCH 均必须返回 `409 VOLUME_LOCKED`；SEALED 返回 `409 VOLUME_SEALED`；书房 ENDED 返回 `409 SPACE_ENDED`。

确认示例：

```json
{"manifestHash":"sha256:server-provided-manifest-hash","contentRevision":18,"acknowledgeReadOnly":true}
```

未满足双人合法同版本确认时 Volume 不变成 SEALED；如果 END 与最终确认并发，以 DB 事务顺序裁决。严禁因为年册变 LOCKED 自动合册。

## 4. 日记、留笺、回音（统一 DRAFT→PUBLISHED）

| HTTP | 建议路径 | 语义 |
|---|---|---|
| GET | `/volumes/:id/entries?chapterId=&cursor=&limit=` | 已发布、获授权的排序目录（草稿走 `/drafts/mine`） |
| GET | `/volumes/:id/drafts/mine` | 本人草稿；退出后供本人取回/删除，不允许重发旧册 |
| POST | `/volumes/:id/entries` | 创建 `DIARY` / `NOTE` 私人草稿，目标需可写 |
| POST | `/entries/:noteId/echoes` | 创建 `ECHO` 草稿，仅关联合法 NOTE |
| GET | `/entries/:id` | 正文仅允许本人草稿或获授权公开条目；动态撤回检查 |
| PATCH | `/entries/:id` | 作者对允许编辑的草稿/原创页修订；LOCKED/SEALED/ENDED 禁止 |
| POST | `/entries/:id/publish` | DIARY/NOTE/ECHO 通用发布；生成 `placedAt` 与稳定顺序 |
| POST | `/entries/:id/withdraw` | 原作者撤回已发布贡献；独立安全操作，LOCKED/SEALED 也可按授权执行 |
| GET | `/entries/:id/revisions` | 继承当前 Entry 授权；撤回后不再提供旧正文 |
| GET | `/entries/:noteId/echoes` | 返回获授权 ECHO 关联索引；不改变书册原有排列 |

**绝不新增共同手帐 `POST /entries/:id/send`、`LETTER/REPLY SENT`**；正式明信片仍使用已有邮局 API。

创建 NOTE 草稿：

```json
{"kind":"NOTE","title":"一张留给你的纸笺","eventDate":"2026-11-08","content":{"type":"doc","content":[]}}
```

创建 ECHO：

```json
{"title":"关于那阵风","content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"我也记下来了。"}]}]}}
```

来源由 URL `noteId` 取得且需检查同书房、已发布、无安全禁用；不把用户自己传的 `authorId/parentEntryId` 当成权威。

上传音频后修订正文（Tiptap V17）：

```json
{"revision":2,"title":"雨天的声音","eventDate":"2026-11-08","content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"今天录下了窗外的雨。"}]},{"type":"audioCard","attrs":{"assetId":"ast_audio_123","caption":"窗边雨声","displayDurationSeconds":42}}]}}
```

发布成功：

```json
{"id":"ent_123","kind":"NOTE","state":"PUBLISHED","publishedAtUtc":"2026-11-08T10:00:00Z","placedAtUtc":"2026-11-08T10:00:00Z","orderKey":"pk_00000123","eventDate":"2026-11-01","revision":3}
```

服务端使用实际事务时间；上述 UTC 是虚构示例，客户端提供的 `eventDate` 不决定 `placedAt`、year、chapter、order。若草稿在 LOCKED 后提交发布，返回 `VOLUME_LOCKED` 并保留作者私人草稿。

撤回成功：

```json
{"id":"ent_123","state":"WITHDRAWN","visibleBody":false,"placementPreserved":true}
```

## 5. 邮局单方珍藏（只读源引用）

| HTTP | 建议路径 | 规则 |
|---|---|---|
| GET | `/shared-spaces/:id/eligible-postcards` | **建议聚合视图**，服务端通过现有 PostcardReader 查询；不宣布旧接口已存在 |
| POST | `/volumes/:id/postcard-references` | 当前用户单方直接珍藏，幂等，唯一 `(volumeId,postcardId)`，生成 Placement |
| GET | `/postcard-references/:refId` | 动态检查当前书房和源邮局读权限，失权返回安全占位 |

珍藏请求：

```json
{"postcardId":"pc_123"}
```

成功：

```json
{"referenceId":"pcr_123","volumeId":"vol_2026","postcardId":"pc_123","placedAtUtc":"2026-11-08T10:01:00Z","status":"REFERENCED"}
```

无第二位成员审批 API、无 `PENDING_COLLECTION_APPROVAL` 状态、无独立珍藏展示许可撤销 API。普通移出本册能力待定，**首版不创建 DELETE reference 接口**。源权限失效时不返回正文、附件和可推断秘密的媒体信息；不得把原信全文落地为 Entry。

## 6. 隐藏附页

| HTTP | 建议路径 | 语义 |
|---|---|---|
| POST | `/entries/:id/surprises` | 作者在合法草稿上创建独立秘密 |
| PATCH | `/surprises/:id` | 仅未排程草稿且作者/书册可写 |
| GET | `/surprises/:id` | 作者预览或指定接收人到时+动态授权后读 |
| POST | `/surprises/:id/withdraw` | 创建者撤回，普通写入锁定不阻止安全撤回 |

普通 Entry 中只能存：

```json
{"type":"surpriseRef","attrs":{"surpriseId":"sup_123","style":"ENVELOPE","genericLabel":"一份留给未来的心意","showUnlockDate":false}}
```

未到期的接收者读接口返回无正文错误 `SURPRISE_LOCKED`；无关用户不暴露是否存在；播放票据按 SURPRISE 上下文校验，不得通过 ENTRY 绕过。

## 7. 媒体上传/录音/播放

| HTTP | 建议路径 | 语义 |
|---|---|---|
| POST | `/media/upload-sessions` | 校验目标、当前阶段、作者及配额并预留 |
| GET | `/media/upload-sessions/:id` | 查询上传/转码状态 |
| POST | `/media/upload-sessions/:id/complete` | 幂等确认对象到达、启动异步探测 |
| DELETE | `/media/upload-sessions/:id` | 取消、清理、释放预留 |
| GET | `/media/:assetId` | 安全元数据/READY，非公共对象地址 |
| POST | `/media/:assetId/playback-ticket` | 按精确 ENTRY/SURPRISE 上下文发短时票据 |
| GET | `/shared-spaces/:id/media-quota/:uploadYear` | 查询配置化预算，仅在授权后返回 |

录音也通过**同一私有音频上传管线**提交，可带 `source=RECORDED` 用作无害来源属性；不能靠客户端声称录制时长代替服务端真实探测。

```json
{"target":{"type":"ENTRY","id":"ent_123"},"kind":"AUDIO","source":"RECORDED","declaredBytes":1280000,"declaredMime":"audio/webm","idempotencyKey":"demo-idempotency-key"}
```

媒体播放请求：

```json
{"context":{"type":"ENTRY","id":"ent_123"}}
```

即使资产 READY，只知道 `assetId` 仍不可访问；访问的主体必须与有效 MediaUse 绑定，且符合当前书册、Entry/Surprise 和安全授权。

## 8. 错误码与 UI 反馈（建议）

| Code | 含义 / 前端处理 |
|---|---|
| `INVITATION_EXPIRED` / `SPACE_FULL` | 邀请过期／成员已满 |
| `SPACE_PAUSED` / `SPACE_ENDED` | 无法继续共同写作；ENDED 历史只读 |
| `ACCESS_DENIED` / `DRAFT_PRIVATE` | 拒绝读取；对第三方优先一致 404 |
| `VOLUME_GRACE_END` / `VOLUME_LOCKED` / `VOLUME_SEALED` | 年度窗口已结束或书册已封存；保存未发布作者草稿 |
| `REVISION_CONFLICT` | 不覆盖用户已输入内容，提示复制或重载 |
| `POSTCARD_NOT_DELIVERED` / `POSTCARD_NO_ACCESS` | 原信不满足珍藏条件 |
| `POSTCARD_ALREADY_COLLECTED` | 已存在该册中（或幂等返回原引用） |
| `MEDIA_NOT_READY` / `MEDIA_DURATION_EXCEEDED` / `MEDIA_FORMAT_UNSUPPORTED` | 上传/处理失败，允许草稿重试 |
| `MEDIA_CONTEXT_MISMATCH` / `QUOTA_EXCEEDED` | 上下文不合法或配置额度不足 |
| `SURPRISE_LOCKED` / `SURPRISE_WITHDRAWN` | 未到期/秘密已撤回，无内容数据 |
| `SEAL_VERSION_CHANGED` / `SEAL_BLOCKED` | 双人同版校验失败或已有共享内容未完成 |
| `SEAL_FORBIDDEN_AFTER_END` | 书房已结束，未合册不再补办 |
| `CONTENT_WITHDRAWN` | 作者撤回；不回传旧正文/修订/媒体 |

## 9. 契约生成与变更保护

新 API 只有在仓库审计及用户批准具体阶段后才能落地。实际 OpenAPI、客户端生成文件、数据库 schema/迁移、E2E fixtures 与此语义契约应一同更新；不能保留旧 `LETTER/REPLY/SENT` 测试当作共同手帐的正确表现。已有邮局 API 不应为共同手帐改动发送语义。

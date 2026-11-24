# 媒体栈：允许引入私有上传，但先补四项前置策略

「丰富手帐编辑」定为受控富文本＋预设装饰＋图片与音频卡。仓库目前零上传先例：无对象存储、FFmpeg／Sharp、富文本编辑器依赖，Worker 是单进程数据库轮询；`docs/adr/0002` 的「无上传」只约束定制头像，不构成全局禁令。决定：批准按 `docs/architecture.md` §11 的架构变更程序引入私有对象存储（S3 兼容）、ffprobe／FFmpeg 转码、异步媒体 Worker、图片处理与 EXIF 去除、Tiptap 类编辑器库；本轮不安装依赖、不改 `package.json`、不接生产凭据，测试只用本地可审计替身。媒体票据启动前必须先补「病毒扫描／版权提示／存储清理／元数据去除」专项策略——`specs/11-memories.md` MEMORY-05 是硬要求，而 V17 `07_MEDIA_QUOTA.md` 覆盖了 EXIF 与格式探测，病毒扫描全文零命中，清理与保留期仍是 O-08 OPEN。

## Considered Options

- **只做纯文本、永不上传**：拒绝。用户已明确选择带图片／音频卡的编辑器；但媒体能力后置为独立票据，首张票据仍以纯文本闭环为准。
- **公开 CDN 或长期有效 URL**：拒绝。书册是私人内容，必须用短时票据与私有 key，且对象 key 不得进入编辑器 JSON、日志或推送。
- **省略病毒扫描以省成本**：拒绝。`specs/11-memories.md` MEMORY-05 明确要求上传前规划，不能把「内容是私人的」当作跳过理由。

## Consequences

- 1 GiB／空间／年、300s 音频、180s 视频、25/50/300 MiB、720p 全是 PROVISIONAL／OPEN，只能做可配置项并标注「暂定未批准」，不得硬编码或宣称已获批。
- `content_json` 用版本化 JSON＋服务端节点白名单，拒绝任意 HTML／JS；`schemaVersion` 由项目自有、从 `1` 起。`15_EDITOR_CONTENT_SCHEMA.md` 的 `schemaVersion: 2` 只是示例，只读审计确认仓库无既有编辑器 JSON、无 `songCard`／`VOICE` 生产数据，因此不需要发明兼容迁移。
- 私人手记与共同手帐共用协议与基础节点，装饰集合不同（丰富 vs 轻装饰）；两本书共用独立 `media` 模块，不各自直连对象存储。
- `pnpm build` 后 `scripts/check-web-bundle.mjs` 会对 `dist/assets` 下所有 JS／CSS 求和，路由懒加载不能让新增编辑器脱离总量；当前预算 entry 160 / JS 720 / CSS 80 KB，实测见 `tasks/current.md`。上调阈值只能按实测单独申请用户批准，写明前后数值与理由，不预先放宽门禁。
- 媒体能力由一张独立的 "media readiness" 票据显式阻塞；其验收需覆盖病毒扫描本地替身、版权提示、保留期配置、EXIF 去除与大小／格式上限。

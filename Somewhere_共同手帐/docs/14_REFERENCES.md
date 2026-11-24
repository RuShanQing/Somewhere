# 14 · 官方技术参考链接（V17 保留原始来源）

> 本文沿用上传资料提供的官方参考链接，并未联网核验链接今天是否仍有效。新文档的产品规则由 `00_PRODUCT_BASELINE.md` 决定，选型仍须对照项目真实依赖版本。

以下是相关技术**官方原始资料**，供 Codex 结合项目实际依赖版本验证。它们支持技术选型和 API 使用方法，**并不替代本项目 PRD 或真实测试**。

访问核对日：2026-11-09。真实实现时需根据仓库实际版本重新核验文档。

| 主题 | 原始资料 | 用途 |
|---|---|---|
| Vue 3 + Tiptap 安装 | https://tiptap.dev/docs/editor/getting-started/install/vue3 | 确认 Vue 3 编辑器集成方式 |
| Tiptap Vue NodeView | https://tiptap.dev/docs/editor/extensions/custom-extensions/node-views/vue | 交互媒体卡和信封/折页 |
| Tiptap 自定义 NodeView | https://tiptap.dev/docs/editor/extensions/custom-extensions/node-views | JSON 节点、编辑器/展示层边界 |
| Tiptap 自定义扩展 | https://tiptap.dev/docs/editor/getting-started/configure | 控制允许的 nodes/marks |
| NestJS Guard | https://docs.nestjs.com/guards | 身份与对象路由鉴权 |
| NestJS Authorization | https://docs.nestjs.com/security/authorization | 权限策略、拒绝访问与服务级校验 |
| Prisma OCC / 事务 | https://www.prisma.io/docs/orm/v6/prisma-client/queries/transactions | 版本冲突、隔离与事务 |
| S3 预签名上传 | https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html | 私有桶上传授权与覆盖风险 |
| Uppy AwsS3 | https://uppy.io/docs/aws-s3/ | 客户端直传与 multipart 选型 |
| FFmpeg ffprobe | https://ffmpeg.org/ffprobe.html | 实际媒体格式与时长检测 |
| Playwright 断言 | https://playwright.dev/docs/test-assertions | 业务与 UI 验收 |
| Playwright 截图对比 | https://playwright.dev/docs/test-snapshots | 响应式与动画状态回归 |
| OpenAI Codex 开发流程示例 | https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex | `AGENTS.md` 与分阶段开发、审批门禁 |

## 使用注意

1. 官方示例代码与最新版本可能不完全兼容项目依赖，先审计 `package.json` / lockfile。
2. “某框架支持某能力”并不意味着当前项目已经实现此能力；每次变更都需要测试。
3. 秘密时间锁与媒体访问策略是本产品的业务安全设计，需要后端端到端验证，不是某个编辑器或 S3 插件会自动替你完成。
4. 如果项目未使用某一列技术（例如已有编辑器、队列、云媒体服务），优先做适配/对比而不是机械安装。

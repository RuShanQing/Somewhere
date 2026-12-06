# 04a: 异步协作全事件站内通知中心与受限通知延迟防侧信道

**What to build:** 按 `U-19` 补齐平台异步协作事件的中性站内通知与防侧信道派发能力：扩展 `NotificationKind` 与 `NotificationTargetType`，新增 `notifications.deliver_after` 延迟释放字段；为共途邀请收到、邀请回应（接受/拒绝）、源故事失效取消（撤回与下架统一中性文案）、单方信友请求、书房邀请、单方合册确认失效、双城日记生成与举报裁决完毕接入幂等异步通知；同时将发件人的 `POSTCARD_RESTRICTED` 通知改造为随机延迟窗口后脱敏派发（严禁携带 `postcardId`、送达时间或收件人标识），防止发件人结合双城日记隐藏时间反推举报人。

**Blocked by:** 03b: 共途邀请三类异步边界收口（封锁、限制单、源故事失效）

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-19`、`U-11`、`U-17`、`U-20`、`A-03`）、`specs/13-notifications.md`
- [x] 数据模型与迁移：仅通过增量迁移为 `NotificationKind` 补齐 `PASSAGE_INVITATION_RECEIVED`、`PASSAGE_INVITATION_RESPONDED`、`INVITATION_CANCELLED_SOURCE_INVALID`、`PENPAL_CONSENT_REQUESTED`、`SHARED_SPACE_INVITED`、`VOLUME_SEAL_INVALIDATED`、`DIARY_PAGE_CREATED`、`REPORT_RESOLVED`，为 `NotificationTargetType` 补齐 `PASSAGE`、`INVITATION`、`PENPAL`、`SHARED_SPACE`、`ANNUAL_VOLUME`、`DIARY`、`REPORT`（含已有 `SYSTEM`）；`notifications` 新增可空 `deliver_after TIMESTAMPTZ(3)` 及索引；`pnpm verify:migrations` 重放通过
- [x] 延迟派发与防侧信道：`GET /api/v1/notifications` 与 `GET /api/v1/notifications/unread-count` 强制过滤 `deliver_after IS NULL OR deliver_after <= NOW()`；`POSTCARD_RESTRICTED` 由服务端写入随机延迟 `deliverAfter` 且 `targetType = SYSTEM`、禁止携带 `postcardId`、送达时间或收件人标识
- [x] 全事件幂等接入：通过 `NotificationWriterModule`（唯一约束 `(user_id, kind, event_key)`，best-effort 失败不回滚主业务）接入邀请创建/回应/源故事失效取消（故事撤回与管理员下架产生完全一致的取消通知文案）、信友单方请求、书房邀请、双城日记生成、举报裁决（`REPORT_RESOLVED`），并导出/预留 `VOLUME_SEAL_INVALIDATED` 写入接口供合册与附页解锁调用；严格禁存主题、正文、昵称、城市或邮箱
- [x] 前端适配：更新 `apps/web/src/features/notifications/messages.ts` 与 `apps/web/src/features/notifications/views/NotificationsView.vue` 的中性文案映射与安全路由跳转；`1440×900` 与 `390×844` 键盘可达、无横向溢出
- [x] OpenAPI 与客户端类型同步；`VERIFY_TASK=PASS3-04A E2E_TASK=PASS3-04A E2E_API_PORT=4321 E2E_WEB_PORT=5293 pnpm verify` 11/11 PASS、`pnpm check:test-focus` 通过且实测构建体积在预算内（entry 136.7 / JS 854.9 / CSS 118.7 KB，未放宽）

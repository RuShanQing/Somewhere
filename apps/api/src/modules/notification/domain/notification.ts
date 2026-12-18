/**
 * 站内通知的纯领域规则。
 *
 * 所有通知都不保存、不返回正文、昵称、城市、寄件人、邮箱或会话值：
 * - `POSTCARD_DELIVERED` 指向明信片 ID；
 * - `STORY_REVIEW_DECIDED` 指向故事 ID；
 * - `ACCOUNT_SECURITY` 只指向本人用户 ID，说明账号在别处登录；
 * - `POSTCARD_RESTRICTED` 是脱敏合规提示：targetType=SYSTEM、targetId 为随机 UUID，
 *   经随机延迟窗口释放，严禁携带明信片 ID、送达时间或收件人标识（U-19 防侧信道）；
 * - 协作事件（邀请 / 信友 / 书房 / 年册 / 日记 / 举报）只存枚举与最小资源索引。
 * 本文件不依赖 NestJS / Prisma / 数据库。
 */

export const NOTIFICATION_KINDS = [
  'POSTCARD_DELIVERED',
  'STORY_REVIEW_DECIDED',
  'ACCOUNT_SECURITY',
  'POSTCARD_RESTRICTED',
  'PASSAGE_INVITATION_RECEIVED',
  'PASSAGE_INVITATION_RESPONDED',
  'INVITATION_CANCELLED_SOURCE_INVALID',
  'PENPAL_CONSENT_REQUESTED',
  'SHARED_SPACE_INVITED',
  'VOLUME_SEAL_INVALIDATED',
  'DIARY_PAGE_CREATED',
  'REPORT_RESOLVED',
  'NOTEBOOK_SURPRISE_UNLOCKED',
] as const;
export const NOTIFICATION_TARGET_TYPES = [
  'POSTCARD',
  'STORY',
  'ACCOUNT',
  'SYSTEM',
  'PASSAGE',
  'INVITATION',
  'PENPAL',
  'SHARED_SPACE',
  'ANNUAL_VOLUME',
  'DIARY',
  'REPORT',
  'NOTEBOOK_ENTRY',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export type NotificationTargetType = (typeof NOTIFICATION_TARGET_TYPES)[number];

/** 扫描窗口：每次 Worker 扫描都重看最近 7 天的已送达记录，重复项由唯一键去重。 */
export const DELIVERY_NOTIFICATION_WINDOW_DAYS = 7;
/** 审核结论同样按 7 天窗口对账，超过窗口的停机不再补发。 */
export const STORY_REVIEW_NOTIFICATION_WINDOW_DAYS = 7;
export const NOTIFICATION_EVENT_KEY_MAX_LENGTH = 120;
export const POSTCARD_DELIVERED_EVENT_PREFIX = 'postcard_delivered';
export const STORY_REVIEW_DECIDED_EVENT_PREFIX = 'story_review_decided';
/** 账号安全通知不补发：只由真实的会话轮换事件触发。 */
export const ACCOUNT_SECURITY_EVENT_PREFIX = 'account_security:session_replaced';
/** 安全处置通知同样不补发：一次处置只通知一次。 */
export const POSTCARD_RESTRICTED_EVENT_PREFIX = 'postcard_restricted';
/** 隐藏附页到期中性唤醒：每个附页仅唤醒接收方一次。 */
export const NOTEBOOK_SURPRISE_UNLOCKED_EVENT_PREFIX = 'notebook_surprise_unlocked';

export const NOTIFICATION_PAGE_DEFAULT = 20;
export const NOTIFICATION_PAGE_MAX = 50;
export const NOTIFICATION_CURSOR_ERROR = 'cursor:invalid';

export function isNotificationKind(value: string): value is NotificationKind {
  return (NOTIFICATION_KINDS as readonly string[]).includes(value);
}

/** 同一封明信片只产生一条送达通知；唯一键是 (user_id, kind, event_key)。 */
export function postcardDeliveredEventKey(postcardId: string): string {
  return `${POSTCARD_DELIVERED_EVENT_PREFIX}:${postcardId}`;
}

/** 一次审核动作只产生一条结论通知；动作 ID 同时保证补发幂等。 */
export function storyReviewDecidedEventKey(reviewActionId: string): string {
  return `${STORY_REVIEW_DECIDED_EVENT_PREFIX}:${reviewActionId}`;
}

/** 一次「登录顶替旧会话」只产生一条通知；键里只有新会话 ID，不含会话值。 */
export function accountSecuritySessionReplacedEventKey(sessionId: string): string {
  return `${ACCOUNT_SECURITY_EVENT_PREFIX}:${sessionId}`;
}

/** 一张明信片被安全处置只产生一条通知；键里只有明信片 ID，仅作库内去重，API 永不返回。 */
export function postcardRestrictedEventKey(postcardId: string): string {
  return `${POSTCARD_RESTRICTED_EVENT_PREFIX}:${postcardId}`;
}

/** 一封共途邀请只产生一条「收到邀请」通知。 */
export function passageInvitationReceivedEventKey(invitationId: string): string {
  return `passage_inv_recv:${invitationId}`;
}

/** 一封邀请的回应（接受或拒绝）只通知发起人一次。 */
export function passageInvitationRespondedEventKey(invitationId: string): string {
  return `passage_inv_resp:${invitationId}`;
}

/** 源故事撤回与管理员下架共用同一取消通知类型与文案，不区分来源。 */
export function invitationCancelledSourceEventKey(invitationId: string): string {
  return `inv_cancel_source:${invitationId}`;
}

/** 单方信友请求：键含本次生效时间，撤销后重新同意视为新请求。 */
export function penpalConsentRequestedEventKey(
  requesterId: string,
  receiverId: string,
  consentedAtMs: number,
): string {
  return `penpal_req:${requesterId}:${receiverId}:${consentedAtMs}`;
}

/** 一封书房邀请只产生一条通知。 */
export function sharedSpaceInvitedEventKey(invitationId: string): string {
  return `shared_space_inv:${invitationId}`;
}

/**
 * 单方合册确认失效：invalidationKey 用新 manifestHash 的短前缀（16 位十六进制），
 * 保证 eventKey 总长不超过 120 列宽；同一版本对同一成员只提醒一次。
 */
export function volumeSealInvalidatedEventKey(
  volumeId: string,
  userId: string,
  invalidationKey: string,
): string {
  return `vol_seal_inv:${volumeId}:${userId}:${invalidationKey}`;
}

/** 一页双城日记对每位参与者只产生一条通知。 */
export function diaryPageCreatedEventKey(diaryPageId: string, userId: string): string {
  return `diary_created:${diaryPageId}:${userId}`;
}

/** 一次举报裁决只向举报人回传一次结果。 */
export function reportResolvedEventKey(reportId: string): string {
  return `report_resolved:${reportId}`;
}

/** 隐藏附页到点唤醒只向接收成员写入一次中性提醒，不含载荷或文件名。 */
export function notebookSurpriseUnlockedEventKey(surpriseId: string): string {
  return `${NOTEBOOK_SURPRISE_UNLOCKED_EVENT_PREFIX}:${surpriseId}`;
}

/**
 * POSTCARD_RESTRICTED 的随机延迟释放时间（U-19 防侧信道）：
 * 在 [minDelayMs, maxDelayMs] 窗口内均匀取样，调用方同时把它写入 createdAt，
 * 避免 createdAt 暴露裁决瞬时时间。
 */
export function computePostcardRestrictedDeliverAfter(
  now: Date,
  minDelayMs: number,
  maxDelayMs: number,
  random: () => number = Math.random,
): Date {
  if (minDelayMs < 0 || maxDelayMs < minDelayMs) {
    throw new Error('invalid postcard restricted notice delay window');
  }
  const sample = Math.min(Math.max(random(), 0), 1);
  const delay = minDelayMs + sample * (maxDelayMs - minDelayMs);
  return new Date(now.getTime() + delay);
}

export function storyReviewNotificationWindow(
  now: Date,
  days = STORY_REVIEW_NOTIFICATION_WINDOW_DAYS,
): DeliveryNotificationWindow {
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return { from, to: now };
}

export interface DeliveryNotificationWindow {
  from: Date;
  to: Date;
}

export function deliveryNotificationWindow(
  now: Date,
  days = DELIVERY_NOTIFICATION_WINDOW_DAYS,
): DeliveryNotificationWindow {
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return { from, to: now };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface NotificationCursor {
  at: Date;
  id: string;
}

export function encodeNotificationCursor(cursor: NotificationCursor): string {
  return Buffer.from(`${cursor.at.toISOString()}|${cursor.id}`, 'utf8').toString('base64url');
}

/** 非法游标返回 null，由服务层统一转成 422，不把解析异常暴露给调用方。 */
export function decodeNotificationCursor(
  raw: string | undefined,
): NotificationCursor | null {
  if (!raw) {
    return null;
  }
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const separator = decoded.lastIndexOf('|');
    if (separator <= 0) {
      return null;
    }
    const at = new Date(decoded.slice(0, separator));
    const id = decoded.slice(separator + 1);
    if (Number.isNaN(at.getTime()) || !UUID_PATTERN.test(id)) {
      return null;
    }
    return { at, id };
  } catch {
    return null;
  }
}

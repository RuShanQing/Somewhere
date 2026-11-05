/**
 * 站内通知的纯领域规则。
 *
 * 四种通知都不保存、不返回正文、昵称、城市、寄件人、邮箱或会话值：
 * - `POSTCARD_DELIVERED` 指向明信片 ID；
 * - `STORY_REVIEW_DECIDED` 指向故事 ID；
 * - `ACCOUNT_SECURITY` 只指向本人用户 ID，说明账号在别处登录；
 * - `POSTCARD_RESTRICTED` 指向被安全处置的明信片 ID，只通知收件双方，不说明举报人。
 * 本文件不依赖 NestJS / Prisma / 数据库。
 */

export const NOTIFICATION_KINDS = [
  'POSTCARD_DELIVERED',
  'STORY_REVIEW_DECIDED',
  'ACCOUNT_SECURITY',
  'POSTCARD_RESTRICTED',
] as const;
export const NOTIFICATION_TARGET_TYPES = ['POSTCARD', 'STORY', 'ACCOUNT'] as const;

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

/** 一张明信片被安全处置只产生一条通知；键里只有明信片 ID。 */
export function postcardRestrictedEventKey(postcardId: string): string {
  return `${POSTCARD_RESTRICTED_EVENT_PREFIX}:${postcardId}`;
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

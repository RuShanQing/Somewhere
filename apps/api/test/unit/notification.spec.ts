import { describe, expect, it } from 'vitest';
import {
  DELIVERY_NOTIFICATION_WINDOW_DAYS,
  NOTIFICATION_EVENT_KEY_MAX_LENGTH,
  NOTIFICATION_PAGE_DEFAULT,
  NOTIFICATION_PAGE_MAX,
  decodeNotificationCursor,
  deliveryNotificationWindow,
  encodeNotificationCursor,
  isNotificationKind,
  postcardDeliveredEventKey,
} from '../../src/modules/notification/domain/notification';

describe('通知纯函数', () => {
  it('event key 由固定前缀与明信片 ID 组成，长度不超过列宽', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(postcardDeliveredEventKey(id)).toBe(`postcard_delivered:${id}`);
    expect(postcardDeliveredEventKey(id)).toBe(postcardDeliveredEventKey(id));
    expect(eventKeyLength(id)).toBeLessThanOrEqual(NOTIFICATION_EVENT_KEY_MAX_LENGTH);
  });

  it('扫描窗口为最近 7 天，结束时点等于传入时间', () => {
    const now = new Date('2026-11-01T10:00:00.000Z');
    const window = deliveryNotificationWindow(now);
    expect(window.to).toEqual(now);
    expect(window.from.toISOString()).toBe('2026-10-25T10:00:00.000Z');
    expect(
      (window.to.getTime() - window.from.getTime()) / (24 * 60 * 60 * 1000),
    ).toBe(DELIVERY_NOTIFICATION_WINDOW_DAYS);
  });

  it('游标编码可往返；非法游标返回 null 而不是抛错', () => {
    const at = new Date('2026-11-01T09:30:00.000Z');
    const id = '22222222-2222-4222-8222-222222222222';
    const encoded = encodeNotificationCursor({ at, id });
    expect(encoded).not.toContain('|');
    expect(decodeNotificationCursor(encoded)).toEqual({ at: new Date(at), id });

    expect(decodeNotificationCursor(undefined)).toBeNull();
    expect(decodeNotificationCursor('')).toBeNull();
    expect(decodeNotificationCursor('not-a-cursor')).toBeNull();
    expect(decodeNotificationCursor(Buffer.from('2026-11-01|bad-id').toString('base64url'))).toBeNull();
  });

  it('只接受已知通知类型；分页边界固定在 1–50，默认 20', () => {
    expect(isNotificationKind('POSTCARD_DELIVERED')).toBe(true);
    expect(isNotificationKind('STORY_REVIEW_DECIDED')).toBe(true);
    expect(isNotificationKind('ACCOUNT_SECURITY')).toBe(true);
    expect(isNotificationKind('ACCOUNT_SECURITY_UNKNOWN')).toBe(false);
    expect(NOTIFICATION_PAGE_DEFAULT).toBe(20);
    expect(NOTIFICATION_PAGE_MAX).toBe(50);
  });
});

function eventKeyLength(postcardId: string): number {
  return Array.from(postcardDeliveredEventKey(postcardId)).length;
}

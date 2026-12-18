import { describe, expect, it } from 'vitest';
import {
  DELIVERY_NOTIFICATION_WINDOW_DAYS,
  NOTIFICATION_EVENT_KEY_MAX_LENGTH,
  NOTIFICATION_KINDS,
  NOTIFICATION_PAGE_DEFAULT,
  NOTIFICATION_PAGE_MAX,
  NOTIFICATION_TARGET_TYPES,
  computePostcardRestrictedDeliverAfter,
  decodeNotificationCursor,
  deliveryNotificationWindow,
  diaryPageCreatedEventKey,
  encodeNotificationCursor,
  invitationCancelledSourceEventKey,
  isNotificationKind,
  notebookSurpriseUnlockedEventKey,
  passageInvitationReceivedEventKey,
  passageInvitationRespondedEventKey,
  penpalConsentRequestedEventKey,
  postcardDeliveredEventKey,
  postcardRestrictedEventKey,
  reportResolvedEventKey,
  sharedSpaceInvitedEventKey,
  volumeSealInvalidatedEventKey,
} from '../../src/modules/notification/domain/notification';

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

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

  it('枚举与 Prisma 完全一致：13 种通知类型、12 种目标类型', () => {
    expect([...NOTIFICATION_KINDS]).toEqual([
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
    ]);
    expect([...NOTIFICATION_TARGET_TYPES]).toEqual([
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
    ]);
    for (const kind of NOTIFICATION_KINDS) {
      expect(isNotificationKind(kind)).toBe(true);
    }
  });

  it('全部事件键稳定幂等且不超过 120 列宽', () => {
    const cases: Array<[string, string]> = [
      [postcardRestrictedEventKey(ID_A), `postcard_restricted:${ID_A}`],
      [passageInvitationReceivedEventKey(ID_A), `passage_inv_recv:${ID_A}`],
      [passageInvitationRespondedEventKey(ID_A), `passage_inv_resp:${ID_A}`],
      [invitationCancelledSourceEventKey(ID_A), `inv_cancel_source:${ID_A}`],
      [
        penpalConsentRequestedEventKey(ID_A, ID_B, 1764900000000),
        `penpal_req:${ID_A}:${ID_B}:1764900000000`,
      ],
      [sharedSpaceInvitedEventKey(ID_A), `shared_space_inv:${ID_A}`],
      [
        volumeSealInvalidatedEventKey(ID_A, ID_B, '0123456789abcdef'),
        `vol_seal_inv:${ID_A}:${ID_B}:0123456789abcdef`,
      ],
      [diaryPageCreatedEventKey(ID_A, ID_B), `diary_created:${ID_A}:${ID_B}`],
      [reportResolvedEventKey(ID_A), `report_resolved:${ID_A}`],
      [notebookSurpriseUnlockedEventKey(ID_A), `notebook_surprise_unlocked:${ID_A}`],
    ];
    for (const [key, expected] of cases) {
      expect(key).toBe(expected);
      expect(Array.from(key).length).toBeLessThanOrEqual(NOTIFICATION_EVENT_KEY_MAX_LENGTH);
    }
    // 不同参与者 / 不同版本的键互不相同，保证幂等粒度正确。
    expect(diaryPageCreatedEventKey(ID_A, ID_B)).not.toBe(diaryPageCreatedEventKey(ID_A, ID_A));
    expect(volumeSealInvalidatedEventKey(ID_A, ID_B, 'aaaaaaaaaaaaaaaa')).not.toBe(
      volumeSealInvalidatedEventKey(ID_A, ID_B, 'bbbbbbbbbbbbbbbb'),
    );
    expect(penpalConsentRequestedEventKey(ID_A, ID_B, 1)).not.toBe(
      penpalConsentRequestedEventKey(ID_A, ID_B, 2),
    );
  });

  it('受限通知随机延迟落在 [min, max] 窗口内，边界可精确复现', () => {
    const now = new Date('2026-12-05T10:00:00.000Z');
    const min = 30 * 60 * 1000;
    const max = 6 * 60 * 60 * 1000;

    expect(computePostcardRestrictedDeliverAfter(now, min, max, () => 0)).toEqual(
      new Date(now.getTime() + min),
    );
    expect(computePostcardRestrictedDeliverAfter(now, min, max, () => 1)).toEqual(
      new Date(now.getTime() + max),
    );
    const mid = computePostcardRestrictedDeliverAfter(now, min, max, () => 0.5);
    expect(mid.getTime()).toBe(now.getTime() + (min + max) / 2);

    for (const sample of [0.01, 0.2, 0.7, 0.99]) {
      const at = computePostcardRestrictedDeliverAfter(now, min, max, () => sample);
      expect(at.getTime()).toBeGreaterThanOrEqual(now.getTime() + min);
      expect(at.getTime()).toBeLessThanOrEqual(now.getTime() + max);
    }

    // 0/0 窗口（测试配置）立即释放；越界随机数被夹取到窗口内。
    expect(computePostcardRestrictedDeliverAfter(now, 0, 0)).toEqual(now);
    expect(computePostcardRestrictedDeliverAfter(now, min, max, () => -1)).toEqual(
      new Date(now.getTime() + min),
    );
    expect(computePostcardRestrictedDeliverAfter(now, min, max, () => 2)).toEqual(
      new Date(now.getTime() + max),
    );
    expect(() => computePostcardRestrictedDeliverAfter(now, -1, max)).toThrow();
    expect(() => computePostcardRestrictedDeliverAfter(now, max, min)).toThrow();
  });
});

function eventKeyLength(postcardId: string): number {
  return Array.from(postcardDeliveredEventKey(postcardId)).length;
}

import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_RESTRICTION_TYPES,
  RESTRICTION_REASON_CODES,
  isRestrictionActive,
  issueWindowError,
  liftBlockReason,
  shouldInvalidateInvitationsOnIssue,
  type RestrictionWindow,
} from '../../src/modules/admin/domain/account-restriction';

const NOW = new Date('2026-12-04T12:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;

function window(overrides: Partial<RestrictionWindow> = {}): RestrictionWindow {
  return {
    startsAt: new Date(NOW.getTime() - HOUR_MS),
    expiresAt: null,
    liftedAt: null,
    ...overrides,
  };
}

describe('限制单有效窗口', () => {
  it('已生效、未解除、未到期为有效', () => {
    expect(isRestrictionActive(window(), NOW)).toBe(true);
    expect(
      isRestrictionActive(window({ expiresAt: new Date(NOW.getTime() + HOUR_MS) }), NOW),
    ).toBe(true);
  });

  it('到期即自动失效（expiresAt <= now），无需后台任务', () => {
    expect(isRestrictionActive(window({ expiresAt: NOW }), NOW)).toBe(false);
    expect(
      isRestrictionActive(window({ expiresAt: new Date(NOW.getTime() - 1) }), NOW),
    ).toBe(false);
  });

  it('未生效与已解除都无效', () => {
    expect(
      isRestrictionActive(window({ startsAt: new Date(NOW.getTime() + 1) }), NOW),
    ).toBe(false);
    expect(isRestrictionActive(window({ liftedAt: NOW }), NOW)).toBe(false);
  });

  it('startsAt 恰好等于 now 视为已生效（闭区间起点）', () => {
    expect(isRestrictionActive(window({ startsAt: NOW }), NOW)).toBe(true);
  });
});

describe('签发窗口校验', () => {
  it('长期有效（expiresAt = null）合法', () => {
    expect(issueWindowError(NOW, null)).toBeNull();
  });

  it('到期必须晚于生效', () => {
    expect(issueWindowError(NOW, new Date(NOW.getTime() + HOUR_MS))).toBeNull();
    expect(issueWindowError(NOW, NOW)).toBe('expiresAt:beforeStart');
    expect(issueWindowError(NOW, new Date(NOW.getTime() - 1))).toBe('expiresAt:beforeStart');
  });

  it('非法日期给出字段错误码', () => {
    expect(issueWindowError(new Date('invalid'), null)).toBe('startsAt:invalid');
    expect(issueWindowError(NOW, new Date('invalid'))).toBe('expiresAt:invalid');
  });
});

describe('正交类型与原因码白名单', () => {
  it('三种能力类型互相独立，可叠加', () => {
    expect(ACCOUNT_RESTRICTION_TYPES).toEqual([
      'POSTING_RESTRICTED',
      'INVITE_RESTRICTED',
      'LOGIN_SUSPENDED',
    ]);
    const active = [
      { type: 'POSTING_RESTRICTED', ...window() },
      { type: 'INVITE_RESTRICTED', ...window() },
    ];
    expect(active.filter((order) => isRestrictionActive(order, NOW))).toHaveLength(2);
  });

  it('原因码限定白名单', () => {
    expect(RESTRICTION_REASON_CODES).toEqual(['SPAM', 'HARASSMENT', 'PRIVACY', 'ILLEGAL', 'OTHER']);
  });
});

describe('签发即生效才作废待回应邀请', () => {
  it('POSTING_RESTRICTED 不作废邀请', () => {
    expect(
      shouldInvalidateInvitationsOnIssue('POSTING_RESTRICTED', { startsAt: NOW, expiresAt: null }, NOW),
    ).toBe(false);
  });

  it('INVITE_RESTRICTED / LOGIN_SUSPENDED 立即生效时作废', () => {
    for (const type of ['INVITE_RESTRICTED', 'LOGIN_SUSPENDED'] as const) {
      expect(shouldInvalidateInvitationsOnIssue(type, { startsAt: NOW, expiresAt: null }, NOW)).toBe(true);
    }
  });

  it('未来生效或已过期的限制单不提前清退', () => {
    expect(
      shouldInvalidateInvitationsOnIssue(
        'INVITE_RESTRICTED',
        { startsAt: new Date(NOW.getTime() + HOUR_MS), expiresAt: null },
        NOW,
      ),
    ).toBe(false);
    expect(
      shouldInvalidateInvitationsOnIssue(
        'LOGIN_SUSPENDED',
        { startsAt: new Date(NOW.getTime() - HOUR_MS), expiresAt: NOW },
        NOW,
      ),
    ).toBe(false);
  });
});

describe('提前解除冲突判定', () => {
  it('有效限制单可解除', () => {
    expect(liftBlockReason(window(), NOW)).toBeNull();
  });

  it('不存在 → NOT_FOUND；已解除 → ALREADY_LIFTED', () => {
    expect(liftBlockReason(null, NOW)).toBe('NOT_FOUND');
    expect(liftBlockReason(window({ liftedAt: NOW }), NOW)).toBe('ALREADY_LIFTED');
  });

  it('已到期或未生效 → NOT_ACTIVE', () => {
    expect(liftBlockReason(window({ expiresAt: NOW }), NOW)).toBe('NOT_ACTIVE');
    expect(
      liftBlockReason(window({ startsAt: new Date(NOW.getTime() + HOUR_MS) }), NOW),
    ).toBe('NOT_ACTIVE');
  });
});
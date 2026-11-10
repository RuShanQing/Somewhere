import { describe, expect, it } from 'vitest';
import {
  ARCHIVE_MAX_RANGE_MS,
  decodeArchiveCursor,
  encodeArchiveCursor,
  validateArchiveRange,
} from '../../src/modules/postcard/domain/archive';

const AT = new Date('2026-11-09T12:00:00.000Z');
const ID = '00000000-0000-4000-8000-000000000001';

describe('邮局通信档案 · 游标', () => {
  it('编码后可原样解出方向、时间与 ID', () => {
    const raw = encodeArchiveCursor({ direction: 'received', at: AT, id: ID });
    expect(raw).not.toContain('|');

    const decoded = decodeArchiveCursor(raw);
    expect(decoded?.direction).toBe('received');
    expect(decoded?.at.toISOString()).toBe(AT.toISOString());
    expect(decoded?.id).toBe(ID);
  });

  it('拒绝空、乱码、缺段、非法时间、非法 ID 与未知方向', () => {
    expect(decodeArchiveCursor(undefined)).toBeNull();
    expect(decodeArchiveCursor('')).toBeNull();
    expect(decodeArchiveCursor('%%%')).toBeNull();
    expect(decodeArchiveCursor(Buffer.from('received|not-a-date|' + ID).toString('base64url'))).toBeNull();
    expect(decodeArchiveCursor(Buffer.from(`received|${AT.toISOString()}|not-a-uuid`).toString('base64url'))).toBeNull();
    expect(decodeArchiveCursor(Buffer.from(`unknown|${AT.toISOString()}|${ID}`).toString('base64url'))).toBeNull();
    expect(decodeArchiveCursor(Buffer.from(`received|${AT.toISOString()}`).toString('base64url'))).toBeNull();
  });
});

describe('邮局通信档案 · 时间区间', () => {
  it('接受一个自然月', () => {
    expect(
      validateArchiveRange('2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
    ).toBeNull();
  });

  it('拒绝非法时间、空区间与超过 32 天的区间', () => {
    expect(validateArchiveRange('not-a-date', '2026-12-01T00:00:00.000Z')).toBe(
      'from:invalid',
    );
    expect(validateArchiveRange('2026-11-01T00:00:00.000Z', 'nope')).toBe('to:invalid');
    expect(
      validateArchiveRange('2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z'),
    ).toBe('range:invalid');
    const tooWide = new Date(
      new Date('2026-11-01T00:00:00.000Z').getTime() + ARCHIVE_MAX_RANGE_MS + 1,
    );
    expect(
      validateArchiveRange('2026-11-01T00:00:00.000Z', tooWide.toISOString()),
    ).toBe('range:too_wide');
  });
});

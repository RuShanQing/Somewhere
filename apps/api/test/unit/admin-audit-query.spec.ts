import { describe, expect, it } from 'vitest';
import {
  AUDIT_CURSOR_ERROR,
  AUDIT_PAGE_DEFAULT,
  AUDIT_PAGE_MAX,
  AUDIT_WINDOW_ERROR,
  auditWindowError,
  decodeAuditCursor,
  encodeAuditCursor,
} from '../../src/modules/admin-audit/domain/audit-query';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('审计检索域规则（ROLES-P0-12 / A-05）', () => {
  it('分页常量：默认 20，上限 50', () => {
    expect(AUDIT_PAGE_DEFAULT).toBe(20);
    expect(AUDIT_PAGE_MAX).toBe(50);
  });

  it('时间窗：from > to 返回错误码；相等或单侧开放合法', () => {
    const from = new Date('2026-12-09T10:00:00.000Z');
    const to = new Date('2026-12-09T09:00:00.000Z');
    expect(auditWindowError(from, to)).toBe(AUDIT_WINDOW_ERROR);
    expect(auditWindowError(to, from)).toBeNull();
    expect(auditWindowError(from, from)).toBeNull();
    expect(auditWindowError(from, null)).toBeNull();
    expect(auditWindowError(null, to)).toBeNull();
    expect(auditWindowError(null, null)).toBeNull();
  });

  it('isISO8601 放行但 new Date() 无法解析的字符串返回格式错误码，不落 Prisma', () => {
    for (const raw of ['20261209', '20261209T080000Z', '2026-12-09T08:00:00,123Z']) {
      const invalid = new Date(raw);
      expect(Number.isNaN(invalid.getTime())).toBe(true);
      expect(auditWindowError(invalid, null)).toBe('from:format');
      expect(auditWindowError(null, invalid)).toBe('to:format');
    }
    expect(auditWindowError(new Date('20261209'), new Date('20261210'))).toBe('from:format');
  });

  it('游标编解码往返保持 (createdAt, id)', () => {
    const cursor = { at: new Date('2026-12-09T08:30:00.123Z'), id: UUID };
    const encoded = encodeAuditCursor(cursor);
    const decoded = decodeAuditCursor(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.at.toISOString()).toBe(cursor.at.toISOString());
    expect(decoded!.id).toBe(UUID);
  });

  it('非法游标一律返回 null，不抛异常', () => {
    expect(decodeAuditCursor(undefined)).toBeNull();
    expect(decodeAuditCursor('')).toBeNull();
    expect(decodeAuditCursor('not-base64')).toBeNull();
    expect(decodeAuditCursor(Buffer.from('no-separator').toString('base64url'))).toBeNull();
    expect(
      decodeAuditCursor(Buffer.from(`not-a-date|${UUID}`).toString('base64url')),
    ).toBeNull();
    expect(
      decodeAuditCursor(
        Buffer.from('2026-12-09T08:30:00.000Z|not-a-uuid').toString('base64url'),
      ),
    ).toBeNull();
    expect(AUDIT_CURSOR_ERROR).toBe('cursor:invalid');
  });
});
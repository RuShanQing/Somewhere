import { describe, expect, it } from 'vitest';
import {
  decodeLiteratureCursor,
  encodeLiteratureCursor,
} from '../../src/modules/literature/domain/literature-cursor';
import {
  activePublicGrantFilter,
  isGrantActive,
  isSafeMarkdownBody,
} from '../../src/modules/literature/domain/literature-visibility';

const VERSION_ID = '3fba1c0f-6a3e-4a0f-9f3d-0f3d7f2f9a11';

describe('文学公开游标与可见性', () => {
  it('游标可往返且拒绝非法输入', () => {
    const at = new Date('2026-11-10T00:00:00.000Z');
    const encoded = encodeLiteratureCursor({ at, versionId: VERSION_ID });
    expect(decodeLiteratureCursor(encoded)).toEqual({ at, versionId: VERSION_ID });

    expect(decodeLiteratureCursor('')).toBeNull();
    expect(decodeLiteratureCursor('not-a-cursor')).toBeNull();
    expect(
      decodeLiteratureCursor(Buffer.from('2026-11-10|not-a-uuid', 'utf8').toString('base64url')),
    ).toBeNull();
  });

  it('公开资格只认未撤销且未过期', () => {
    const now = new Date('2026-11-10T00:00:00.000Z');

    expect(isGrantActive({ revokedAt: null, expiresAt: null }, now)).toBe(true);
    expect(
      isGrantActive({ revokedAt: null, expiresAt: new Date('2026-11-11T00:00:00.000Z') }, now),
    ).toBe(true);
    expect(
      isGrantActive({ revokedAt: null, expiresAt: new Date('2026-11-09T00:00:00.000Z') }, now),
    ).toBe(false);
    expect(
      isGrantActive({ revokedAt: new Date('2026-11-09T00:00:00.000Z'), expiresAt: null }, now),
    ).toBe(false);
  });

  it('公开资格过滤器同时表达未撤销与未过期', () => {
    const now = new Date('2026-11-10T00:00:00.000Z');
    expect(activePublicGrantFilter(now)).toEqual({
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    });
  });

  it('正文安全兜底拒绝原始 HTML，但允许普通小于号', () => {
    expect(isSafeMarkdownBody('窗边的灯。\n\n## 小标题')).toBe(true);
    expect(isSafeMarkdownBody('三点 < 四点。')).toBe(true);
    expect(isSafeMarkdownBody('<script>alert(1)</script>')).toBe(false);
    expect(isSafeMarkdownBody('<img src=x onerror=alert(1)>')).toBe(false);
  });
});

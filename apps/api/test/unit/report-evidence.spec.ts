import { describe, expect, it } from 'vitest';
import { postcardRestrictedEventKey } from '../../src/modules/notification/domain/notification';
import {
  evidenceExcerpt,
  evidenceExpiresAt,
  evidenceReadable,
  isEvidenceExpired,
  parsePostcardEvidenceMetadata,
  postcardEvidenceMetadata,
  reportActionAllowed,
  reportOpenKey,
  reportResolutionFor,
} from '../../src/modules/safety/domain/report';

describe('私人明信片举报证据', () => {
  it('只保留前 300 个 Unicode 字符，不切断代理对', () => {
    const body = '🌧'.repeat(400);
    const excerpt = evidenceExcerpt(body);

    expect(Array.from(excerpt)).toHaveLength(300);
    expect(excerpt).toBe('🌧'.repeat(300));
  });

  it('短正文原样保留', () => {
    expect(evidenceExcerpt('雨停了')).toBe('雨停了');
  });

  it('证据默认保留 30 天，过期边界为小于等于当前时间', () => {
    const createdAt = new Date('2026-11-05T00:00:00.000Z');
    const expiresAt = evidenceExpiresAt(createdAt);

    expect(expiresAt.toISOString()).toBe('2026-12-05T00:00:00.000Z');
    expect(isEvidenceExpired(expiresAt, new Date('2026-12-04T23:59:59.000Z'))).toBe(false);
    expect(isEvidenceExpired(expiresAt, expiresAt)).toBe(true);
    expect(evidenceReadable({ expiresAt }, expiresAt)).toBe(false);
    expect(evidenceReadable(null, createdAt)).toBe(false);
    expect(evidenceReadable({ expiresAt }, createdAt)).toBe(true);
  });

  it('元数据只包含白名单字段，读取时再次过滤', () => {
    const metadata = postcardEvidenceMetadata({
      sentAt: new Date('2026-11-01T00:00:00.000Z'),
      deliveredAt: new Date('2026-11-03T00:00:00.000Z'),
      passageId: 'p-1',
      reporterBlockedSender: true,
    });

    expect(metadata).toEqual({
      sentAt: '2026-11-01T00:00:00.000Z',
      deliveredAt: '2026-11-03T00:00:00.000Z',
      fromPassage: true,
      reporterBlockedSender: true,
    });

    const parsed = parsePostcardEvidenceMetadata({
      ...metadata,
      email: 'leak@example.test',
      senderId: 'x',
    });
    expect(parsed).toEqual(metadata);
    expect(JSON.stringify(parsed)).not.toContain('leak@example.test');

    expect(parsePostcardEvidenceMetadata(null)).toEqual({
      sentAt: '',
      deliveredAt: null,
      fromPassage: false,
      reporterBlockedSender: false,
    });
  });

  it('POSTCARD 的 openKey 长度在上限内', () => {
    const key = reportOpenKey(
      '11111111-1111-4111-8111-111111111111',
      'POSTCARD',
      '22222222-2222-4222-8222-222222222222',
    );
    expect(key.length).toBeLessThanOrEqual(100);
  });

  it('裁决动作必须匹配目标类型', () => {
    expect(reportActionAllowed('STORY', 'DISMISS')).toBe(true);
    expect(reportActionAllowed('STORY', 'REMOVE_STORY')).toBe(true);
    expect(reportActionAllowed('STORY', 'RESTRICT_POSTCARD')).toBe(false);
    expect(reportActionAllowed('POSTCARD', 'DISMISS')).toBe(true);
    expect(reportActionAllowed('POSTCARD', 'RESTRICT_POSTCARD')).toBe(true);
    expect(reportActionAllowed('POSTCARD', 'REMOVE_STORY')).toBe(false);
  });

  it('RESTRICT_POSTCARD 映射到 ACTIONED，并产生唯一事件键', () => {
    expect(reportResolutionFor('RESTRICT_POSTCARD')).toEqual({
      status: 'ACTIONED',
      resolution: 'RESTRICT_POSTCARD',
    });

    const key = postcardRestrictedEventKey('22222222-2222-4222-8222-222222222222');
    expect(key).toBe('postcard_restricted:22222222-2222-4222-8222-222222222222');
    expect(key.length).toBeLessThanOrEqual(120);
  });
});

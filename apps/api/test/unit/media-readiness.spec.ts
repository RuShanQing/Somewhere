import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/app-config';
import {
  COPYRIGHT_NOTICE,
  LOCAL_QUARANTINE_SIGNATURE,
  PRIVATE_MEDIA_KEYS,
  SCAN_DISCLOSURE,
  SENSITIVE_METADATA_KEYS,
  assertNoPrivateKeys,
  auditSummary,
  evaluateMediaTicket,
  readMediaReadinessConfig,
  redactForLog,
  retentionDecision,
  scanUpload,
  stripImageMetadata,
  stripSensitiveMetadata,
  toPublicMediaReference,
  uploadEntryChecklist,
  type MediaTicketRequest,
} from '../../src/common/media-readiness';

const encoder = new TextEncoder();

function ticket(overrides: Partial<MediaTicketRequest> = {}): MediaTicketRequest {
  return {
    now: new Date('2026-11-15T00:00:10.000Z'),
    issuedAt: new Date('2026-11-15T00:00:00.000Z'),
    ttlSeconds: 300,
    isSpaceMember: true,
    secretUnlocked: true,
    entryPublished: true,
    scanVerdict: 'CLEAN',
    ...overrides,
  };
}

/** 最小虚构 JPEG：SOI + APP1(EXIF) + SOS + 图像数据 + EOI，不含真实图片内容。 */
function jpegWithExif(): Uint8Array {
  return Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda,
    0x00, 0x02, 0x01, 0x02, 0x03, 0xff, 0xd9,
  ]);
}

/**
 * 最小虚构 PNG：签名 + IHDR + tEXt(GPS) + eXIf + IDAT + IEND。
 * 只用于验证块级剥离逻辑；CRC 由原块原样搬运，本函数不校验 CRC。
 */
function pngWithMetadata(): Uint8Array {
  const chunk = (type: string, data: Uint8Array): Uint8Array => {
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, data.length, false);
    return new Uint8Array([
      ...length,
      ...encoder.encode(type),
      ...data,
      0, 0, 0, 0,
    ]);
  };
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk('IHDR', Uint8Array.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])),
    ...chunk('tEXt', encoder.encode('GPS 39.9,116.4')),
    ...chunk('eXIf', encoder.encode('Exif\u0000\u0000gps')),
    ...chunk('IDAT', Uint8Array.from([0x78, 0x9c, 0x01])),
    ...chunk('IEND', new Uint8Array(0)),
  ]);
}

function contains(bytes: Uint8Array, needle: string): boolean {
  const target = encoder.encode(needle);
  return Array.from({ length: bytes.length - target.length + 1 }, (_, index) =>
    target.every((value, offset) => bytes[index + offset] === value),
  ).some(Boolean);
}

describe('MEM2-06 · 媒体前置策略（本地可审计替身）', () => {
  it('RED-01 本地虚构隔离样本被病毒扫描替身拦下，带可核对的签名', () => {
    const sample = encoder.encode(`header${LOCAL_QUARANTINE_SIGNATURE}footer`);
    const result = scanUpload(sample);
    expect(result.verdict).toBe('QUARANTINED');
    expect(result.signature).toBe(LOCAL_QUARANTINE_SIGNATURE);
    expect(result.scanner).toBe('LOCAL_AUDIT_STUB');
  });

  it('RED-02 干净样本给出 CLEAN，但声明明确不把它当作生产杀毒能力', () => {
    const result = scanUpload(encoder.encode('ordinary bytes'));
    expect(result.verdict).toBe('CLEAN');
    expect(SCAN_DISCLOSURE).toContain('本地可审计替身');
    expect(SCAN_DISCLOSURE).toContain('不得宣称「无扫描也安全」');
  });

  it('RED-03 空载荷被拒绝，不把「什么都没扫」当作安全', () => {
    expect(scanUpload(new Uint8Array(0)).verdict).toBe('REJECTED');
  });

  it('RED-04 版权提示出现在上传入口清单首项', () => {
    const checklist = uploadEntryChecklist();
    expect(checklist.notice).toBe(COPYRIGHT_NOTICE);
    expect(checklist.items[0]).toBe(COPYRIGHT_NOTICE);
    expect(COPYRIGHT_NOTICE).toContain('有权使用');
  });

  it('RED-05 上传入口清单覆盖扫描、配额与保留期，且不含凭据字段', () => {
    const items = uploadEntryChecklist().items.join('\n');
    expect(items).toContain('扫描');
    expect(items).toContain('暂定未批准');
    expect(items).not.toContain('SECRET');
    expect(items).not.toContain('PASSWORD');
  });

  it('RED-06 未批准时配置保持 OPEN，不写死保留期 / TTL / 上传开关', () => {
    const config = readMediaReadinessConfig({});
    expect(config.retentionDays).toBeNull();
    expect(config.ticketTtlSeconds).toBeNull();
    expect(config.uploadEnabled).toBe(false);
  });

  it('RED-07 注入保留期后可判定过期，但只产出 dry-run 清理计划', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const now = new Date('2026-02-15T00:00:00.000Z');
    const expired = retentionDecision({ now, createdAt, retentionDays: 30 });
    expect(expired.status).toBe('EXPIRED');
    expect(expired.deletePlan).toBe('DRY_RUN_ONLY');
    const retained = retentionDecision({ now, createdAt: new Date(now), retentionDays: 30 });
    expect(retained.status).toBe('RETAINED');
    expect(retentionDecision({ now, createdAt, retentionDays: null }).status).toBe('OPEN');
  });

  it('RED-08 票据 TTL 未批准（OPEN）时不签发任何票据', () => {
    expect(evaluateMediaTicket(ticket({ ttlSeconds: null })).decision).toBe('DENIED_CONFIG_OPEN');
  });

  it('RED-09 仅凭书房成员身份不足以拿到未解锁秘密媒体', () => {
    expect(evaluateMediaTicket(ticket({ secretUnlocked: false })).decision).toBe(
      'DENIED_SECRET_LOCKED',
    );
  });

  it('RED-10 非成员、过期与未 READY 上下文都拿不到票据', () => {
    expect(evaluateMediaTicket(ticket({ isSpaceMember: false })).decision).toBe(
      'DENIED_NOT_MEMBER',
    );
    expect(
      evaluateMediaTicket(ticket({ now: new Date('2026-11-15T01:00:00.000Z') })).decision,
    ).toBe('DENIED_EXPIRED');
    expect(evaluateMediaTicket(ticket({ entryPublished: false })).decision).toBe(
      'DENIED_NOT_READY',
    );
    expect(evaluateMediaTicket(ticket({ scanVerdict: 'QUARANTINED' })).decision).toBe(
      'DENIED_NOT_READY',
    );
  });

  it('RED-11 成员 + 已解锁 + 未过期 + 已 READY 才允许短时票据', () => {
    expect(evaluateMediaTicket(ticket()).decision).toBe('ALLOWED');
  });

  it('RED-12 JPEG APP1/EXIF 段被剥离且图像数据完整保留', () => {
    const result = stripImageMetadata(jpegWithExif());
    expect(result.ok).toBe(true);
    expect(result.removed).toContain('EXIF');
    expect(contains(result.bytes, 'Exif')).toBe(false);
    expect(result.bytes[0]).toBe(0xff);
    expect(result.bytes[1]).toBe(0xd8);
    expect(contains(result.bytes, '\x01\x02\x03')).toBe(true);
  });

  it('RED-13 非 JPEG / PNG 输入明确拒绝处理，不假装已清理元数据', () => {
    const input = encoder.encode('not a jpeg');
    const result = stripImageMetadata(input);
    expect(result.ok).toBe(false);
    expect(result.bytes).toEqual(input);
  });

  it('RED-13b PNG 的 tEXt / eXIf 块被整块剥离，IHDR 与像素数据保持不变', () => {
    const input = pngWithMetadata();
    const result = stripImageMetadata(input);
    expect(result.ok).toBe(true);
    expect(result.removed).toEqual(expect.arrayContaining(['tEXt', 'eXIf']));
    expect(contains(result.bytes, 'GPS 39.9')).toBe(false);
    expect(contains(result.bytes, 'Exif')).toBe(false);
    expect(contains(result.bytes, 'IHDR')).toBe(true);
    expect(contains(result.bytes, 'IDAT')).toBe(true);
    expect(contains(result.bytes, 'IEND')).toBe(true);
    expect(result.bytes.length).toBeLessThan(input.length);
  });

  it('RED-14 GPS / 位置 / 私有 key 等敏感元数据键被清理', () => {
    const cleaned = stripSensitiveMetadata({
      title: '海边',
      gps: { lat: 1, lon: 2 },
      location: '旧地址',
      objectKey: 'private/key',
      nested: { author: '某人', keep: true },
    });
    expect(cleaned.title).toBe('海边');
    expect(cleaned.gps).toBeUndefined();
    expect(cleaned.location).toBeUndefined();
    expect(cleaned.objectKey).toBeUndefined();
    expect((cleaned.nested as Record<string, unknown>).author).toBeUndefined();
    expect((cleaned.nested as Record<string, unknown>).keep).toBe(true);
    expect(SENSITIVE_METADATA_KEYS).toEqual(
      expect.arrayContaining(['gps', 'location', 'objectKey', 'author']),
    );
  });

  it('RED-15 私有 key 不进入编辑器 JSON、日志与推送载荷', () => {
    const reference = toPublicMediaReference({
      mediaId: 'm1',
      state: 'READY',
      objectKey: 'private/2026/a.jpg',
      bucket: 'somewhere-private',
      signedUrl: 'https://example.invalid/signed',
    });
    const serialized = JSON.stringify(reference);
    for (const key of PRIVATE_MEDIA_KEYS) {
      expect(serialized).not.toContain(key);
    }
    expect(reference.mediaId).toBe('m1');
    expect(reference.state).toBe('READY');

    const logPayload = redactForLog({
      requestId: 'req_1',
      media: { objectKey: 'private/2026/a.jpg', bucket: 'b' },
      list: [{ storageKey: 'k', state: 'READY' }],
    });
    const log = JSON.stringify(logPayload);
    expect(log).toContain('req_1');
    expect(log).not.toContain('objectKey');
    expect(log).not.toContain('private/2026/a.jpg');
    expect(assertNoPrivateKeys(reference)).toBe(true);
    expect(assertNoPrivateKeys({ objectKey: 'private/2026/a.jpg' })).toBe(false);
  });

  it('RED-16 审计汇总诚实标注四项策略与「未启用真实上传」', () => {
    const summary = auditSummary() as {
      uploadEnabled: boolean;
      scanner: string;
      policies: string[];
      openDecisions: string[];
    };
    expect(summary.uploadEnabled).toBe(false);
    expect(summary.scanner).toBe('LOCAL_AUDIT_STUB');
    expect(summary.policies).toEqual(
      expect.arrayContaining(['VIRUS_SCAN', 'COPYRIGHT_NOTICE', 'RETENTION', 'METADATA_STRIP']),
    );
    expect(summary.openDecisions).toEqual(
      expect.arrayContaining(['O-04', 'O-05', 'O-08']),
    );
  });

  it('GREEN-17 全局配置默认保持 OPEN，注入后才产生可配置值', () => {
    const env = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://example.invalid/test' };
    const defaults = loadConfig(env);
    expect(defaults.mediaRetentionDays).toBeNull();
    expect(defaults.mediaTicketTtlSeconds).toBeNull();

    const injected = loadConfig({
      ...env,
      MEDIA_RETENTION_DAYS: '14',
      MEDIA_TICKET_TTL_SECONDS: '120',
    });
    expect(injected.mediaRetentionDays).toBe(14);
    expect(injected.mediaTicketTtlSeconds).toBe(120);
  });
});

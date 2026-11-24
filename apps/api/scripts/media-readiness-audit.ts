/**
 * MEM2-06 本地可审计替身：不接生产凭据、不启用真实上传、不安装媒体依赖。
 * 运行（仓库根）：pnpm exec tsx apps/api/scripts/media-readiness-audit.ts
 * 产物：artifacts/verification/MEM2-06/audit/media-readiness.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  COPYRIGHT_NOTICE,
  LOCAL_QUARANTINE_SIGNATURE,
  assertNoPrivateKeys,
  auditSummary,
  evaluateMediaTicket,
  readMediaReadinessConfig,
  scanUpload,
  stripImageMetadata,
  toPublicMediaReference,
  uploadEntryChecklist,
} from '../src/common/media-readiness';

const encoder = new TextEncoder();
const now = new Date('2026-11-15T00:00:10.000Z');
const issuedAt = new Date('2026-11-15T00:00:00.000Z');

const jpegWithExif = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00,
  0x02, 0x01, 0x02, 0x03, 0xff, 0xd9,
]);

const malicious = encoder.encode(`header${LOCAL_QUARANTINE_SIGNATURE}footer`);
const clean = encoder.encode('ordinary bytes');
const stripped = stripImageMetadata(jpegWithExif);
const reference = toPublicMediaReference({
  mediaId: 'audit-1',
  state: 'READY' as const,
  objectKey: 'private/audit/a.jpg',
  bucket: 'private',
});
const config = readMediaReadinessConfig({});

const checks = [
  {
    name: 'VIRUS_SCAN_QUARANTINE',
    passed: scanUpload(malicious).verdict === 'QUARANTINED',
    detail: '虚构隔离样本被本地替身拦下',
  },
  {
    name: 'VIRUS_SCAN_CLEAN',
    passed: scanUpload(clean).verdict === 'CLEAN',
    detail: '普通字节给出 CLEAN，但扫描器仍是 LOCAL_AUDIT_STUB',
  },
  {
    name: 'COPYRIGHT_NOTICE',
    passed: uploadEntryChecklist().items[0] === COPYRIGHT_NOTICE,
    detail: '版权提示位于上传入口清单首项',
  },
  {
    name: 'RETENTION_OPEN',
    passed:
      config.retentionDays === null &&
      config.ticketTtlSeconds === null &&
      config.uploadEnabled === false,
    detail: 'O-04 / O-08 未批准，配置保持 OPEN 且不启用上传',
  },
  {
    name: 'METADATA_STRIP',
    passed: stripped.ok && stripped.removed.includes('EXIF'),
    detail: 'JPEG APP1/EXIF 段被剥离，图像数据保留',
  },
  {
    name: 'PRIVATE_KEY_REDACTION',
    passed: assertNoPrivateKeys(reference) && !JSON.stringify(reference).includes('objectKey'),
    detail: '编辑器 JSON 不含私有对象 key',
  },
  {
    name: 'SHORT_LIVED_TICKET',
    passed:
      evaluateMediaTicket({
        now,
        issuedAt,
        ttlSeconds: 300,
        isSpaceMember: true,
        secretUnlocked: false,
        entryPublished: true,
        scanVerdict: 'CLEAN',
      }).decision === 'DENIED_SECRET_LOCKED',
    detail: '仅凭书房成员身份拿不到未解锁秘密媒体票据',
  },
];

const report = {
  task: 'MEM2-06',
  generatedAt: new Date().toISOString(),
  summary: auditSummary(),
  checks,
  result: checks.every((check) => check.passed) ? 'PASS' : 'FAIL',
};

const outDir = resolve(process.cwd(), 'artifacts/verification/MEM2-06/audit');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'media-readiness.json'), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(
  `[media-readiness] ${checks.filter((check) => check.passed).length}/${checks.length} PASS → ${outDir}/media-readiness.json\n`,
);
if (report.result !== 'PASS') {
  process.exitCode = 1;
}

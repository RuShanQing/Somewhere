import type { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestApp, ensureCitiesSeeded, resetDatabase, startTestApp } from './helpers';

const reportPath = resolve(
  process.cwd(),
  '../../artifacts/verification/MEM2-07/audit/media-orphans.json',
);

interface OrphanReport {
  orphanCount: number;
  reclaimable: string[];
  skippedInFlight: string[];
  skippedTooFresh: string[];
  deleted: string[];
  mode: string;
  open: boolean;
}

/** 自动化断言：脚本从仓库根运行，报告写入 artifacts，默认 dry-run 不删除任何文件。 */
function runAudit(apply: boolean, ageSeconds: string | null): OrphanReport {
  execFileSync(
    'pnpm',
    ['exec', 'tsx', 'apps/api/scripts/media-orphan-audit.ts', ...(apply ? ['--apply'] : [])],
    {
      cwd: resolve(process.cwd(), '../..'),
      env: {
        ...process.env,
        MEDIA_STORAGE_DIR: storage,
        ...(ageSeconds === null
          ? { MEDIA_ORPHAN_MIN_AGE_SECONDS: '' }
          : { MEDIA_ORPHAN_MIN_AGE_SECONDS: ageSeconds }),
      },
      timeout: 60_000,
      stdio: 'pipe',
    },
  );
  return JSON.parse(readFileSync(reportPath, 'utf8')) as OrphanReport;
}

let storage: string;

describe('MEM2-07 · 孤儿资源扫描与安全回收（自动化断言）', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-orphan-'));
    process.env.MEDIA_STORAGE_DIR = storage;
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    prisma = new PrismaClient(
      process.env.DATABASE_URL
        ? { datasources: { db: { url: process.env.DATABASE_URL } } }
        : undefined,
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await closeTestApp(app);
    rmSync(storage, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await resetDatabase(app);
    rmSync(storage, { recursive: true, force: true });
    mkdirSync(storage, { recursive: true });
  });

  async function seed(): Promise<{ known: string; inFlight: string; old: string; fresh: string }> {
    const ownerId = randomUUID();
    await prisma.user.create({
      data: {
        id: ownerId,
        emailNormalized: `orphan.${randomUUID()}@example.test`,
        passwordHash: 'fixture-only',
        nickname: '孤儿夹具',
        adultConfirmedAt: new Date(),
      },
    });
    const known = randomUUID();
    const inFlight = randomUUID();
    const old = randomUUID();
    const fresh = randomUUID();
    await prisma.mediaAsset.create({
      data: {
        id: randomUUID(),
        ownerId,
        kind: 'IMAGE',
        mimeType: 'image/png',
        byteSize: 8,
        state: 'READY',
        scanVerdict: 'CLEAN',
        storageKey: known,
        checksum: 'fixture-checksum',
        readyAt: new Date(),
      },
    });
    await prisma.mediaReservation.create({
      data: {
        requestKey: randomUUID(),
        ownerId,
        storageKey: inFlight,
        bytes: 8,
        state: 'RESERVED',
      },
    });
    for (const name of [known, inFlight, old, fresh]) {
      writeFileSync(join(storage, name), Buffer.from('fixture'));
    }
    const stale = (Date.now() - 120_000) / 1000;
    utimesSync(join(storage, old), stale, stale);
    utimesSync(join(storage, inFlight), stale, stale);
    return { known, inFlight, old, fresh };
  }

  it('AC-07 dry-run 只报告：有效账本、处理中预留与过新文件都不在回收清单', async () => {
    const keys = await seed();
    const report = runAudit(false, '60');
    expect(report.mode).toBe('DRY_RUN_ONLY');
    expect(report.open).toBe(false);
    expect(report.orphanCount).toBe(3);
    expect(report.reclaimable).toEqual([keys.old]);
    expect(report.skippedInFlight).toContain(keys.inFlight);
    expect(report.skippedTooFresh).toContain(keys.fresh);
    expect(report.deleted).toEqual([]);
    expect(existsSync(join(storage, keys.old))).toBe(true);
  });

  it('AC-07 --apply 只回收无引用且达龄的文件，处理中与账本文件保持不动', async () => {
    const keys = await seed();
    const report = runAudit(true, '60');
    expect(report.deleted).toEqual([keys.old]);
    expect(existsSync(join(storage, keys.old))).toBe(false);
    expect(existsSync(join(storage, keys.known))).toBe(true);
    expect(existsSync(join(storage, keys.inFlight))).toBe(true);
    expect(existsSync(join(storage, keys.fresh))).toBe(true);
  });

  it('AC-07 回收年龄未批准（OPEN）时即使显式 --apply 也不删除', async () => {
    const keys = await seed();
    const report = runAudit(true, null);
    expect(report.open).toBe(true);
    expect(report.reclaimable).toEqual([]);
    expect(report.deleted).toEqual([]);
    expect(existsSync(join(storage, keys.old))).toBe(true);
  });
});

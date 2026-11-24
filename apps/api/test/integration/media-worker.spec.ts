import type { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestApp, ensureCitiesSeeded, resetDatabase, startTestApp } from './helpers';

/**
 * 真实进程级验证：spawn 编译后的 Worker 进程（WORKER_RUN_ONCE=1），
 * 观察超时 PENDING 预留是否被释放、处理中 RESERVED 是否被保留。
 * 测试夹具只准备数据库行与本地替身文件，不调用生产 Service 代替用户动作。
 */
describe('MEM2-07 · Worker 超时清理（真实进程）', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let storage: string;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-worker-'));
    for (const key of ['MEDIA_STORAGE_DIR', 'MEDIA_PENDING_TIMEOUT_SECONDS', 'WORKER_RUN_ONCE']) {
      saved[key] = process.env[key];
    }
    process.env.MEDIA_STORAGE_DIR = storage;
    process.env.MEDIA_PENDING_TIMEOUT_SECONDS = '1';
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
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    rmSync(storage, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await resetDatabase(app);
    rmSync(storage, { recursive: true, force: true });
    mkdirSync(storage, { recursive: true });
  });

  function runWorkerOnce(): void {
    execFileSync(process.execPath, [resolve(process.cwd(), 'dist/worker/main.js')], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        WORKER_RUN_ONCE: '1',
        MEDIA_STORAGE_DIR: storage,
      },
      timeout: 60_000,
      stdio: 'pipe',
    });
  }

  it('AC-07 超时 PENDING 被标记 FAILED 且文件释放；处理中 RESERVED 不受影响', async () => {
    const ownerId = randomUUID();
    await prisma.user.create({
      data: {
        id: ownerId,
        emailNormalized: `worker.${randomUUID()}@example.test`,
        passwordHash: 'fixture-only',
        nickname: '超时夹具',
        adultConfirmedAt: new Date(),
      },
    });

    const expiredKey = randomUUID();
    const inFlightKey = randomUUID();
    const expiredId = randomUUID();
    await prisma.mediaAsset.create({
      data: {
        id: expiredId,
        ownerId,
        kind: 'IMAGE',
        mimeType: 'image/png',
        byteSize: 8,
        state: 'PENDING',
        scanVerdict: 'CLEAN',
        storageKey: expiredKey,
        checksum: 'fixture-checksum',
        readyAt: null,
        createdAt: new Date(Date.now() - 60_000),
      },
    });
    await prisma.mediaReservation.create({
      data: {
        requestKey: randomUUID(),
        ownerId,
        storageKey: inFlightKey,
        bytes: 8,
        state: 'RESERVED',
      },
    });
    writeFileSync(join(storage, expiredKey), Buffer.from('expired'));
    writeFileSync(join(storage, inFlightKey), Buffer.from('in-flight'));

    runWorkerOnce();

    const expired = await prisma.mediaAsset.findUnique({ where: { id: expiredId } });
    expect(expired?.state).toBe('FAILED');
    expect(existsSync(join(storage, expiredKey))).toBe(false);

    const inFlight = await prisma.mediaReservation.findFirst({
      where: { storageKey: inFlightKey },
    });
    expect(inFlight?.state).toBe('RESERVED');
    expect(existsSync(join(storage, inFlightKey))).toBe(true);
  });

  it('AC-07 超时配置缺省 OPEN 时 Worker 不自动清理 PENDING', async () => {
    process.env.MEDIA_PENDING_TIMEOUT_SECONDS = '';
    const ownerId = randomUUID();
    await prisma.user.create({
      data: {
        id: ownerId,
        emailNormalized: `worker-open.${randomUUID()}@example.test`,
        passwordHash: 'fixture-only',
        nickname: 'OPEN 夹具',
        adultConfirmedAt: new Date(),
      },
    });
    const key = randomUUID();
    const id = randomUUID();
    await prisma.mediaAsset.create({
      data: {
        id,
        ownerId,
        kind: 'IMAGE',
        mimeType: 'image/png',
        byteSize: 8,
        state: 'PENDING',
        scanVerdict: 'CLEAN',
        storageKey: key,
        checksum: 'fixture-checksum',
        readyAt: null,
        createdAt: new Date(Date.now() - 60_000),
      },
    });
    writeFileSync(join(storage, key), Buffer.from('pending'));

    runWorkerOnce();

    const asset = await prisma.mediaAsset.findUnique({ where: { id } });
    expect(asset?.state).toBe('PENDING');
    expect(existsSync(join(storage, key))).toBe(true);
    process.env.MEDIA_PENDING_TIMEOUT_SECONDS = '1';
  });
});

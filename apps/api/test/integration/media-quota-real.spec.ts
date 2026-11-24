import type { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  sessionCookiePair,
  startTestApp,
  uploadMedia,
} from './helpers';

/**
 * 真实照片 + 真实配额：核对上传字节如何计入账本、超限如何拒绝、幂等重试如何不重复扣账。
 * 2026-11-16 评审第二轮补充（此前只有 800 字节配置下的虚构放大载荷用例）。
 */

interface Account {
  id: string;
  cookie: string;
}

const LIMIT_BYTES = 150_000;
const measurements: string[] = [];

describe('MEM2-07 · 真实照片配额与幂等重试（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let storage: string;
  let photo: Buffer;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    saved.MEDIA_STORAGE_DIR = process.env.MEDIA_STORAGE_DIR;
    saved.MEDIA_MAX_BYTES_PER_OWNER = process.env.MEDIA_MAX_BYTES_PER_OWNER;
    saved.MEDIA_MAX_INFLIGHT_UPLOADS = process.env.MEDIA_MAX_INFLIGHT_UPLOADS;
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-quota-'));
    process.env.MEDIA_STORAGE_DIR = storage;
    process.env.MEDIA_MAX_BYTES_PER_OWNER = String(LIMIT_BYTES);
    // 本文件只验证配额语义，把在途闸门放宽，避免 429 与配额拒绝混在一起。
    process.env.MEDIA_MAX_INFLIGHT_UPLOADS = '32';

    const dir = mkdtempSync(join(tmpdir(), 'somewhere-quota-fixture-'));
    try {
      const target = join(dir, 'photo.jpg');
      execFileSync(
        'ffmpeg',
        [
          '-y', '-v', 'error',
          '-f', 'lavfi',
          '-i', 'nullsrc=s=400x300,geq=random(1)*255:128:128',
          '-frames:v', '1',
          '-q:v', '12',
          target,
        ],
        { stdio: 'ignore', timeout: 30_000 },
      );
      photo = readFileSync(target);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    app = await startTestApp();
    await ensureCitiesSeeded(app);
  });

  afterAll(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await closeTestApp(app);
    rmSync(storage, { recursive: true, force: true });
    for (const line of measurements) {
      process.stdout.write(`${line}\n`);
    }
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  beforeEach(async () => {
    await resetDatabase(app);
    for (const entry of readdirSync(storage)) {
      rmSync(join(storage, entry), { force: true });
    }
  });

  async function register(): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-quota.${randomUUID()}@example.test`, nickname: '真实配额' }))
      .expect(201);
    return { id: (response.body as { id: string }).id, cookie: sessionCookiePair(response) };
  }

  function upload(cookie: string, requestKey?: string): Promise<request.Response> {
    return uploadMedia(app, cookie, photo, {
      fileName: 'photo.jpg',
      contentType: 'image/jpeg',
      ...(requestKey ? { requestKey } : {}),
    });
  }

  function quota(cookie: string): Promise<request.Response> {
    return server().get('/api/v1/media/quota').set('Cookie', cookie);
  }

  it('AC-4 真实照片按上传字节记账，超限返回 429 且不留半张记录', async () => {
    const owner = await register();
    const results: number[] = [];
    for (let index = 0; index < 4; index += 1) {
      results.push((await upload(owner.cookie)).status);
    }
    const usage = await quota(owner.cookie);
    const files = readdirSync(storage);
    measurements.push(
      `[REAL] 配额：单张 ${photo.length}B，上限 ${LIMIT_BYTES}B，四次结果=${results.join('/')}，usedBytes=${String((usage.body as { usedBytes: number }).usedBytes)}，assetCount=${String((usage.body as { assetCount: number }).assetCount)}，落盘文件数=${files.length}`,
    );
    expect(results.slice(0, 3)).toEqual([201, 201, 201]);
    expect(results[3]).toBe(429);
    // 前三次按原始字节记账（去元数据后落盘更小，账本来取保守值）。
    expect((usage.body as { usedBytes: number }).usedBytes).toBe(photo.length * 3);
    expect((usage.body as { assetCount: number }).assetCount).toBe(3);
    expect(files.length).toBe(3);
  });

  it('AC-4 同一 requestKey 重试返回同一 mediaId，且不重复扣账', async () => {
    const owner = await register();
    const requestKey = randomUUID();
    const first = await upload(owner.cookie, requestKey);
    expect(first.status).toBe(201);
    const mediaId = (first.body as { mediaId: string }).mediaId;

    const retry = await upload(owner.cookie, requestKey);
    expect(retry.status).toBe(201);
    expect((retry.body as { mediaId: string }).mediaId).toBe(mediaId);

    const usage = await quota(owner.cookie);
    measurements.push(
      `[REAL] 幂等：两次同 requestKey → mediaId 相同=${String((retry.body as { mediaId: string }).mediaId === mediaId)}，usedBytes=${String((usage.body as { usedBytes: number }).usedBytes)}，文件数=${readdirSync(storage).length}`,
    );
    expect((usage.body as { usedBytes: number }).usedBytes).toBe(photo.length);
    expect((usage.body as { assetCount: number }).assetCount).toBe(1);
    expect(readdirSync(storage).length).toBe(1);
  });

  it('AC-4 并发 6 次真实上传不会突破配额（行锁 + 条件增量）', async () => {
    const owner = await register();
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => upload(owner.cookie).then((response) => response)),
    );
    const statuses = responses.map((response) => response.status);
    const usage = await quota(owner.cookie);
    const accepted = statuses.filter((status) => status === 201).length;
    measurements.push(
      `[REAL] 并发：6 次并发结果=${statuses.join('/')}，成功 ${accepted} 次，usedBytes=${String((usage.body as { usedBytes: number }).usedBytes)}，理论上限 ${Math.floor(LIMIT_BYTES / photo.length)} 张`,
    );
    expect(statuses.filter((status) => status === 201).length).toBe(3);
    expect(statuses.filter((status) => status === 429).length).toBe(3);
    expect((usage.body as { usedBytes: number }).usedBytes).toBeLessThanOrEqual(LIMIT_BYTES);
    expect(readdirSync(storage).length).toBe(accepted);
  });
});

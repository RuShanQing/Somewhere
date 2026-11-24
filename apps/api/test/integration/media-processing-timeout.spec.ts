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
 * AC-2 的「超时释放预留」真实生产路径（2026-11-16 补丁轮）。
 *
 * 同步上传不产生 PENDING 行，所以「预留超时清理」在生产里没有触发点；
 * 但 `MEDIA_PROCESSING_TIMEOUT_MS` 是真实存在的超时：ffmpeg / ffprobe 超时 → 诚实 FAILED
 * → 释放本地文件与配额账本。本文件把超时压到 1ms 来复现这条路径。
 */

const measurements: string[] = [];

describe('MEM2-07 · 处理超时的真实释放路径（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let storage: string;
  let recording: Buffer;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    saved.MEDIA_STORAGE_DIR = process.env.MEDIA_STORAGE_DIR;
    saved.MEDIA_AUDIO_SAMPLE_RATE = process.env.MEDIA_AUDIO_SAMPLE_RATE;
    saved.MEDIA_PROCESSING_TIMEOUT_MS = process.env.MEDIA_PROCESSING_TIMEOUT_MS;
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-timeout-'));
    process.env.MEDIA_STORAGE_DIR = storage;
    process.env.MEDIA_AUDIO_SAMPLE_RATE = '16000';
    process.env.MEDIA_PROCESSING_TIMEOUT_MS = '1';

    const dir = mkdtempSync(join(tmpdir(), 'somewhere-timeout-fixture-'));
    try {
      const target = join(dir, 'rec.webm');
      execFileSync(
        'ffmpeg',
        [
          '-y', '-v', 'error',
          '-f', 'lavfi',
          '-i', 'sine=frequency=440:sample_rate=48000',
          '-t', '3',
          '-c:a', 'libopus',
          target,
        ],
        { stdio: 'ignore', timeout: 30_000 },
      );
      recording = readFileSync(target);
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

  beforeEach(async () => {
    await resetDatabase(app);
    for (const entry of readdirSync(storage)) {
      rmSync(join(storage, entry), { force: true });
    }
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  it('AC-2 ffmpeg / ffprobe 超时 → 诚实 FAILED，文件与配额都被释放，不产生假 READY', async () => {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-timeout.${randomUUID()}@example.test`, nickname: '处理超时' }))
      .expect(201);
    const cookie = sessionCookiePair(response);

    const created = await uploadMedia(app, cookie, recording, {
      fileName: 'rec.webm',
      contentType: 'audio/webm',
    });
    expect(created.status).toBe(201);
    expect((created.body as { state: string }).state).toBe('FAILED');

    const usage = await server().get('/api/v1/media/quota').set('Cookie', cookie);
    const files = readdirSync(storage);
    measurements.push(
      `[TIMEOUT] 1ms 超时：state=${String((created.body as { state: string }).state)}，usedBytes=${String((usage.body as { usedBytes: number }).usedBytes)}，assetCount=${String((usage.body as { assetCount: number }).assetCount)}，落盘 ${files.length} 个文件`,
    );
    expect((usage.body as { usedBytes: number }).usedBytes).toBe(0);
    expect((usage.body as { assetCount: number }).assetCount).toBe(0);
    expect(files).toEqual([]);
  });

  it('AC-2 超时失败后同一 requestKey 未被静默复用：重试得到明确冲突而不是假成功', async () => {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-timeout.retry.${randomUUID()}@example.test`, nickname: '重试' }))
      .expect(201);
    const cookie = sessionCookiePair(response);
    const requestKey = randomUUID();

    const first = await uploadMedia(app, cookie, recording, {
      fileName: 'rec.webm',
      contentType: 'audio/webm',
      requestKey,
    });
    expect((first.body as { state: string }).state).toBe('FAILED');

    const retry = await uploadMedia(app, cookie, recording, {
      fileName: 'rec.webm',
      contentType: 'audio/webm',
      requestKey,
    });
    measurements.push(
      `[TIMEOUT] 同 requestKey 重试：${retry.status} ${String((retry.body as { code?: string }).code)}（释放后的预留不允许被当成已结算重放）`,
    );
    expect(retry.status).toBe(422);
  });
});

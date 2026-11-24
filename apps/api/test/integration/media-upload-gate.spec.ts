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
 * 在途上传闸门（2026-11-16 补丁轮）。
 *
 * 闸门是资源保护，不是产品配额：它把「同时进入扫描 / ffmpeg 的请求数」限住，
 * **不消除** `execFileSync` 的同步阻塞——那把上传搬出请求线程才能解决，本文件用实测数据写明这一点。
 */

const measurements: string[] = [];

interface Account {
  id: string;
  cookie: string;
}

describe('MEM2-07 · 在途上传闸门（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let storage: string;
  let recording: Buffer;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    saved.MEDIA_STORAGE_DIR = process.env.MEDIA_STORAGE_DIR;
    saved.MEDIA_AUDIO_SAMPLE_RATE = process.env.MEDIA_AUDIO_SAMPLE_RATE;
    saved.MEDIA_MAX_INFLIGHT_UPLOADS = process.env.MEDIA_MAX_INFLIGHT_UPLOADS;
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-gate-'));
    process.env.MEDIA_STORAGE_DIR = storage;
    process.env.MEDIA_AUDIO_SAMPLE_RATE = '16000';
    process.env.MEDIA_MAX_INFLIGHT_UPLOADS = '1';

    const dir = mkdtempSync(join(tmpdir(), 'somewhere-gate-fixture-'));
    try {
      const target = join(dir, 'rec.webm');
      execFileSync(
        'ffmpeg',
        [
          '-y', '-v', 'error',
          '-f', 'lavfi',
          '-i', 'sine=frequency=440:sample_rate=48000',
          '-t', '5',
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

  async function register(): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-gate.${randomUUID()}@example.test`, nickname: '并发闸门' }))
      .expect(201);
    return { id: (response.body as { id: string }).id, cookie: sessionCookiePair(response) };
  }

  function upload(cookie: string): Promise<request.Response> {
    return uploadMedia(app, cookie, recording, { fileName: 'rec.webm', contentType: 'audio/webm' });
  }

  it('AC-2 在途上限为 1 时并发上传只放行一个，其余 429 且不留半张记录', async () => {
    const owner = await register();
    const responses = await Promise.all(Array.from({ length: 4 }, () => upload(owner.cookie)));
    const statuses = responses.map((response) => response.status);
    const accepted = statuses.filter((status) => status === 201).length;
    const rejected = responses.filter((response) => response.status === 429);

    const usage = await server().get('/api/v1/media/quota').set('Cookie', owner.cookie);
    const files = readdirSync(storage);
    measurements.push(
      `[GATE] 4 并发（上限 1）：${statuses.join('/')}；assetCount=${String((usage.body as { assetCount: number }).assetCount)}，落盘 ${files.length} 个文件；拒绝文案=${rejected[0]?.body && String((rejected[0].body as { message: string }).message)}`,
    );

    expect(accepted).toBe(1);
    expect(rejected.length).toBeGreaterThanOrEqual(2);
    for (const response of rejected) {
      expect(response.body).toMatchObject({ code: 'RATE_LIMITED', message: '已有上传正在处理，请稍后再试' });
    }
    // 被闸门拒绝的请求不产生资产、不占配额、不留文件。
    expect((usage.body as { assetCount: number }).assetCount).toBe(1);
    expect(files.length).toBe(2); // 原始 webm + 转码 wav，只属于被放行的那一个
  });

  it('AC-2 闸门在请求结束后释放：后续上传照常成功', async () => {
    const owner = await register();
    expect((await upload(owner.cookie)).status).toBe(201);
    expect((await upload(owner.cookie)).status).toBe(201);
    const usage = await server().get('/api/v1/media/quota').set('Cookie', owner.cookie);
    expect((usage.body as { assetCount: number }).assetCount).toBe(2);
  });

  it('DOC-7c 闸门不消除单次请求内的同步阻塞：健康检查仍被 ffprobe / ffmpeg 挡住', async () => {
    const owner = await register();
    const latency = async (): Promise<number> => {
      const start = Date.now();
      await server().get('/api/v1/health').expect(200);
      return Date.now() - start;
    };
    await latency();
    const baseline = await latency();

    let settled = false;
    const pending = upload(owner.cookie).then((response) => {
      settled = true;
      return response;
    });
    // 在上传进行期间持续探测：同步 spawn 期间事件循环被占用，探测请求只能排队，
    // 解封后测到的就是被阻塞的真实等待时间。
    const probes: number[] = [];
    for (let index = 0; index < 200 && !settled; index += 1) {
      probes.push(await latency());
    }
    const response = await pending;
    expect(response.status).toBe(201);
    const peak = probes.length > 0 ? Math.max(...probes) : 0;
    measurements.push(
      `[GATE] 单请求阻塞：健康检查基线 ${baseline}ms，上传期间探测 ${probes.length} 次，峰值 ${peak}ms`,
    );
    expect(peak).toBeGreaterThan(baseline + 20);
  });
});

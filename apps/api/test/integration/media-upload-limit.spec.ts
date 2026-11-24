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
 * 显式上传上限与错误契约（2026-11-16 补丁轮）。
 *
 * 上限必须来自 `MEDIA_MAX_UPLOAD_BYTES` 这个显式配置，不再藏在 bodyParser 的默认值里；
 * 超限是 413 `PAYLOAD_TOO_LARGE`，响应不含堆栈、路径、配置名或字节数。
 */

const LIMIT_BYTES = 200_000;
const measurements: string[] = [];

interface Account {
  id: string;
  cookie: string;
}

describe('MEM2-07 · 上传上限与 413 错误契约（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let storage: string;
  let small: Buffer;
  let large: Buffer;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    saved.MEDIA_STORAGE_DIR = process.env.MEDIA_STORAGE_DIR;
    saved.MEDIA_MAX_UPLOAD_BYTES = process.env.MEDIA_MAX_UPLOAD_BYTES;
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-limit-'));
    process.env.MEDIA_STORAGE_DIR = storage;
    process.env.MEDIA_MAX_UPLOAD_BYTES = String(LIMIT_BYTES);

    const dir = mkdtempSync(join(tmpdir(), 'somewhere-limit-fixture-'));
    try {
      const make = (name: string, source: string, quality: string): Buffer => {
        const target = join(dir, name);
        execFileSync(
          'ffmpeg',
          ['-y', '-v', 'error', '-f', 'lavfi', '-i', source, '-frames:v', '1', '-q:v', quality, target],
          { stdio: 'ignore', timeout: 30_000 },
        );
        return readFileSync(target);
      };
      small = make('small.jpg', 'nullsrc=s=400x300,geq=random(1)*255:128:128', '12');
      large = make('large.jpg', 'nullsrc=s=1100x850,geq=random(1)*255:128:128', '6');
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
      .send(registerPayload({ email: `media-limit.${randomUUID()}@example.test`, nickname: '上传上限' }))
      .expect(201);
    return { id: (response.body as { id: string }).id, cookie: sessionCookiePair(response) };
  }

  function quota(cookie: string): Promise<request.Response> {
    return server().get('/api/v1/media/quota').set('Cookie', cookie);
  }

  it('AC-4 显式上限内的真实照片可上传', async () => {
    const owner = await register();
    const response = await uploadMedia(app, owner.cookie, small, {
      fileName: 'small.jpg',
      contentType: 'image/jpeg',
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ state: 'READY', kind: 'IMAGE' });
    measurements.push(`[LIMIT] 上限 ${LIMIT_BYTES}B，${small.length}B → ${response.status}`);
  });

  it('AC-1/AC-2 超出显式上限返回 413 PAYLOAD_TOO_LARGE，不泄露内部细节也不扣配额', async () => {
    const owner = await register();
    const response = await uploadMedia(app, owner.cookie, large, {
      fileName: 'large.jpg',
      contentType: 'image/jpeg',
    });
    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      message: '上传内容超过大小限制',
    });
    const body = JSON.stringify(response.body);
    for (const forbidden of ['stack', 'at ', 'MEDIA_MAX', String(LIMIT_BYTES), storage, '.jpg']) {
      expect(body).not.toContain(forbidden);
    }
    expect((response.body as { requestId?: string }).requestId).toBeTruthy();

    const usage = await quota(owner.cookie);
    expect((usage.body as { usedBytes: number }).usedBytes).toBe(0);
    expect((usage.body as { assetCount: number }).assetCount).toBe(0);
    expect(readdirSync(storage)).toEqual([]);
    measurements.push(`[LIMIT] 超限 ${large.length}B → 413 ${String((response.body as { code: string }).code)}，配额与磁盘均为空`);
  });

  it('AC-2 只接受媒体 Content-Type：JSON 走这个端点会被拒绝且不落库', async () => {
    const owner = await register();
    const rejected = await server()
      .post(`/api/v1/media/uploads/stream?fileName=x&copyrightConfirmed=true`)
      .set('Cookie', owner.cookie)
      .send({ base64: 'AAAA' });
    expect(rejected.status).toBe(422);
    expect((rejected.body as { details?: string[] }).details).toContain('content-type:unsupported');

    const usage = await quota(owner.cookie);
    expect((usage.body as { assetCount: number }).assetCount).toBe(0);
    measurements.push(`[LIMIT] application/json → ${rejected.status}（不接受 base64 兜底通道）`);
  });

  it('AC-2 空请求体与缺失版权确认都返回 422，不产生资产', async () => {
    const owner = await register();
    const empty = await server()
      .post(`/api/v1/media/uploads/stream?fileName=x&copyrightConfirmed=true`)
      .set('Cookie', owner.cookie)
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.alloc(0));
    expect(empty.status).toBe(422);

    const noCopyright = await server()
      .post('/api/v1/media/uploads/stream?fileName=small.jpg')
      .set('Cookie', owner.cookie)
      .set('Content-Type', 'image/jpeg')
      .send(small);
    expect(noCopyright.status).toBe(422);

    const usage = await quota(owner.cookie);
    // 两次都被拒：没有产生任何资产。
    expect((usage.body as { assetCount: number }).assetCount).toBe(0);
    measurements.push(`[LIMIT] 空体 ${empty.status}；缺版权确认 ${noCopyright.status}；成功上传 ${String((usage.body as { assetCount: number }).assetCount)} 次`);
  });
});

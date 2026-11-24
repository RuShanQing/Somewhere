import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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

interface Account {
  id: string;
  cookie: string;
}

/** 虚构最小 JPEG，仅用于从公开 HTTP 观察上传链路。 */
const JPEG_BASE64 = Buffer.from(
  Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02, 0x01, 0x02, 0x03, 0xff,
    0xd9,
  ]),
).toString('base64');

describe('MEM2-07 · 私有媒体上传链路（真实 HTTP 黑盒，RED）', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function register(): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media.${randomUUID()}@example.test`, nickname: '媒体上传' }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  async function upload(cookie: string): Promise<request.Response> {
    return uploadMedia(app, cookie, Buffer.from(JPEG_BASE64, 'base64'), {
      fileName: 'card.jpg',
      contentType: 'image/jpeg',
    });
  }

  it('AC-01/02 登录后上传虚构 JPEG 得到 READY 资产，响应不含私有存储坐标', async () => {
    const account = await register();
    const response = await upload(account.cookie);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ state: 'READY', kind: 'IMAGE' });
    expect(JSON.stringify(response.body)).not.toContain('objectKey');
    expect(JSON.stringify(response.body)).not.toContain('bucket');
  });

  it('AC-03 上传者可取得短时票据，陌生人一律 404', async () => {
    const owner = await register();
    const stranger = await register();
    const created = await upload(owner.cookie);
    expect(created.status).toBe(201);

    const assetId = (created.body as { mediaId: string }).mediaId;
    const denied = await server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', stranger.cookie)
      .send({ mediaId: assetId });
    expect(denied.status).toBe(404);

    const allowed = await server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', owner.cookie)
      .send({ mediaId: assetId });
    expect(allowed.status).toBe(201);
    expect(JSON.stringify(allowed.body)).not.toContain('objectKey');
  });
});

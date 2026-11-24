import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  closeTestApp,
  registerPayload,
  resetDatabase,
  sessionCookiePair,
  startTestApp,
  uploadMedia,
} from './helpers';

/** 虚构最小 JPEG，仅用于从公开 HTTP 观察上传闸门。 */
const JPEG_BASE64 = Buffer.from(
  Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02, 0x01, 0x02, 0x03, 0xff,
    0xd9,
  ]),
).toString('base64');

interface Account {
  id: string;
  cookie: string;
}

async function startWithUploadSwitch(enabled: boolean | null): Promise<INestApplication> {
  if (enabled === null) {
    delete process.env.MEDIA_UPLOAD_ENABLED;
  } else {
    process.env.MEDIA_UPLOAD_ENABLED = enabled ? 'true' : 'false';
  }
  return startTestApp();
}

function restoreUploadSwitch(previous: string | undefined): void {
  if (previous === undefined) {
    delete process.env.MEDIA_UPLOAD_ENABLED;
  } else {
    process.env.MEDIA_UPLOAD_ENABLED = previous;
  }
}

async function register(app: INestApplication): Promise<Account> {
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send(registerPayload({ email: `gate.${randomUUID()}@example.test`, nickname: '闸门测试' }))
    .expect(201);
  return {
    id: (response.body as { id: string }).id,
    cookie: sessionCookiePair(response),
  };
}

function upload(app: INestApplication, cookie: string): request.Test {
  return uploadMedia(app, cookie, Buffer.from(JPEG_BASE64, 'base64'), {
    fileName: 'gate.jpg',
    contentType: 'image/jpeg',
  });
}

describe('RELEASE-01 · 服务端上传硬闸门（真实 HTTP 黑盒）', () => {
  it('AC-1 开关缺省（fail-closed）时上传被拒绝，且不产生资产', async () => {
    const previous = process.env.MEDIA_UPLOAD_ENABLED;
    const app = await startWithUploadSwitch(null);
    try {
      await resetDatabase(app);
      const account = await register(app);
      const response = await upload(app, account.cookie);
      expect(response.status).toBe(403);
      expect((response.body as { code: string }).code).toBe('MEDIA_UPLOAD_DISABLED');
      expect(JSON.stringify(response.body)).not.toContain('storageKey');

      const quota = await request(app.getHttpServer())
        .get('/api/v1/media/quota')
        .set('Cookie', account.cookie)
        .expect(200);
      expect((quota.body as { usedBytes: number }).usedBytes).toBe(0);
    } finally {
      await closeTestApp(app);
      restoreUploadSwitch(previous);
    }
  });

  it('AC-1 显式 true 时上传正常，显式 false 时同样被拒绝', async () => {
    const previous = process.env.MEDIA_UPLOAD_ENABLED;
    let app = await startWithUploadSwitch(true);
    try {
      await resetDatabase(app);
      const account = await register(app);
      await upload(app, account.cookie).expect(201);
      await closeTestApp(app);

      app = await startWithUploadSwitch(false);
      const rejected = await upload(app, account.cookie);
      expect(rejected.status).toBe(403);
      expect((rejected.body as { code: string }).code).toBe('MEDIA_UPLOAD_DISABLED');
    } finally {
      await closeTestApp(app);
      restoreUploadSwitch(previous);
    }
  });

  it('AC-2 关闭上传后，历史已授权媒体仍可读取', async () => {
    const previous = process.env.MEDIA_UPLOAD_ENABLED;
    let app = await startWithUploadSwitch(true);
    try {
      await resetDatabase(app);
      const account = await register(app);
      const uploaded = await upload(app, account.cookie);
      expect(uploaded.status).toBe(201);
      const mediaId = (uploaded.body as { mediaId: string }).mediaId;
      await closeTestApp(app);

      app = await startWithUploadSwitch(false);
      const read = await request(app.getHttpServer())
        .get(`/api/v1/media/assets/${mediaId}/bytes`)
        .set('Cookie', account.cookie);
      expect(read.status).toBe(200);
      expect(String(read.headers['cache-control'])).toContain('no-store');
    } finally {
      await closeTestApp(app);
      restoreUploadSwitch(previous);
    }
  });
});

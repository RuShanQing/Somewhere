import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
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

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const QUARANTINE_SIGNATURE = 'SOMEWHERE_LOCAL_AUDIT_QUARANTINE_SAMPLE';

function wav(): string {
  const dataSize = 8000;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, value: string): void => {
    for (let index = 0; index < value.length; index += 1) {
      bytes[offset + index] = value.charCodeAt(index);
    }
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  ascii(36, 'data');
  view.setUint32(40, dataSize, true);
  return Buffer.from(bytes).toString('base64');
}

describe('MEM2-07 · 真实处理链路与异常清理（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let storage: string;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-integration-'));
    for (const key of [
      'MEDIA_THUMBNAIL_WIDTH',
      'MEDIA_AUDIO_SAMPLE_RATE',
      'MEDIA_STORAGE_DIR',
      'MEDIA_PROCESSING_TIMEOUT_MS',
    ]) {
      saved[key] = process.env[key];
    }
    // O-04 未批准的画质 / 采样率只在测试里注入，用于验证能力，不是产品默认值。
    process.env.MEDIA_THUMBNAIL_WIDTH = '32';
    process.env.MEDIA_AUDIO_SAMPLE_RATE = '8000';
    process.env.MEDIA_STORAGE_DIR = storage;
    process.env.MEDIA_PROCESSING_TIMEOUT_MS = '15000';
    app = await startTestApp();
    await ensureCitiesSeeded(app);
  });

  afterAll(async () => {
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
    // 每个用例从空的私有替身目录开始，便于从外部核对资源生命周期。
    rmSync(storage, { recursive: true, force: true });
    mkdirSync(storage, { recursive: true });
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function register(): Promise<string> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-proc.${randomUUID()}@example.test`, nickname: '媒体处理' }))
      .expect(201);
    return sessionCookiePair(response);
  }

  function upload(cookie: string, base64: string, contentType = 'image/png'): Promise<request.Response> {
    return uploadMedia(app, cookie, Buffer.from(base64, 'base64'), {
      fileName: 'sample',
      contentType,
    });
  }

  it('AC-01/07 有效 PNG 经真实像素缩放后 READY，响应不携带私有坐标', async () => {
    const cookie = await register();
    const response = await upload(cookie, PNG_BASE64);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      state: 'READY',
      kind: 'IMAGE',
      thumbnailWidth: 32,
      transcoded: false,
      processing: 'FFMPEG',
    });
    expect(JSON.stringify(response.body)).not.toContain('objectKey');
    expect(JSON.stringify(response.body)).not.toContain('bucket');
  });

  it('AC-01/07 有效 WAV 经真实转码后 READY，时长由 ffprobe 核对', async () => {
    const cookie = await register();
    const response = await upload(cookie, wav());
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      state: 'READY',
      kind: 'AUDIO',
      transcoded: true,
      durationMs: 1000,
      processing: 'FFMPEG',
    });
  });

  it('AC-02/04 隔离样本绝不 READY，且本地预留文件全部释放', async () => {
    const cookie = await register();
    const tampered = Buffer.concat([
      Buffer.from(PNG_BASE64, 'base64'),
      Buffer.from(QUARANTINE_SIGNATURE),
    ]).toString('base64');
    const response = await upload(cookie, tampered);
    expect(response.status).toBe(201);
    expect(response.body.state).toBe('QUARANTINED');
    expect(response.body.disclosure).toContain('本地可审计替身');
    // 资源生命周期：隔离后目录里不应留下任何该次上传的预留文件。
    // 每次 resetDatabase 后目录从空开始，本用例只上传这一次。
    const files = readdirSync(storage);
    expect(files.filter((name) => name.endsWith('.thumb') || name.endsWith('.wav'))).toHaveLength(0);
    expect(files).toHaveLength(0);
  });

  it('AC-03 未授权第三方拿不到票据，本地替身披露不冒充生产扫描', async () => {
    const owner = await register();
    const stranger = await register();
    const created = await upload(owner, PNG_BASE64);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    const denied = await server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', stranger)
      .send({ mediaId });
    expect(denied.status).toBe(404);

    const allowed = await server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', owner)
      .send({ mediaId });
    expect(allowed.status).toBe(201);
    expect(allowed.body.disclosure).toContain('本地可审计替身');
    expect(allowed.body.disclosure).not.toContain('生产级');
  });
});

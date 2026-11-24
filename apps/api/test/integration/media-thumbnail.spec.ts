import type { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  sessionCookiePair,
  startTestApp,
  uploadMedia,
} from './helpers';

/**
 * 真实缩略图（2026-11-16 补丁轮）：只有配置了 `MEDIA_THUMBNAIL_WIDTH` 才生成像素缩放产物，
 * 并用 ffprobe 核对宽度；未配置时不生成、不把原图伪装成缩略图（已由 media-read-boundary 兜住）。
 */

const WIDTH = 320;
const measurements: string[] = [];

describe('MEM2-07 · 配置开启后的真实缩略图（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let storage: string;
  let photo: Buffer;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    saved.MEDIA_STORAGE_DIR = process.env.MEDIA_STORAGE_DIR;
    saved.MEDIA_THUMBNAIL_WIDTH = process.env.MEDIA_THUMBNAIL_WIDTH;
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-thumb-'));
    process.env.MEDIA_STORAGE_DIR = storage;
    process.env.MEDIA_THUMBNAIL_WIDTH = String(WIDTH);

    const dir = mkdtempSync(join(tmpdir(), 'somewhere-thumb-fixture-'));
    try {
      const target = join(dir, 'photo.jpg');
      execFileSync(
        'ffmpeg',
        [
          '-y', '-v', 'error',
          '-f', 'lavfi',
          '-i', 'nullsrc=s=1100x850,geq=random(1)*255:128:128',
          '-frames:v', '1',
          '-q:v', '6',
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

  function probeWidth(bytes: Buffer): string {
    const dir = mkdtempSync(join(tmpdir(), 'somewhere-thumb-probe-'));
    const file = join(dir, 'thumb.png');
    writeFileSync(file, bytes);
    try {
      return execFileSync(
        'ffprobe',
        ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file],
        { encoding: 'utf8', timeout: 30_000 },
      ).trim();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('AC-1 配置宽度后生成真实缩略图：宽度可核对、原图仍可读、两者字节不同', async () => {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-thumb.${randomUUID()}@example.test`, nickname: '缩略图' }))
      .expect(201);
    const cookie = sessionCookiePair(response);

    const created = await uploadMedia(app, cookie, photo, {
      fileName: 'photo.jpg',
      contentType: 'image/jpeg',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ state: 'READY', kind: 'IMAGE' });
    expect((created.body as { thumbnailWidth: number | null }).thumbnailWidth).toBe(WIDTH);

    const mediaId = (created.body as { mediaId: string }).mediaId;
    const original = await server().get(`/api/v1/media/assets/${mediaId}/bytes`).set('Cookie', cookie);
    const thumb = await server()
      .get(`/api/v1/media/assets/${mediaId}/bytes?variant=thumbnail`)
      .set('Cookie', cookie);
    expect(original.status).toBe(200);
    expect(thumb.status).toBe(200);
    expect(thumb.headers['content-type']).toContain('image/png');

    const dimensions = probeWidth(thumb.body as Buffer);
    measurements.push(
      `[THUMB] 原图 ${(photo.length / 1024).toFixed(0)}KB → 缩略图 ${(thumb.body as Buffer).length}B，尺寸 ${dimensions}，落盘 ${readdirSync(storage).length} 个文件`,
    );
    expect(dimensions.startsWith(`${WIDTH},`)).toBe(true);
    expect((thumb.body as Buffer).equals(original.body as Buffer)).toBe(false);
    expect(readdirSync(storage).length).toBe(2);
  });
});

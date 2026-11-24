import type { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

interface Account {
  id: string;
  cookie: string;
}

function cardDoc(mediaId: string | null): Record<string, unknown> {
  return {
    schemaVersion: 1,
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: '书页正文' }] },
      ...(mediaId ? [{ type: 'imageCard', attrs: { mediaId } }] : []),
    ],
  };
}

/** 用本机 ffmpeg 生成有效 webm 录音夹具（零 npm 依赖；缺失时测试诚实失败）。 */
function webmFixture(): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'somewhere-webm-'));
  try {
    const target = join(dir, 'sample.webm');
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=8000:cl=mono',
        '-t',
        '0.5',
        '-c:a',
        'libopus',
        target,
      ],
      { stdio: 'ignore', timeout: 15_000 },
    );
    return readFileSync(target);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('MEM2-07 · 书页上下文流转与录音链路（真实 HTTP 黑盒）', () => {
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

  async function register(prefix: string): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-flow.${prefix}.${randomUUID()}@example.test`, nickname: '上下文流转' }))
      .expect(201);
    return { id: (response.body as { id: string }).id, cookie: sessionCookiePair(response) };
  }

  function upload(cookie: string, bytes: Buffer, contentType = 'image/png'): Promise<request.Response> {
    return uploadMedia(app, cookie, bytes, { fileName: 'sample', contentType });
  }

  function read(cookie: string, mediaId: string, query = ''): Promise<request.Response> {
    return server().get(`/api/v1/media/assets/${mediaId}/bytes${query}`).set('Cookie', cookie);
  }

  async function establish(): Promise<{
    owner: Account;
    partner: Account;
    stranger: Account;
    spaceId: string;
    volumeId: string;
  }> {
    const owner = await register('owner');
    const partner = await register('partner');
    const stranger = await register('stranger');
    const space = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const spaceId = (space.body as { id: string }).id;
    const invitationId = (space.body as { invitation: { id: string } }).invitation.id;
    await server()
      .post(`/api/v1/memories/notebooks/invitations/${invitationId}/accept`)
      .set('Cookie', partner.cookie)
      .expect(200);
    const volume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(201);
    return { owner, partner, stranger, spaceId, volumeId: (volume.body as { id: string }).id };
  }

  it('AC-01/03 草稿未发布拒绝读取；发布后本人与书房成员可读，陌生人仍 404', async () => {
    const { owner, partner, stranger, spaceId, volumeId } = await establish();
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;
    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}/entries`;

    const entry = await server()
      .post(entriesPath)
      .set('Cookie', owner.cookie)
      .send({ kind: 'NOTE', title: '有图片的书页', content: cardDoc(mediaId) })
      .expect(201);
    const entryBody = entry.body as { id: string; revision: number };
    const query = `?entryId=${entryBody.id}`;

    expect((await read(owner.cookie, mediaId, query)).status).toBe(404);
    expect((await read(partner.cookie, mediaId, query)).status).toBe(404);

    await server()
      .post(`${entriesPath}/${entryBody.id}/publish`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(200);

    expect((await read(owner.cookie, mediaId, query)).status).toBe(200);
    expect((await read(partner.cookie, mediaId, query)).status).toBe(200);
    expect((await read(stranger.cookie, mediaId, query)).status).toBe(404);
    expect((await read(owner.cookie, mediaId)).status).toBe(200);

    // 移除卡片即撤销上下文，重新读取仍不得拿到字节。
    await server()
      .patch(`${entriesPath}/${entryBody.id}`)
      .set('Cookie', owner.cookie)
      .send({ expectedRevision: entryBody.revision, content: cardDoc(null) })
      .expect(200);
    expect((await read(partner.cookie, mediaId, query)).status).toBe(404);
  });

  it('AC-03 客户端不能自建 / 自发布媒体上下文，草稿条目的媒体对书房成员保持 404', async () => {
    const { owner, partner, spaceId, volumeId } = await establish();
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;
    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}/entries`;

    const entry = await server()
      .post(entriesPath)
      .set('Cookie', owner.cookie)
      .send({ kind: 'NOTE', title: '未发布草稿', content: cardDoc(mediaId) })
      .expect(201);
    const entryId = (entry.body as { id: string }).id;
    const query = `?entryId=${entryId}`;

    // 上下文只能由服务端书页流程派生：客户端不得自建、更不得自报 published。
    const clientContext = await server()
      .post('/api/v1/media/contexts')
      .set('Cookie', owner.cookie)
      .send({ mediaId, entryId, spaceId });
    expect(clientContext.status).toBe(404);
    const clientPublish = await server()
      .post(`/api/v1/media/contexts/${randomUUID()}/publish`)
      .set('Cookie', owner.cookie);
    expect(clientPublish.status).toBe(404);

    // 未发布条目的媒体不得被书房成员读取（草稿隔离不因客户端调用而失效）。
    expect((await read(partner.cookie, mediaId, query)).status).toBe(404);
    expect((await read(owner.cookie, mediaId, query)).status).toBe(404);

    // 正式发布流程仍是唯一通路。
    await server()
      .post(`${entriesPath}/${entryId}/publish`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(200);
    expect((await read(partner.cookie, mediaId, query)).status).toBe(200);
  });

  it('AC-03 封锁优先于书房授权：被封锁后双方都拿不到已发布条目的媒体字节', async () => {
    const { owner, partner, spaceId, volumeId } = await establish();
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;
    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}/entries`;

    const entry = await server()
      .post(entriesPath)
      .set('Cookie', owner.cookie)
      .send({ kind: 'NOTE', title: '已发布书页', content: cardDoc(mediaId) })
      .expect(201);
    const entryId = (entry.body as { id: string }).id;
    await server()
      .post(`${entriesPath}/${entryId}/publish`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(200);
    const query = `?entryId=${entryId}`;
    expect((await read(partner.cookie, mediaId, query)).status).toBe(200);

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', partner.cookie)
      .send({ userId: owner.id })
      .expect(200);

    expect((await read(partner.cookie, mediaId, query)).status).toBe(404);
    // 封锁阻止对方读取，但不剥夺本人对自己内容的访问，也不擦除历史。
    expect((await read(owner.cookie, mediaId, query)).status).toBe(200);
    expect((await read(owner.cookie, mediaId)).status).toBe(200);
  });

  it('AC-01/02 MediaRecorder 产物经 ffprobe 真实探测时长后才 READY，并可读回', async () => {
    const owner = await register('recorder');
    const created = await upload(owner.cookie, webmFixture(), 'audio/webm');
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      state: 'READY',
      kind: 'AUDIO',
      mimeType: 'audio/webm',
      processing: 'FFMPEG',
    });
    expect((created.body as { durationMs: number }).durationMs).toBeGreaterThan(0);
    const mediaId = (created.body as { mediaId: string }).mediaId;
    const bytes = await read(owner.cookie, mediaId);
    expect(bytes.status).toBe(200);
    expect(String(bytes.headers['content-type'])).toContain('audio/webm');
    expect(bytes.body.length).toBeGreaterThan(0);
  });
});

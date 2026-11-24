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

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const QUARANTINE_SIGNATURE = 'SOMEWHERE_LOCAL_AUDIT_QUARANTINE_SAMPLE';
const MAX_BYTES = 800;

interface Account {
  id: string;
  cookie: string;
}

/** 虚构放大载荷：只用于并发配额验证，不含真实用户内容。 */
function largePayload(): Buffer {
  return Buffer.concat(Array.from({ length: 10 }, () => PNG_BYTES));
}

function tamperedPayload(): Buffer {
  return Buffer.concat([PNG_BYTES, Buffer.from(QUARANTINE_SIGNATURE)]);
}

describe('MEM2-07 · 配额并发与上下文授权（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let storage: string;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'somewhere-media-access-'));
    for (const key of ['MEDIA_MAX_BYTES_PER_OWNER', 'MEDIA_STORAGE_DIR']) {
      saved[key] = process.env[key];
    }
    // O-04 未批准的上限只在测试里注入，用于验证并发不突破；不是产品默认值。
    process.env.MEDIA_MAX_BYTES_PER_OWNER = String(MAX_BYTES);
    process.env.MEDIA_STORAGE_DIR = storage;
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
    rmSync(storage, { recursive: true, force: true });
    mkdirSync(storage, { recursive: true });
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function register(): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media-access.${randomUUID()}@example.test`, nickname: '媒体授权' }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  function upload(cookie: string, bytes: Buffer, requestKey?: string): Promise<request.Response> {
    return uploadMedia(app, cookie, bytes, {
      fileName: 'sample.png',
      contentType: 'image/png',
      ...(requestKey ? { requestKey } : {}),
    });
  }

  function quota(cookie: string): Promise<request.Response> {
    return server().get('/api/v1/media/quota').set('Cookie', cookie);
  }

  function ticket(cookie: string, body: Record<string, string>): Promise<request.Response> {
    return server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', cookie)
      .send(body);
  }

  it('AC-04 两人同时上传不突破账本上限，成功一次、拒绝一次', async () => {
    const owner = await register();
    const [first, second] = await Promise.all([
      upload(owner.cookie, largePayload(), randomUUID()),
      upload(owner.cookie, largePayload(), randomUUID()),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 429]);

    const state = await quota(owner.cookie);
    expect(state.body).toMatchObject({
      usedBytes: largePayload().length,
      assetCount: 1,
      limitBytes: MAX_BYTES,
      open: false,
    });
  });

  it('AC-04 重复请求幂等重放，不重复扣账或落库', async () => {
    const owner = await register();
    const requestKey = randomUUID();
    const first = await upload(owner.cookie, PNG_BYTES, requestKey);
    expect(first.status).toBe(201);
    const second = await upload(owner.cookie, PNG_BYTES, requestKey);
    expect(second.status).toBe(201);
    expect(second.body.mediaId).toBe(first.body.mediaId);

    const state = await quota(owner.cookie);
    expect(state.body).toMatchObject({
      usedBytes: PNG_BYTES.length,
      assetCount: 1,
    });
  });

  it('AC-04 隔离样本失败释放：账本回退且本地预留文件清零', async () => {
    const owner = await register();
    const response = await upload(owner.cookie, tamperedPayload(), randomUUID());
    expect(response.status).toBe(201);
    expect(response.body.state).toBe('QUARANTINED');

    const state = await quota(owner.cookie);
    expect(state.body).toMatchObject({ usedBytes: 0, assetCount: 0 });
    expect(readdirSync(storage)).toHaveLength(0);
  });

  it('AC-03 未发布书页、错误条目、陌生人一律拿不到票据；正式发布后本人与书房成员可拿到', async () => {
    const owner = await register();
    const partner = await register();
    const stranger = await register();
    const created = await upload(owner.cookie, PNG_BYTES, randomUUID());
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    const space = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const spaceId = (space.body as { id: string }).id;
    await server()
      .post(
        `/api/v1/memories/notebooks/invitations/${(space.body as { invitation: { id: string } }).invitation.id}/accept`,
      )
      .set('Cookie', partner.cookie)
      .expect(200);
    const volume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(201);
    const volumeId = (volume.body as { id: string }).id;
    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}/entries`;

    const entry = await server()
      .post(entriesPath)
      .set('Cookie', owner.cookie)
      .send({
        kind: 'NOTE',
        title: '有图片的草稿',
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [{ type: 'imageCard', attrs: { mediaId } }],
        },
      })
      .expect(201);
    const entryId = (entry.body as { id: string }).id;

    expect((await ticket(owner.cookie, { mediaId, entryId })).status).toBe(404);
    expect((await ticket(owner.cookie, { mediaId, entryId: randomUUID() })).status).toBe(404);
    expect((await ticket(partner.cookie, { mediaId, entryId })).status).toBe(404);
    expect((await ticket(stranger.cookie, { mediaId, entryId })).status).toBe(404);

    // 客户端不能自报发布：上下文只能由服务端书页发布流程推进。
    const clientContext = await server()
      .post('/api/v1/media/contexts')
      .set('Cookie', owner.cookie)
      .send({ mediaId, entryId, spaceId });
    expect(clientContext.status).toBe(404);
    expect((await ticket(partner.cookie, { mediaId, entryId })).status).toBe(404);

    await server()
      .post(`${entriesPath}/${entryId}/publish`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(200);

    expect((await ticket(owner.cookie, { mediaId, entryId })).status).toBe(201);
    expect((await ticket(partner.cookie, { mediaId, entryId })).status).toBe(201);
    expect((await ticket(stranger.cookie, { mediaId, entryId })).status).toBe(404);
  });
});

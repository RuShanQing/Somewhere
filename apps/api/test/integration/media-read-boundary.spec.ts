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

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const QUARANTINE_SIGNATURE = 'SOMEWHERE_LOCAL_AUDIT_QUARANTINE_SAMPLE';

interface Account {
  id: string;
  cookie: string;
}

/** 虚构最小 PNG：签名 + IHDR + tEXt(敏感标记) + IDAT + IEND（CRC 原样为零，只验证块级剥离）。 */
function pngWithMetadata(marker: string): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);
    return Buffer.concat([length, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])),
    chunk('tEXt', Buffer.from(marker, 'utf8')),
    chunk('IDAT', Buffer.from([0x78, 0x9c, 0x01])),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('MEM2-07 · 媒体字节读取权限边界（真实 HTTP 黑盒 / RED）', () => {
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
      .send(registerPayload({ email: `media-read.${randomUUID()}@example.test`, nickname: '读取边界' }))
      .expect(201);
    return { id: (response.body as { id: string }).id, cookie: sessionCookiePair(response) };
  }

  function upload(cookie: string, bytes: Buffer, contentType = 'image/png'): Promise<request.Response> {
    return uploadMedia(app, cookie, bytes, { fileName: 'sample.png', contentType });
  }

  function read(cookie: string, mediaId: string, query = ''): Promise<request.Response> {
    return server()
      .get(`/api/v1/media/assets/${mediaId}/bytes${query}`)
      .set('Cookie', cookie);
  }

  it('AC-01 本人 READY 资产可读取字节，响应不含私有坐标且禁止缓存', async () => {
    const owner = await register();
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    const response = await read(owner.cookie, mediaId);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('image/png');
    expect(String(response.headers['cache-control'])).toContain('no-store');
    expect(response.body).toBeInstanceOf(Buffer);
    expect(response.body.length).toBeGreaterThan(0);
    expect(JSON.stringify(response.headers)).not.toContain('objectKey');
    expect(JSON.stringify(response.headers)).not.toContain('storageKey');
  });

  it('AC-01 无权第三方、不存在 ID、隔离样本统一 404，不泄露存在性', async () => {
    const owner = await register();
    const stranger = await register();
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    expect((await read(stranger.cookie, mediaId)).status).toBe(404);
    expect((await read(owner.cookie, randomUUID())).status).toBe(404);

    const tampered = Buffer.concat([PNG_BYTES, Buffer.from(QUARANTINE_SIGNATURE)]);
    const quarantined = await upload(owner.cookie, tampered);
    expect(quarantined.status).toBe(201);
    const quarantinedId = (quarantined.body as { mediaId: string }).mediaId;
    expect((await read(owner.cookie, quarantinedId)).status).toBe(404);
  });

  it('AC-01 未批准缩略图宽度时不生成缩略图，PNG 文本 / EXIF 块不落盘', async () => {
    const owner = await register();
    const marker = 'GPS 39.9,116.4';
    const created = await upload(owner.cookie, pngWithMetadata(marker));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ state: 'READY', kind: 'IMAGE', thumbnailWidth: null });
    const mediaId = (created.body as { mediaId: string }).mediaId;

    const bytes = await read(owner.cookie, mediaId);
    expect(bytes.status).toBe(200);
    expect(bytes.body.includes(Buffer.from(marker))).toBe(false);
    expect(bytes.body.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect((created.body as { byteSize: number }).byteSize).toBe(bytes.body.length);

    // 没有生成缩略图就不假装有：thumbnail 变体如实 404，而不是把全尺寸原图当缩略图发出去。
    expect((await read(owner.cookie, mediaId, '?variant=thumbnail')).status).toBe(404);
  });

  it('AC-03 客户端不能自建 / 自发布媒体上下文，伪造上下文键换不到字节', async () => {
    const owner = await register();
    const stranger = await register();
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;
    const forgedEntryId = randomUUID();
    const forgedSurpriseId = randomUUID();

    // 唯一写入方是服务端书页流程：客户端既不能创建也不能推进上下文。
    const clientCreated = await server()
      .post('/api/v1/media/contexts')
      .set('Cookie', owner.cookie)
      .send({ mediaId, entryId: forgedEntryId });
    expect(clientCreated.status).toBe(404);
    const clientPublished = await server()
      .post(`/api/v1/media/contexts/${randomUUID()}/publish`)
      .set('Cookie', owner.cookie);
    expect(clientPublished.status).toBe(404);

    // 没有服务端上下文时，本人与陌生人都不能凭伪造的 entryId / surpriseId 拿到字节。
    expect((await read(owner.cookie, mediaId, `?entryId=${forgedEntryId}`)).status).toBe(404);
    expect((await read(owner.cookie, mediaId, `?surpriseId=${forgedSurpriseId}`)).status).toBe(
      404,
    );
    expect((await read(stranger.cookie, mediaId, `?entryId=${forgedEntryId}`)).status).toBe(404);

    // 无上下文的私有读取仍只服务本人，不是对外授权。
    expect((await read(owner.cookie, mediaId)).status).toBe(200);
  });

  it('AC-03 隐藏附页上下文：时间锁与指定接收人各自独立生效（真实附页流程，HTTP 判定）', async () => {
    const owner = await register();
    const recipient = await register();
    const other = await register();
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    // MEM2-11 已提供服务端写入口：不再用伪造的 media_contexts 行代替授权事实。
    const space = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: recipient.id })
      .expect(201);
    const spaceId = (space.body as { id: string; invitation: { id: string } }).id;
    const invitationId = (space.body as { invitation: { id: string } }).invitation.id;
    await server()
      .post(`/api/v1/memories/notebooks/invitations/${invitationId}/accept`)
      .set('Cookie', recipient.cookie)
      .expect(200);
    const volume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(201);
    const volumeId = (volume.body as { id: string }).id;
    const base = `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}/entries`;
    const entry = await server()
      .post(base)
      .set('Cookie', owner.cookie)
      .send({
        kind: 'DIARY',
        title: '附页媒体边界',
        content: { schemaVersion: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文' }] }] },
      })
      .expect(201);
    const entryId = (entry.body as { id: string }).id;
    await server().post(`${base}/${entryId}/publish`).set('Cookie', owner.cookie).expect(200);
    const surprise = await server()
      .post(`${base}/${entryId}/surprises`)
      .set('Cookie', owner.cookie)
      .send({
        // U-16：解锁点落在 GRACE 窗口内；期满冻结后的媒体截止由 notebook-seal-manifest 覆盖。
        localDateTime: '2027-01-20T10:00',
        timezone: 'UTC',
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [{ type: 'imageCard', attrs: { mediaId }, content: [] }],
        },
      })
      .expect(201);
    const surpriseId = (surprise.body as { id: string }).id;
    const current = await server()
      .get(`${base}/${entryId}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    await server()
      .patch(`${base}/${entryId}`)
      .set('Cookie', owner.cookie)
      .send({
        expectedRevision: (current.body as { revision: number }).revision,
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '正文' }] },
            { type: 'surpriseRef', attrs: { surpriseId, style: 'ENVELOPE' }, content: [] },
          ],
        },
      })
      .expect(200);

    const query = `?surpriseId=${surpriseId}`;
    // 未解锁：接收人本人也拿不到。
    expect((await read(recipient.cookie, mediaId, query)).status).toBe(404);
    expect((await read(owner.cookie, mediaId, query)).status).toBe(404);

    // 到期后只有指定接收人放行；非成员与作者走 surpriseId 路径仍 404。
    interface TestClock {
      now(): Date;
    }
    const clock = app.get<TestClock | undefined>(Symbol.for('NOTEBOOK_CLOCK'), { strict: false });
    if (!clock) {
      throw new Error('服务端时钟未注入');
    }
    const original = clock.now;
    clock.now = () => new Date('2027-01-20T10:00:01.000Z');
    try {
      expect((await read(other.cookie, mediaId, query)).status).toBe(404);
      expect((await read(owner.cookie, mediaId, query)).status).toBe(404);
      expect((await read(recipient.cookie, mediaId, query)).status).toBe(200);
      // 不带 surpriseId 的读取仍然只服务本人，不会因为存在附页上下文而外溢。
      expect((await read(other.cookie, mediaId)).status).toBe(404);
    } finally {
      clock.now = original;
    }
  });
});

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

function docWithCard(mediaId: string): Record<string, unknown> {
  return {
    schemaVersion: 1,
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: '记忆正文' }] },
      { type: 'imageCard', attrs: { mediaId, caption: '海边' } },
    ],
  };
}

describe('MEM2-07 · 书页/私人手记插入权限边界（真实 HTTP 黑盒 / RED）', () => {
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
      .send(registerPayload({ email: `media-insert.${prefix}.${randomUUID()}@example.test`, nickname: '插入边界' }))
      .expect(201);
    return { id: (response.body as { id: string }).id, cookie: sessionCookiePair(response) };
  }

  function upload(cookie: string, bytes: Buffer, contentType = 'image/png'): Promise<request.Response> {
    return uploadMedia(app, cookie, bytes, { fileName: 'sample.png', contentType });
  }

  function createMemory(cookie: string, content: Record<string, unknown>): Promise<request.Response> {
    return server()
      .post('/api/v1/memories/personal')
      .set('Cookie', cookie)
      .send({ title: '带图片的记忆', body: '记忆正文', content });
  }

  async function establish(): Promise<{ owner: Account; stranger: Account; spaceId: string; volumeId: string }> {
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
    return { owner, stranger, spaceId, volumeId: (volume.body as { id: string }).id };
  }

  it('AC-01/02 本人 READY 媒体可插入私人手记，重新读取仍保留卡片且无私有坐标', async () => {
    const owner = await register('owner-memory');
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    const saved = await createMemory(owner.cookie, docWithCard(mediaId));
    expect(saved.status).toBe(201);
    expect(JSON.stringify(saved.body)).toContain(mediaId);
    expect(JSON.stringify(saved.body)).not.toContain('objectKey');
    expect(JSON.stringify(saved.body)).not.toContain('storageKey');

    const list = await server().get('/api/v1/memories/personal').set('Cookie', owner.cookie);
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).toContain(mediaId);
  });

  it('AC-03 他人、不存在、隔离中的媒体引用统一拒绝，不泄露存在性', async () => {
    const owner = await register('owner');
    const stranger = await register('stranger');
    const ownAsset = await upload(owner.cookie, PNG_BYTES);
    expect(ownAsset.status).toBe(201);
    const ownId = (ownAsset.body as { mediaId: string }).mediaId;
    const strangerAsset = await upload(stranger.cookie, PNG_BYTES);
    expect(strangerAsset.status).toBe(201);
    const strangerId = (strangerAsset.body as { mediaId: string }).mediaId;
    const tampered = Buffer.concat([PNG_BYTES, Buffer.from(QUARANTINE_SIGNATURE)]);
    const quarantined = await upload(owner.cookie, tampered);
    expect(quarantined.status).toBe(201);
    const quarantinedId = (quarantined.body as { mediaId: string }).mediaId;

    for (const mediaId of [strangerId, randomUUID(), quarantinedId]) {
      const response = await createMemory(owner.cookie, docWithCard(mediaId));
      expect(response.status).toBe(404);
    }
    expect((await createMemory(owner.cookie, docWithCard(ownId))).status).toBe(201);
  });

  it('AC-02 HTML / JS 载荷与私有字段仍被协议拒绝', async () => {
    const owner = await register('html');
    const created = await upload(owner.cookie, PNG_BYTES);
    expect(created.status).toBe(201);
    const mediaId = (created.body as { mediaId: string }).mediaId;

    const html = await createMemory(owner.cookie, {
      schemaVersion: 1,
      type: 'doc',
      content: [{ type: 'imageCard', attrs: { mediaId, html: '<script>alert(1)</script>' } }],
    });
    expect(html.status).toBe(422);
  });

  it('AC-02 书页插入同样校验归属；他人媒体引用统一 404', async () => {
    const { owner, stranger, spaceId, volumeId } = await establish();
    const strangerAsset = await upload(stranger.cookie, PNG_BYTES);
    expect(strangerAsset.status).toBe(201);
    const strangerId = (strangerAsset.body as { mediaId: string }).mediaId;
    const ownAsset = await upload(owner.cookie, PNG_BYTES);
    expect(ownAsset.status).toBe(201);
    const ownId = (ownAsset.body as { mediaId: string }).mediaId;

    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}/entries`;
    const denied = await server()
      .post(entriesPath)
      .set('Cookie', owner.cookie)
      .send({ kind: 'NOTE', title: '书页', content: docWithCard(strangerId) });
    expect(denied.status).toBe(404);

    const allowed = await server()
      .post(entriesPath)
      .set('Cookie', owner.cookie)
      .send({ kind: 'NOTE', title: '书页', content: docWithCard(ownId) });
    expect(allowed.status).toBe(201);
    expect(JSON.stringify(allowed.body)).toContain(ownId);
  });
});

import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
  uploadMedia,
} from './helpers';

interface Account {
  id: string;
  cookie: string;
}

interface Ctx {
  owner: Account;
  partner: Account;
  stranger: Account;
  spaceId: string;
  volumeId: string;
}

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
const OPEN_AT = new Date('2028-06-01T00:00:00.000Z');
const GRACE_AT = new Date('2029-01-10T00:00:00.000Z');
const LOCKED_AT = new Date('2029-02-10T00:00:00.000Z');
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

function doc(nodes: unknown[]): Record<string, unknown> {
  return { schemaVersion: 1, type: 'doc', content: nodes };
}

function paragraph(text: string): Record<string, unknown> {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

describe('ROLES-P1-06 · U-18 私人手记与年度书册脱敏静态归档导出（真实 PostgreSQL / HTTP 黑盒）', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cityA: string;
  let cityB: string;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    prisma = app.get(PrismaService);
    const cities = await prisma.city.findMany({ take: 2, orderBy: { name: 'asc' } });
    cityA = cities[0]!.id;
    cityB = cities[1]!.id;
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  interface TestClock {
    now(): Date;
  }

  async function withClock<T>(now: Date, run: () => Promise<T>): Promise<T> {
    const clock = app.get<TestClock | undefined>(CLOCK, { strict: false });
    if (!clock) {
      throw new Error('服务端时钟未注入');
    }
    const original = clock.now;
    clock.now = () => now;
    try {
      return await run();
    } finally {
      clock.now = original;
    }
  }

  async function register(prefix: string): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: prefix }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  async function establish(): Promise<Ctx> {
    const owner = await register('owner');
    const partner = await register('partner');
    const stranger = await register('stranger');
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const space = created.body as { id: string; invitation: { id: string } };
    await server()
      .post(`/api/v1/memories/notebooks/invitations/${space.invitation.id}/accept`)
      .set('Cookie', partner.cookie)
      .expect(200);
    const volume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${space.id}/volumes`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(201);
    return {
      owner,
      partner,
      stranger,
      spaceId: space.id,
      volumeId: (volume.body as { id: string }).id,
    };
  }

  const volumePath = (ctx: Pick<Ctx, 'spaceId' | 'volumeId'>): string =>
    `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}`;
  const entriesPath = (ctx: Pick<Ctx, 'spaceId' | 'volumeId'>): string =>
    `${volumePath(ctx)}/entries`;
  const exportPath = (ctx: Pick<Ctx, 'spaceId' | 'volumeId'>): string =>
    `${volumePath(ctx)}/export`;

  async function createAndPublishEntry(
    account: Account,
    ctx: Ctx,
    input: { title: string; content: Record<string, unknown>; eventDate?: string },
  ): Promise<string> {
    const created = await server()
      .post(entriesPath(ctx))
      .set('Cookie', account.cookie)
      .send({ kind: 'DIARY', ...input })
      .expect(201);
    const entryId = (created.body as { id: string }).id;
    await server().post(`${entriesPath(ctx)}/${entryId}/publish`).set('Cookie', account.cookie).expect(200);
    return entryId;
  }

  async function seedDeliveredPostcard(
    senderId: string,
    receiverId: string,
    body: string,
  ): Promise<string> {
    const deliverAt = new Date(Date.now() - 60_000);
    const row = await prisma.postcard.create({
      data: {
        senderId,
        receiverId,
        body,
        status: 'DELIVERED',
        originCityId: cityA,
        destinationCityId: cityB,
        sentAt: new Date(deliverAt.getTime() - 86_400_000),
        deliverAt,
        deliveredAt: deliverAt,
      },
      select: { id: true },
    });
    return row.id;
  }

  async function attachSurprise(input: {
    ctx: Ctx;
    author: Account;
    entryId: string;
    localDateTime: string;
    secretText: string;
    visibleText: string;
    mediaId?: string;
    removeRefAfter?: boolean;
  }): Promise<string> {
    const secretNodes: unknown[] = [paragraph(input.secretText)];
    if (input.mediaId) {
      secretNodes.push({
        type: 'imageCard',
        attrs: { mediaId: input.mediaId, caption: '附页私密插图' },
        content: [],
      });
    }
    const created = await server()
      .post(`${entriesPath(input.ctx)}/${input.entryId}/surprises`)
      .set('Cookie', input.author.cookie)
      .send({
        localDateTime: input.localDateTime,
        timezone: 'UTC',
        content: doc(secretNodes),
      })
      .expect(201);
    const surpriseId = (created.body as { id: string }).id;

    const current = await server()
      .get(`${entriesPath(input.ctx)}/${input.entryId}`)
      .set('Cookie', input.author.cookie)
      .expect(200);
    await server()
      .patch(`${entriesPath(input.ctx)}/${input.entryId}`)
      .set('Cookie', input.author.cookie)
      .send({
        expectedRevision: (current.body as { revision: number }).revision,
        content: doc([
          paragraph(input.visibleText),
          {
            type: 'surpriseRef',
            attrs: { surpriseId, style: 'ENVELOPE', genericLabel: '未来附页标签' },
            content: [],
          },
        ]),
      })
      .expect(200);

    if (input.removeRefAfter) {
      const next = await server()
        .get(`${entriesPath(input.ctx)}/${input.entryId}`)
        .set('Cookie', input.author.cookie)
        .expect(200);
      await server()
        .patch(`${entriesPath(input.ctx)}/${input.entryId}`)
        .set('Cookie', input.author.cookie)
        .send({
          expectedRevision: (next.body as { revision: number }).revision,
          content: doc([paragraph(input.visibleText)]),
        })
        .expect(200);
    }
    return surpriseId;
  }

  it('AC-1 私人手记导出：匿名与管理员 401；只导出本人手记并剥离媒体私密路径', async () => {
    await server().get('/api/v1/memories/personal/export').expect(401);
    const { cookie: adminCookie } = await seedAdminSession(app);
    await server().get('/api/v1/memories/personal/export').set('Cookie', adminCookie).expect(401);

    const owner = await register('note-owner');
    const other = await register('note-other');

    const upload = await uploadMedia(app, owner.cookie, PNG_BYTES, {
      fileName: 'dock.png',
      contentType: 'image/png',
    }).expect(201);
    const mediaId = (upload.body as { mediaId: string }).mediaId;

    await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', owner.cookie)
      .send({ title: '旧纯文本手记', body: '第一段老记录。' })
      .expect(201);

    await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', owner.cookie)
      .send({
        title: '带照片的港口手记',
        body: '海风\n[图片]',
        content: doc([
          paragraph('海风把灯塔吹亮。'),
          { type: 'imageCard', attrs: { mediaId, caption: '灯塔合影' }, content: [] },
        ]),
      })
      .expect(201);

    await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', other.cookie)
      .send({ title: '他人私密标题', body: 'OTHER_NOTE_SECRET' })
      .expect(201);

    const res = await server()
      .get('/api/v1/memories/personal/export')
      .set('Cookie', owner.cookie)
      .expect(200);

    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.body as {
      schemaVersion: number;
      archiveType: string;
      totalCount: number;
      items: Array<{ title: string; body: string }>;
      markdown: string;
    };
    expect(body.schemaVersion).toBe(1);
    expect(body.archiveType).toBe('PERSONAL_MEMORIES');
    expect(body.totalCount).toBe(2);
    expect(body.items.map((item) => item.title)).toEqual(['旧纯文本手记', '带照片的港口手记']);
    expect(body.items[1]?.body).toContain('海风把灯塔吹亮。');
    expect(body.items[1]?.body).toContain('[图片：灯塔合影]');
    expect(body.markdown).toContain('# 私人手记脱敏归档');

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('OTHER_NOTE_SECRET');
    expect(serialized).not.toContain('他人私密标题');
    expect(serialized).not.toContain(mediaId);
    expect(serialized).not.toContain(owner.id);
    expect(serialized).not.toContain('/api/v1/media');
    expect(serialized).not.toMatch(/"(email|ownerId)"\s*:/);
  });

  it('AC-2/3 权限、非终态拦截、实时回表 RESTRICTED 复检与全要素脱敏（SEALED）', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());

    // 匿名与管理员拦截
    await server().get(exportPath(ctx)).expect(401);
    const { cookie: adminCookie } = await seedAdminSession(app);
    await server().get(exportPath(ctx)).set('Cookie', adminCookie).expect(401);
    // 非成员 / 不存在 UUID / 非法 UUID / 跨书房有效 volumeId 统一 404（且即使在 OPEN 阶段也不泄露 409）
    await server().get(exportPath(ctx)).set('Cookie', ctx.stranger.cookie).expect(404);
    await server()
      .get(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${randomUUID()}/export`)
      .set('Cookie', ctx.owner.cookie)
      .expect(404);
    await server()
      .get(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/not-a-uuid/export`)
      .set('Cookie', ctx.owner.cookie)
      .expect(404);
    const otherCtx = await withClock(OPEN_AT, () => establish());
    await server()
      .get(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${otherCtx.volumeId}/export`)
      .set('Cookie', ctx.owner.cookie)
      .expect(404);

    // OPEN 阶段拒绝导出（409 ANNUAL_VOLUME_CONFLICT）
    await withClock(OPEN_AT, async () => {
      const openRes = await server().get(exportPath(ctx)).set('Cookie', ctx.owner.cookie).expect(409);
      expect((openRes.body as { code: string }).code).toBe('ANNUAL_VOLUME_CONFLICT');
    });

    // 上传图片媒体并构造复杂书册内容
    const entryUpload = await uploadMedia(app, ctx.owner.cookie, PNG_BYTES, {
      fileName: 'entry.png',
      contentType: 'image/png',
    }).expect(201);
    const entryMediaId = (entryUpload.body as { mediaId: string }).mediaId;

    const secretUpload = await uploadMedia(app, ctx.owner.cookie, PNG_BYTES, {
      fileName: 'secret.png',
      contentType: 'image/png',
    }).expect(201);
    const secretMediaId = (secretUpload.body as { mediaId: string }).mediaId;

    const partnerWithdrawnMediaUpload = await uploadMedia(app, ctx.partner.cookie, PNG_BYTES, {
      fileName: 'withdrawn.png',
      contentType: 'image/png',
    }).expect(201);
    const partnerWithdrawnMediaId = (partnerWithdrawnMediaUpload.body as { mediaId: string }).mediaId;

    await withClock(OPEN_AT, async () => {
      // 对方未发布草稿
      await server()
        .post(entriesPath(ctx))
        .set('Cookie', ctx.partner.cookie)
        .send({ kind: 'NOTE', title: '对方草稿标题', content: doc([paragraph('PARTNER_DRAFT_SECRET')]) })
        .expect(201);
      // 本人未发布草稿
      await server()
        .post(entriesPath(ctx))
        .set('Cookie', ctx.owner.cookie)
        .send({ kind: 'NOTE', title: '本人草稿标题', content: doc([paragraph('OWNER_DRAFT_SECRET')]) })
        .expect(201);

      // 对方发布后撤回
      const withdrawnId = await createAndPublishEntry(ctx.partner, ctx, {
        title: '对方将撤回标题',
        eventDate: '2028-04-04T00:00:00.000Z',
        content: doc([
          paragraph('PARTNER_WITHDRAWN_BODY_SECRET'),
          { type: 'imageCard', attrs: { mediaId: partnerWithdrawnMediaId, caption: '撤回配图' }, content: [] },
        ]),
      });
      await server()
        .post(`${entriesPath(ctx)}/${withdrawnId}/withdraw`)
        .set('Cookie', ctx.partner.cookie)
        .expect(200);

      // 本人已发布含图书页 + 已到期附页（2029-01-05）
      const unlockedEntryId = await createAndPublishEntry(ctx.owner, ctx, {
        title: '港口长椅',
        content: doc([
          paragraph('看得见的港口正文。'),
          { type: 'imageCard', attrs: { mediaId: entryMediaId, caption: '港口长椅合影' }, content: [] },
        ]),
      });
      await attachSurprise({
        ctx,
        author: ctx.owner,
        entryId: unlockedEntryId,
        localDateTime: '2029-01-05T10:00',
        secretText: 'UNLOCKED_SURPRISE_OK',
        visibleText: '看得见的港口正文。',
        mediaId: secretMediaId,
      });

      // 本人已发布书页 + 未到期附页（2029-06-01，静态导出时对作者也不提前泄露）
      const futureEntryId = await createAndPublishEntry(ctx.owner, ctx, {
        title: '未来之页',
        content: doc([paragraph('普通可见正文。')]),
      });
      await attachSurprise({
        ctx,
        author: ctx.owner,
        entryId: futureEntryId,
        localDateTime: '2029-06-01T10:00',
        secretText: 'FUTURE_SURPRISE_SECRET',
        visibleText: '普通可见正文。',
      });

      // 本人已发布书页 + 已撤销附页
      const revokedEntryId = await createAndPublishEntry(ctx.owner, ctx, {
        title: '撤销附页测试页',
        content: doc([paragraph('普通撤附正文。')]),
      });
      await attachSurprise({
        ctx,
        author: ctx.owner,
        entryId: revokedEntryId,
        localDateTime: '2029-01-04T10:00',
        secretText: 'REVOKED_SURPRISE_SECRET',
        visibleText: '普通撤附正文。',
        removeRefAfter: true,
      });
    });

    const postcardId = await seedDeliveredPostcard(
      ctx.partner.id,
      ctx.owner.id,
      'TREASURED_POSTCARD_BODY_ALPHA',
    );

    await withClock(GRACE_AT, async () => {
      await server()
        .post(`${volumePath(ctx)}/postcard-references`)
        .set('Cookie', ctx.owner.cookie)
        .send({ postcardId })
        .expect(201);

      // GRACE 未合册仍拒绝导出（409）
      const graceRes = await server().get(exportPath(ctx)).set('Cookie', ctx.owner.cookie).expect(409);
      expect((graceRes.body as { code: string }).code).toBe('ANNUAL_VOLUME_CONFLICT');

      // 双方合册为 SEALED
      const hash = (
        (await server().get(volumePath(ctx)).set('Cookie', ctx.owner.cookie).expect(200)).body as {
          seal: { manifestHash: string };
        }
      ).seal.manifestHash;
      await server()
        .post(`${volumePath(ctx)}/seal-confirmations`)
        .set('Cookie', ctx.owner.cookie)
        .send({ manifestHash: hash })
        .expect(200);
      await server()
        .post(`${volumePath(ctx)}/seal-confirmations`)
        .set('Cookie', ctx.partner.cookie)
        .send({ manifestHash: hash })
        .expect(200);

      // 导出 #1（珍藏尚未受限）
      const firstExport = await server().get(exportPath(ctx)).set('Cookie', ctx.owner.cookie).expect(200);
      expect(firstExport.headers['cache-control']).toBe('no-store');
      const firstBody = firstExport.body as {
        volume: { lifecycleState: string; sealedAt: string | null };
        items: Array<{
          itemType: string;
          title: string;
          body: string;
          withdrawn: boolean;
          isMine: boolean | null;
          available: boolean;
          redacted: boolean;
          surprise: { body: string } | null;
        }>;
        markdown: string;
      };
      expect(firstBody.volume.lifecycleState).toBe('SEALED');
      expect(firstBody.volume.sealedAt).toBe(GRACE_AT.toISOString());

      const partnerExport1 = await server()
        .get(exportPath(ctx))
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      const partnerWithdrawnSelf = (
        partnerExport1.body as {
          items: Array<{ title: string; body: string; withdrawn: boolean; isMine: boolean | null }>;
          markdown: string;
        }
      ).items.find((item) => item.withdrawn && item.isMine);
      expect(partnerWithdrawnSelf?.title).toBe('对方将撤回标题');
      expect(partnerWithdrawnSelf?.body).toContain('PARTNER_WITHDRAWN_BODY_SECRET');
      expect((partnerExport1.body as { markdown: string }).markdown).toContain('作者本人已撤回');

      const serialized1 = JSON.stringify(firstBody);
      expect(serialized1).toContain('UNLOCKED_SURPRISE_OK');
      expect(serialized1).toContain('[图片：附页私密插图]');
      expect(serialized1).toContain('TREASURED_POSTCARD_BODY_ALPHA');
      expect(serialized1).not.toContain('PARTNER_DRAFT_SECRET');
      expect(serialized1).not.toContain('OWNER_DRAFT_SECRET');
      expect(serialized1).not.toContain('PARTNER_WITHDRAWN_BODY_SECRET');
      expect(serialized1).not.toContain('对方将撤回标题');
      expect(serialized1).not.toContain('2028-04-04');
      expect(serialized1).not.toContain('FUTURE_SURPRISE_SECRET');
      expect(serialized1).not.toContain('REVOKED_SURPRISE_SECRET');
      expect(serialized1).not.toContain(entryMediaId);
      expect(serialized1).not.toContain(secretMediaId);
      expect(serialized1).not.toContain(partnerWithdrawnMediaId);
      expect(serialized1).not.toContain(postcardId);
      expect(serialized1).not.toContain('/api/v1/media');

      // 经真实举报 + 管理员 RESTRICT_POSTCARD 裁决后再次导出（无导出缓存，实时替换为受限占位）
      const reportRes = await server()
        .post('/api/v1/safety/reports')
        .set('Cookie', ctx.owner.cookie)
        .send({ targetType: 'POSTCARD', targetId: postcardId, reason: 'HARASSMENT' })
        .expect(201);
      const { admin, cookie: modCookie } = await seedAdminSession(app, {
        role: 'CONTENT_MODERATOR',
      });
      expect(admin.id).toBeTruthy();
      await server()
        .post(`/api/v1/moderation/reports/${(reportRes.body as { id: string }).id}/decision`)
        .set('Cookie', modCookie)
        .send({ action: 'RESTRICT_POSTCARD' })
        .expect(200);

      const secondExport = await server().get(exportPath(ctx)).set('Cookie', ctx.owner.cookie).expect(200);
      const secondSerialized = JSON.stringify(secondExport.body);
      expect(secondSerialized).not.toContain('TREASURED_POSTCARD_BODY_ALPHA');
      const refItem = (
        secondExport.body as {
          items: Array<{ itemType: string; available: boolean; redacted: boolean; body: string }>;
        }
      ).items.find((item) => item.itemType === 'POSTCARD_REF');
      expect(refItem).toMatchObject({
        itemType: 'POSTCARD_REF',
        available: false,
        redacted: true,
      });
      expect(refItem?.body).toContain('受限');

      // 发件人（ctx.partner）视角同样实时剥离受限珍藏正文与日期
      const senderExport = await server().get(exportPath(ctx)).set('Cookie', ctx.partner.cookie).expect(200);
      const senderSerialized = JSON.stringify(senderExport.body);
      expect(senderSerialized).not.toContain('TREASURED_POSTCARD_BODY_ALPHA');
      const senderRef = (
        senderExport.body as {
          items: Array<{
            itemType: string;
            available: boolean;
            redacted: boolean;
            sentAt: string | null;
            deliveredAt: string | null;
            body: string;
          }>;
        }
      ).items.find((item) => item.itemType === 'POSTCARD_REF');
      expect(senderRef).toMatchObject({
        itemType: 'POSTCARD_REF',
        available: false,
        redacted: true,
        sentAt: null,
        deliveredAt: null,
      });
    });

    // P0-1 回归：已合册（SEALED）书册叠加单向封锁与主动结束后，封锁/结束后才到期的附页严禁导出明文
    const sealedBlockedAt = new Date('2029-03-01T00:00:00.000Z');
    await withClock(sealedBlockedAt, async () => {
      await server()
        .post('/api/v1/safety/blocks')
        .set('Cookie', ctx.owner.cookie)
        .send({ userId: ctx.partner.id })
        .expect(200);
      await prisma.userBlock.updateMany({
        where: { blockerId: ctx.owner.id, blockedId: ctx.partner.id },
        data: { createdAt: sealedBlockedAt },
      });
    });
    await withClock(new Date('2029-06-05T00:00:00.000Z'), async () => {
      for (const actor of [ctx.owner, ctx.partner]) {
        const blockedSealed = await server().get(exportPath(ctx)).set('Cookie', actor.cookie).expect(200);
        const serialized = JSON.stringify(blockedSealed.body);
        expect(serialized).toContain('UNLOCKED_SURPRISE_OK');
        expect(serialized).not.toContain('FUTURE_SURPRISE_SECRET');
        expect(serialized).not.toContain('blocked');
      }
    });
    await server()
      .delete(`/api/v1/safety/blocks/${ctx.partner.id}`)
      .set('Cookie', ctx.owner.cookie)
      .expect(204);
    const sealedEndedAt = new Date('2029-04-01T00:00:00.000Z');
    await withClock(sealedEndedAt, async () => {
      await server()
        .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/end`)
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      await prisma.sharedSpace.update({
        where: { id: ctx.spaceId },
        data: { endedAt: sealedEndedAt },
      });
    });
    await withClock(new Date('2029-06-05T00:00:00.000Z'), async () => {
      const endedSealed = await server().get(exportPath(ctx)).set('Cookie', ctx.partner.cookie).expect(200);
      const serialized = JSON.stringify(endedSealed.body);
      expect(serialized).toContain('UNLOCKED_SURPRISE_OK');
      expect(serialized).not.toContain('FUTURE_SURPRISE_SECRET');
    });
  });

  it('AC-4 FROZEN_UNSEALED 与单向封锁 CLOSED_UNSEALED 导出边界与抗探测一致', async () => {
    // 场景 A：FROZEN_UNSEALED（整理期届满未合册）
    const frozenCtx = await withClock(OPEN_AT, () => establish());
    await withClock(OPEN_AT, async () => {
      const beforeEntry = await createAndPublishEntry(frozenCtx.owner, frozenCtx, {
        title: '整理期内到期',
        content: doc([paragraph('可见一')]),
      });
      await attachSurprise({
        ctx: frozenCtx,
        author: frozenCtx.owner,
        entryId: beforeEntry,
        localDateTime: '2029-01-15T10:00',
        secretText: 'BEFORE_FROZEN_CUTOFF_OK',
        visibleText: '可见一',
      });

      const afterEntry = await createAndPublishEntry(frozenCtx.owner, frozenCtx, {
        title: '期满后才到时间',
        content: doc([paragraph('可见二')]),
      });
      await attachSurprise({
        ctx: frozenCtx,
        author: frozenCtx.owner,
        entryId: afterEntry,
        localDateTime: '2029-02-05T10:00',
        secretText: 'AFTER_FROZEN_CUTOFF_SECRET',
        visibleText: '可见二',
      });
    });

    await withClock(LOCKED_AT, async () => {
      const res = await server()
        .get(exportPath(frozenCtx))
        .set('Cookie', frozenCtx.partner.cookie)
        .expect(200);
      const body = res.body as {
        volume: { lifecycleState: string; sealedAt: string | null };
      };
      expect(body.volume.lifecycleState).toBe('FROZEN_UNSEALED');
      expect(body.volume.sealedAt).toBeNull();
      const serialized = JSON.stringify(res.body);
      expect(serialized).toContain('BEFORE_FROZEN_CUTOFF_OK');
      expect(serialized).not.toContain('AFTER_FROZEN_CUTOFF_SECRET');
    });

    // 场景 B：单向封锁降级 → CLOSED_UNSEALED（双方都可导出，绝不暴露 blocked 标记）
    const blockedCtx = await withClock(OPEN_AT, () => establish());
    await withClock(OPEN_AT, async () => {
      const preBlockEntry = await createAndPublishEntry(blockedCtx.owner, blockedCtx, {
        title: '封锁前页',
        content: doc([paragraph('封锁前可读内容')]),
      });
      await attachSurprise({
        ctx: blockedCtx,
        author: blockedCtx.owner,
        entryId: preBlockEntry,
        localDateTime: '2028-06-15T10:00',
        secretText: 'PRE_BLOCK_SURPRISE_OK',
        visibleText: '封锁前可读内容',
      });
      const postBlockEntry = await createAndPublishEntry(blockedCtx.owner, blockedCtx, {
        title: '封锁后才解锁页',
        content: doc([paragraph('正文仍可读')]),
      });
      await attachSurprise({
        ctx: blockedCtx,
        author: blockedCtx.owner,
        entryId: postBlockEntry,
        localDateTime: '2028-08-01T10:00',
        secretText: 'POST_BLOCK_SURPRISE_SECRET',
        visibleText: '正文仍可读',
      });
    });

    const blockedAt = new Date('2028-07-03T00:00:00.000Z');
    await withClock(blockedAt, async () => {
      await server()
        .post('/api/v1/safety/blocks')
        .set('Cookie', blockedCtx.owner.cookie)
        .send({ userId: blockedCtx.partner.id })
        .expect(200);
      await prisma.userBlock.updateMany({
        where: { blockerId: blockedCtx.owner.id, blockedId: blockedCtx.partner.id },
        data: { createdAt: blockedAt },
      });

      for (const actor of [blockedCtx.owner, blockedCtx.partner]) {
        const res = await server()
          .get(exportPath(blockedCtx))
          .set('Cookie', actor.cookie)
          .expect(200);
        const body = res.body as {
          volume: { lifecycleState: string; sealedAt: string | null };
        };
        expect(body.volume.lifecycleState).toBe('CLOSED_UNSEALED');
        expect(body.volume.sealedAt).toBeNull();
        const serialized = JSON.stringify(res.body);
        expect(serialized).toContain('PRE_BLOCK_SURPRISE_OK');
        expect(serialized).not.toContain('POST_BLOCK_SURPRISE_SECRET');
        expect(serialized).not.toContain('blocked');
      }

      // 非成员与管理员仍统一 404 / 401
      await server().get(exportPath(blockedCtx)).set('Cookie', blockedCtx.stranger.cookie).expect(404);
      const { cookie: adminCookie } = await seedAdminSession(app);
      await server().get(exportPath(blockedCtx)).set('Cookie', adminCookie).expect(401);

      // 解除封锁后由任一方主动 POST /end：两类 CLOSED_UNSEALED 响应键名与结构完全同构
      const blockedPayload = (
        await server().get(exportPath(blockedCtx)).set('Cookie', blockedCtx.partner.cookie).expect(200)
      ).body as Record<string, unknown>;
      await server()
        .delete(`/api/v1/safety/blocks/${blockedCtx.partner.id}`)
        .set('Cookie', blockedCtx.owner.cookie)
        .expect(204);
      await server()
        .post(`/api/v1/memories/notebooks/spaces/${blockedCtx.spaceId}/end`)
        .set('Cookie', blockedCtx.owner.cookie)
        .expect(200);
      const endedPayload = (
        await server().get(exportPath(blockedCtx)).set('Cookie', blockedCtx.partner.cookie).expect(200)
      ).body as Record<string, unknown>;
      expect(Object.keys(blockedPayload).sort()).toEqual(Object.keys(endedPayload).sort());
      expect(endedPayload.volume).toMatchObject({ lifecycleState: 'CLOSED_UNSEALED', sealedAt: null });
    });
  });
});

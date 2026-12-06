import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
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
 * ROLES-P0-09 / U-16 合册清单实时复检（真实 PostgreSQL / HTTP 黑盒）。
 *
 * RESTRICTED 珍藏：合册前排除出清单与哈希；合册后保留版位与 sealedManifestHash。
 * 期满冻结后，截止点之后才解锁的附页秘密媒体同步关闭。
 */
interface Account {
  id: string;
  cookie: string;
}

interface Ctx {
  owner: Account;
  partner: Account;
  spaceId: string;
  volumeId: string;
}

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
const OPEN_AT = new Date('2028-06-01T00:00:00.000Z');
const GRACE_AT = new Date('2029-01-10T00:00:00.000Z');
const LOCKED_AT = new Date('2029-02-10T00:00:00.000Z');
const BODY = '海风把盐留在信封上。';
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

describe('ROLES-P0-09 · 合册清单实时复检与受限珍藏（真实 HTTP 黑盒）', () => {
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
      spaceId: space.id,
      volumeId: (volume.body as { id: string }).id,
    };
  }

  const volumePath = (ctx: Ctx): string =>
    `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}`;
  const entriesPath = (ctx: Ctx): string => `${volumePath(ctx)}/entries`;

  async function sealHash(ctx: Ctx, account: Account): Promise<string> {
    const response = await server()
      .get(volumePath(ctx))
      .set('Cookie', account.cookie)
      .expect(200);
    return ((response.body as { seal: { manifestHash: string } }).seal).manifestHash;
  }

  function confirmSeal(ctx: Ctx, account: Account, manifestHash: string) {
    return server()
      .post(`${volumePath(ctx)}/seal-confirmations`)
      .set('Cookie', account.cookie)
      .send({ manifestHash });
  }

  function treasure(ctx: Ctx, account: Account, postcardId: string) {
    return server()
      .post(`${volumePath(ctx)}/postcard-references`)
      .set('Cookie', account.cookie)
      .send({ postcardId });
  }

  async function seedPostcard(senderId: string, receiverId: string): Promise<string> {
    const deliverAt = new Date(Date.now() - 60_000);
    const row = await prisma.postcard.create({
      data: {
        senderId,
        receiverId,
        body: BODY,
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

  it('AC-2 RESTRICTED 珍藏：合册前排除出清单；合册后保留 sealedManifestHash 与版位占位', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());
    const first = await seedPostcard(ctx.partner.id, ctx.owner.id);
    const second = await seedPostcard(ctx.owner.id, ctx.partner.id);

    await withClock(GRACE_AT, async () => {
      const emptyHash = await sealHash(ctx, ctx.owner);
      await treasure(ctx, ctx.owner, first).expect(201);
      expect(await sealHash(ctx, ctx.owner)).not.toBe(emptyHash);

      // 合册前受限：清单回到不含该引用的版本。
      await prisma.postcard.update({ where: { id: first }, data: { status: 'RESTRICTED' } });
      expect(await sealHash(ctx, ctx.owner)).toBe(emptyHash);

      // 用第二封信合册；合册后再受限不改写 sealedManifestHash。
      await treasure(ctx, ctx.owner, second).expect(201);
      const sealManifestHash = await sealHash(ctx, ctx.owner);
      await confirmSeal(ctx, ctx.owner, sealManifestHash).expect(200);
      await confirmSeal(ctx, ctx.partner, sealManifestHash).expect(200);
      await prisma.postcard.update({ where: { id: second }, data: { status: 'RESTRICTED' } });

      const volume = await prisma.annualVolume.findUniqueOrThrow({ where: { id: ctx.volumeId } });
      expect(volume.sealedManifestHash).toBe(sealManifestHash);
      const list = (
        await server().get(entriesPath(ctx)).set('Cookie', ctx.partner.cookie).expect(200)
      ).body as {
        postcardReferences: Array<{ available: boolean; body: string | null }>;
        pageOrder: Array<{ kind: string }>;
      };
      expect(list.postcardReferences.every((ref) => !ref.available && ref.body === null)).toBe(true);
      // 版位与阅读顺序保留。
      expect(list.pageOrder.filter((item) => item.kind === 'POSTCARD_REF')).toHaveLength(2);
    });
  });

  it('AC-6 旧哈希提交不影响最新版本持票人：保票、不清理、不发失效通知', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());
    const entry = await server()
      .post(entriesPath(ctx))
      .set('Cookie', ctx.owner.cookie)
      .send({ kind: 'DIARY', title: '一页', content: doc([paragraph('第一版正文')]) })
      .expect(201);
    const entryId = (entry.body as { id: string }).id;
    await server()
      .post(`${entriesPath(ctx)}/${entryId}/publish`)
      .set('Cookie', ctx.owner.cookie)
      .expect(200);

    await withClock(GRACE_AT, async () => {
      const h1 = await sealHash(ctx, ctx.owner);
      const current = await server()
        .get(`${entriesPath(ctx)}/${entryId}`)
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      await server()
        .patch(`${entriesPath(ctx)}/${entryId}`)
        .set('Cookie', ctx.owner.cookie)
        .send({
          expectedRevision: (current.body as { revision: number }).revision,
          content: doc([paragraph('第二版正文')]),
        })
        .expect(200);
      const h2 = await sealHash(ctx, ctx.owner);
      expect(h2).not.toBe(h1);

      // A 确认最新版本 H2；B 持旧哈希 H1 提交 → 409。
      await confirmSeal(ctx, ctx.owner, h2).expect(200);
      const stale = await confirmSeal(ctx, ctx.partner, h1);
      expect(stale.status).toBe(409);
      expect((stale.body as { code: string }).code).toBe('SEAL_VERSION_CHANGED');

      // A 的票保留（只清理旧版本票），且不收到失效提醒。
      const rows = await prisma.volumeSealConfirmation.findMany({
        where: { volumeId: ctx.volumeId },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.userId).toBe(ctx.owner.id);
      expect(rows[0]?.manifestHash).toBe(h2);
      const notifications = await server()
        .get('/api/v1/notifications')
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      expect(
        (notifications.body as { items: Array<{ kind: string }> }).items.filter(
          (item) => item.kind === 'VOLUME_SEAL_INVALIDATED',
        ),
      ).toHaveLength(0);
    });
  });

  it('AC-7 RESTRICTED 珍藏使单方确认失效：409 + 中性通知，旧票清除', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());
    const postcardId = await seedPostcard(ctx.partner.id, ctx.owner.id);
    await withClock(GRACE_AT, async () => {
      await treasure(ctx, ctx.owner, postcardId).expect(201);
      const h1 = await sealHash(ctx, ctx.owner);
      await confirmSeal(ctx, ctx.owner, h1).expect(200);

      // 管理员限制不走书页写入口：清单实时复检发现哈希变化。
      await prisma.postcard.update({ where: { id: postcardId }, data: { status: 'RESTRICTED' } });
      const stale = await confirmSeal(ctx, ctx.partner, h1);
      expect(stale.status).toBe(409);
      expect((stale.body as { code: string }).code).toBe('SEAL_VERSION_CHANGED');
      expect(await prisma.volumeSealConfirmation.count()).toBe(0);

      const notifications = await server()
        .get('/api/v1/notifications')
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      const invalidated = (
        notifications.body as { items: Array<{ kind: string; target: { type: string; id: string } }> }
      ).items.filter((item) => item.kind === 'VOLUME_SEAL_INVALIDATED');
      expect(invalidated).toHaveLength(1);
      expect(invalidated[0]?.target).toEqual({ type: 'ANNUAL_VOLUME', id: ctx.volumeId });
    });
  });

  it('AC-5 截止点后附页的秘密媒体同步关闭（字节与票据统一 404）', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());
    const upload = await uploadMedia(app, ctx.owner.cookie, PNG_BYTES, {
      fileName: 'secret.png',
      contentType: 'image/png',
    }).expect(201);
    const mediaId = (upload.body as { mediaId: string }).mediaId;

    const entry = await server()
      .post(entriesPath(ctx))
      .set('Cookie', ctx.owner.cookie)
      .send({ kind: 'DIARY', title: '有附页的一页', content: doc([paragraph('正文')]) })
      .expect(201);
    const entryId = (entry.body as { id: string }).id;
    await server()
      .post(`${entriesPath(ctx)}/${entryId}/publish`)
      .set('Cookie', ctx.owner.cookie)
      .expect(200);
    const created = await server()
      .post(`${entriesPath(ctx)}/${entryId}/surprises`)
      .set('Cookie', ctx.owner.cookie)
      .send({
        localDateTime: '2029-03-01T10:00',
        timezone: 'UTC',
        content: doc([
          paragraph('秘密正文'),
          { type: 'imageCard', attrs: { mediaId }, content: [] },
        ]),
      })
      .expect(201);
    const surpriseId = (created.body as { id: string }).id;
    const current = await server()
      .get(`${entriesPath(ctx)}/${entryId}`)
      .set('Cookie', ctx.owner.cookie)
      .expect(200);
    await server()
      .patch(`${entriesPath(ctx)}/${entryId}`)
      .set('Cookie', ctx.owner.cookie)
      .send({
        expectedRevision: (current.body as { revision: number }).revision,
        content: doc([
          paragraph('看得见的正文'),
          {
            type: 'surpriseRef',
            attrs: { surpriseId, style: 'ENVELOPE', genericLabel: '一份留给未来的心意' },
            content: [],
          },
        ]),
      })
      .expect(200);

    // 2029-02 已 LOCKED（FROZEN_UNSEALED），截止点 2029-01-31 早于解锁点。
    await withClock(LOCKED_AT, async () => {
      await server()
        .get(`/api/v1/media/assets/${mediaId}/bytes?surpriseId=${surpriseId}`)
        .set('Cookie', ctx.partner.cookie)
        .expect(404);
      await server()
        .post('/api/v1/memories/notebooks/media/tickets')
        .set('Cookie', ctx.partner.cookie)
        .send({ mediaId, surpriseId })
        .expect(404);
    });
  });
});
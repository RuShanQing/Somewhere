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
} from './helpers';

/**
 * MEM2-09 年度冻结与双人同版本合册（真实 PostgreSQL / HTTP 黑盒）。
 *
 * 年册年份由创建时的注入时钟决定；先用 2028 建立年册，再把时钟推进到
 * 2029-01（GRACE）或 2029-02（LOCKED），从公开端点观察写关闭与合册。
 */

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

interface SealBody {
  manifestHash: string;
  canConfirm: boolean;
  confirmedByMe: boolean;
  counterpartConfirmed: boolean;
  sealedAt: string | null;
}

interface VolumeBody {
  id: string;
  stage: string;
  lifecycleState: string;
  seal: SealBody | null;
}

interface EntryBody {
  id: string;
  state: string;
  revision: number;
  title: string;
}

interface EntryListBody {
  items: EntryBody[];
  postcardReferences: Array<{ id: string; available: boolean; body: string | null }>;
  pageOrder: Array<{ kind: string; id: string }>;
}

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
interface TestClock {
  now(): Date;
}

const BODY = '海风把盐留在信封上。';
let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

function doc(text: string): Record<string, unknown> {
  return {
    schemaVersion: 1,
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

describe('MEM2-09 · 年度冻结与双人同版本合册（真实 HTTP 黑盒）', () => {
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

  async function withClock<T>(now: Date, run: () => Promise<T>): Promise<T> {
    const clock = app.get<TestClock | undefined>(CLOCK, { strict: false });
    if (!clock) {
      throw new Error('服务端时钟未注入：年册阶段还不能按注入时间验证');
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

  function volumesPath(ctx: Pick<Ctx, 'spaceId'>): string {
    return `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes`;
  }

  function volumePath(ctx: Pick<Ctx, 'spaceId' | 'volumeId'>): string {
    return `${volumesPath(ctx)}/${ctx.volumeId}`;
  }

  function entriesPath(ctx: Pick<Ctx, 'spaceId' | 'volumeId'>): string {
    return `${volumePath(ctx)}/entries`;
  }

  function createEntry(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    input: { kind?: string; title: string; content: Record<string, unknown> },
  ) {
    return server()
      .post(entriesPath(ctx))
      .set('Cookie', account.cookie)
      .send({ kind: input.kind ?? 'DIARY', title: input.title, content: input.content });
  }

  function patchEntry(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    entryId: string,
    body: object,
  ) {
    return server()
      .patch(`${entriesPath(ctx)}/${entryId}`)
      .set('Cookie', account.cookie)
      .send(body);
  }

  function publishEntry(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    entryId: string,
  ) {
    return server()
      .post(`${entriesPath(ctx)}/${entryId}/publish`)
      .set('Cookie', account.cookie);
  }

  function listEntries(account: Account, ctx: Pick<Ctx, 'spaceId' | 'volumeId'>) {
    return server().get(entriesPath(ctx)).set('Cookie', account.cookie);
  }

  function detail(account: Account, ctx: Pick<Ctx, 'spaceId' | 'volumeId'>) {
    return server().get(volumePath(ctx)).set('Cookie', account.cookie);
  }

  function confirmSeal(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    manifestHash: string,
  ) {
    return server()
      .post(`${volumePath(ctx)}/seal-confirmations`)
      .set('Cookie', account.cookie)
      .send({ manifestHash });
  }

  function treasure(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    postcardId: string,
  ) {
    return server()
      .post(`${volumePath(ctx)}/postcard-references`)
      .set('Cookie', account.cookie)
      .send({ postcardId });
  }

  async function seedPostcard(input: {
    senderId: string;
    receiverId: string;
    status?: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED';
  }): Promise<string> {
    const status = input.status ?? 'DELIVERED';
    const deliverAt = new Date(Date.now() - 60_000);
    const row = await prisma.postcard.create({
      data: {
        senderId: input.senderId,
        receiverId: input.receiverId,
        body: BODY,
        status,
        originCityId: cityA,
        destinationCityId: cityB,
        sentAt: new Date(deliverAt.getTime() - 86_400_000),
        deliverAt,
        deliveredAt: status === 'DELIVERED' ? deliverAt : null,
      },
      select: { id: true },
    });
    return row.id;
  }

  async function sealedFixture(): Promise<Ctx> {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    const entry = await createEntry(ctx.owner, ctx, {
      title: '第一页',
      content: doc('海边的第一页'),
    }).expect(201);
    await publishEntry(ctx.owner, ctx, (entry.body as EntryBody).id).expect(200);
    return ctx;
  }

  it('AC-1/AC-3 LOCKED 后 4 条写路径全部 409，读取与珍藏占位仍可用', async () => {
    const ctx = await sealedFixture();
    const draft = await createEntry(ctx.owner, ctx, {
      title: '冻结前草稿',
      content: doc('草稿'),
    }).expect(201);
    const firstPostcard = await seedPostcard({
      senderId: ctx.owner.id,
      receiverId: ctx.partner.id,
    });
    await treasure(ctx.owner, ctx, firstPostcard).expect(201);
    const secondPostcard = await seedPostcard({
      senderId: ctx.partner.id,
      receiverId: ctx.owner.id,
    });

    const published = (await listEntries(ctx.owner, ctx).expect(200)).body as EntryListBody;
    const publishedEntry = published.items.find((item) => item.state === 'PUBLISHED');
    expect(publishedEntry).toBeTruthy();
    const draftsBefore = await prisma.notebookEntry.count({ where: { state: 'DRAFT' } });
    const refsBefore = await prisma.postcardReference.count();

    await withClock(new Date('2029-02-10T00:00:00.000Z'), async () => {
      const detailBody = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(detailBody.stage).toBe('LOCKED');
      expect(detailBody.seal?.sealedAt ?? null).toBeNull();

      const createBlocked = await createEntry(ctx.owner, ctx, {
        title: '冻结后新页',
        content: doc('不能写'),
      });
      expect(createBlocked.status).toBe(409);
      expect((createBlocked.body as { code: string }).code).toBe('ANNUAL_VOLUME_LOCKED');

      const patchBlocked = await patchEntry(ctx.owner, ctx, publishedEntry!.id, {
        expectedRevision: publishedEntry!.revision,
        title: '冻结后改标题',
      });
      expect(patchBlocked.status).toBe(409);
      expect((patchBlocked.body as { code: string }).code).toBe('ANNUAL_VOLUME_LOCKED');

      const publishBlocked = await publishEntry(
        ctx.owner,
        ctx,
        (draft.body as EntryBody).id,
      );
      expect(publishBlocked.status).toBe(409);
      expect((publishBlocked.body as { code: string }).code).toBe('ANNUAL_VOLUME_LOCKED');

      const treasureBlocked = await treasure(ctx.owner, ctx, secondPostcard);
      expect(treasureBlocked.status).toBe(409);
      expect((treasureBlocked.body as { code: string }).code).toBe('ANNUAL_VOLUME_LOCKED');

      const bindingBlocked = await server()
        .patch(`${volumePath(ctx)}/binding`)
        .set('Cookie', ctx.owner.cookie)
        .send({ coverPreset: 'sage', title: '冻结后装帧' });
      expect(bindingBlocked.status).toBe(409);
      expect((bindingBlocked.body as { code: string }).code).toBe('ANNUAL_VOLUME_LOCKED');

      // 读取全部保留：条目、珍藏引用与服务端 pageOrder 仍然可读。
      const readable = (await listEntries(ctx.partner, ctx).expect(200)).body as EntryListBody;
      expect(readable.items.some((item) => item.id === publishedEntry!.id)).toBe(true);
      expect(readable.postcardReferences[0]?.available).toBe(true);
      expect(readable.postcardReferences[0]?.body).toBe(BODY);
      expect(readable.pageOrder.some((item) => item.kind === 'POSTCARD_REF')).toBe(true);
      expect((await server().get(volumesPath(ctx)).set('Cookie', ctx.partner.cookie).expect(200)).body)
        .toBeTruthy();
    });

    expect(await prisma.notebookEntry.count({ where: { state: 'DRAFT' } })).toBe(draftsBefore);
    expect(await prisma.postcardReference.count()).toBe(refsBefore);
  });

  it('AC-2 一票不能封存；GRACE 内双方同版本确认才写 sealedAt，stage 不变', async () => {
    const ctx = await sealedFixture();
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(before.stage).toBe('GRACE');
      expect(before.seal?.canConfirm).toBe(true);
      expect(before.seal?.sealedAt).toBeNull();
      const hash = before.seal!.manifestHash;

      const first = (await confirmSeal(ctx.owner, ctx, hash).expect(200)).body as VolumeBody;
      expect(first.seal?.confirmedByMe).toBe(true);
      expect(first.seal?.counterpartConfirmed).toBe(false);
      expect(first.seal?.sealedAt).toBeNull();

      const partnerView = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
      expect(partnerView.seal?.confirmedByMe).toBe(false);
      expect(partnerView.seal?.counterpartConfirmed).toBe(true);
      expect(await prisma.volumeSealConfirmation.count()).toBe(1);

      const sealed = (await confirmSeal(ctx.partner, ctx, hash).expect(200)).body as VolumeBody;
      expect(sealed.stage).toBe('GRACE');
      expect(sealed.seal?.sealedAt).toBeTruthy();
      expect(sealed.seal?.canConfirm).toBe(false);

      const ownerView = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(ownerView.stage).toBe('GRACE');
      expect(ownerView.seal?.sealedAt).toBe(sealed.seal?.sealedAt);
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(1);

      const writeAfterSeal = await createEntry(ctx.owner, ctx, {
        title: '合册后',
        content: doc('不能写'),
      });
      expect(writeAfterSeal.status).toBe(409);
      expect((writeAfterSeal.body as { code: string }).code).toBe('ANNUAL_VOLUME_SEALED');

      const bindingAfterSeal = await server()
        .patch(`${volumePath(ctx)}/binding`)
        .set('Cookie', ctx.partner.cookie)
        .send({ coverPreset: 'lavender' });
      expect(bindingAfterSeal.status).toBe(409);
      expect((bindingAfterSeal.body as { code: string }).code).toBe('ANNUAL_VOLUME_SEALED');
    });
  });

  it('AC-2 影响 manifest 的编辑使旧确认失效，不封存；重新确认当前版本才合册', async () => {
    const ctx = await sealedFixture();
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      const oldHash = before.seal!.manifestHash;
      await confirmSeal(ctx.owner, ctx, oldHash).expect(200);

      const entries = (await listEntries(ctx.owner, ctx).expect(200)).body as EntryListBody;
      const entry = entries.items[0]!;
      await patchEntry(ctx.owner, ctx, entry.id, {
        expectedRevision: entry.revision,
        content: doc('改过正文'),
      }).expect(200);

      const changed = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
      expect(changed.seal!.manifestHash).not.toBe(oldHash);
      const stale = await confirmSeal(ctx.partner, ctx, oldHash);
      expect(stale.status).toBe(409);
      expect((stale.body as { code: string }).code).toBe('SEAL_VERSION_CHANGED');
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(0);

      const ownerView = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(ownerView.seal?.confirmedByMe).toBe(false);
      expect(ownerView.seal?.counterpartConfirmed).toBe(false);

      const newHash = changed.seal!.manifestHash;
      await confirmSeal(ctx.owner, ctx, newHash).expect(200);
      await confirmSeal(ctx.partner, ctx, newHash).expect(200);
      const sealed = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(sealed.seal?.sealedAt).toBeTruthy();
    });
  });

  it('AC-4 两位成员并发确认只产生一个 sealedAt；同一成员并发只留一张票', async () => {
    const ctx = await sealedFixture();
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      const hash = before.seal!.manifestHash;
      const [first, second] = await Promise.all([
        confirmSeal(ctx.owner, ctx, hash),
        confirmSeal(ctx.partner, ctx, hash),
      ]);
      expect([first.status, second.status]).toEqual([200, 200]);
      expect(await prisma.volumeSealConfirmation.count()).toBe(2);
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(1);
      const sealed = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(sealed.seal?.sealedAt).toBeTruthy();
    });

    await resetDatabase(app);
    const fresh = await sealedFixture();
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(fresh.owner, fresh).expect(200)).body as VolumeBody;
      const hash = before.seal!.manifestHash;
      const results = await Promise.all(
        Array.from({ length: 5 }, () => confirmSeal(fresh.owner, fresh, hash)),
      );
      expect(results.every((item) => item.status === 200)).toBe(true);
      expect(await prisma.volumeSealConfirmation.count()).toBe(1);
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(0);
    });
  });

  it('AC-4 作者未发布草稿不泄露、不进入 manifest，也不阻断合册', async () => {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const empty = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      const hashBefore = empty.seal!.manifestHash;

      await createEntry(ctx.owner, ctx, { title: '只属于我', content: doc('草稿正文') }).expect(201);
      const afterDraft = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
      expect(afterDraft.seal!.manifestHash).toBe(hashBefore);

      const partnerEntries = (await listEntries(ctx.partner, ctx).expect(200))
        .body as EntryListBody;
      expect(partnerEntries.items).toHaveLength(0);
      const ownerEntries = (await listEntries(ctx.owner, ctx).expect(200)).body as EntryListBody;
      expect(ownerEntries.items).toHaveLength(1);
      expect(ownerEntries.items[0]?.state).toBe('DRAFT');

      await confirmSeal(ctx.owner, ctx, hashBefore).expect(200);
      await confirmSeal(ctx.partner, ctx, hashBefore).expect(200);
      const sealed = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(sealed.seal?.sealedAt).toBeTruthy();

      const draftId = ownerEntries.items[0]!.id;
      const publishBlocked = await publishEntry(ctx.owner, ctx, draftId);
      expect(publishBlocked.status).toBe(409);
      expect((publishBlocked.body as { code: string }).code).toBe('ANNUAL_VOLUME_SEALED');
      expect((await listEntries(ctx.partner, ctx).expect(200)).body as EntryListBody).toMatchObject({
        items: [],
      });
    });
  });

  it('AC-5 合册不替代封锁与源信失权：读取仍动态收窄并显示安全占位', async () => {
    const ctx = await sealedFixture();
    const postcard = await seedPostcard({ senderId: ctx.owner.id, receiverId: ctx.partner.id });
    await treasure(ctx.owner, ctx, postcard).expect(201);

    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      const hash = before.seal!.manifestHash;
      await confirmSeal(ctx.owner, ctx, hash).expect(200);
      await confirmSeal(ctx.partner, ctx, hash).expect(200);

      await prisma.postcard.update({
        where: { id: postcard },
        data: { status: 'RESTRICTED' },
      });
      const entries = (await listEntries(ctx.partner, ctx).expect(200)).body as EntryListBody;
      expect(entries.postcardReferences[0]?.available).toBe(false);
      expect(entries.postcardReferences[0]?.body).toBeNull();

      await server()
        .post('/api/v1/safety/blocks')
        .set('Cookie', ctx.owner.cookie)
        .send({ userId: ctx.partner.id })
        .expect(200);
      // U-16：封锁按已结束只读呈现；已合册的 SEALED 事实与印章保留。
      for (const actor of [ctx.owner, ctx.partner]) {
        const blockedDetail = (await detail(actor, ctx).expect(200)).body as VolumeBody;
        expect(blockedDetail.lifecycleState).toBe('SEALED');
        expect(blockedDetail.seal?.sealedAt).toBeTruthy();
      }
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(1);
    });
  });

  it('AC-3 第三人、跨书房与非成员确认一律 404；OPEN 阶段不能合册', async () => {
    const ctx = await sealedFixture();
    const other = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());

    const open = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
    expect(open.stage).toBe('OPEN');
    expect(open.seal).toBeNull();
    const openConfirm = await confirmSeal(ctx.owner, ctx, 'a'.repeat(64));
    expect(openConfirm.status).toBe(409);
    expect((openConfirm.body as { code: string }).code).toBe('ANNUAL_VOLUME_CONFLICT');

    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;
      expect((await confirmSeal(ctx.stranger, ctx, hash)).status).toBe(404);
      expect(
        (
          await server()
            .post(`${volumesPath({ spaceId: other.spaceId })}/${ctx.volumeId}/seal-confirmations`)
            .set('Cookie', other.owner.cookie)
            .send({ manifestHash: hash })
        ).status,
      ).toBe(404);
    });
  });
});

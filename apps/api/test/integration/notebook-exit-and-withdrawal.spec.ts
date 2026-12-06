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
  sessionCookiePair,
  startTestApp,
  uploadMedia,
} from './helpers';

/**
 * MEM2-10 退出书房、作者撤回与历史只读（真实 PostgreSQL / HTTP 黑盒）。
 *
 * 年册年份由创建时的注入时钟决定：先在 2028 建册，再把时钟推进到 2029-01（GRACE）
 * 或 2029-02（LOCKED）观察冻结 / 合册与结束书房、作者撤回的叠加行为。
 *
 * 竞态用「可控事务屏障」验证：测试自己持有一个已锁住 shared_spaces 行的事务，
 * 让真实 HTTP 请求卡在锁上，再决定何时提交，而不是只靠 Promise.all 重复请求。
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
  seal: SealBody | null;
  stats: { publishedEntryCount: number };
}

interface EntryBody {
  id: string;
  state: string;
  revision: number;
  title: string;
  body: string;
  content: Record<string, unknown>;
  eventDate: string | null;
  withdrawn: boolean;
  withdrawnAt: string | null;
}

interface EntryListBody {
  items: EntryBody[];
  postcardReferences: Array<{ id: string; available: boolean; body: string | null }>;
  pageOrder: Array<{ kind: string; id: string }>;
}

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const MARKER = '荧光贝壳标记QMARK';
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

function docWithImage(mediaId: string, text: string): Record<string, unknown> {
  return {
    schemaVersion: 1,
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text }] },
      { type: 'imageCard', attrs: { mediaId, caption: '一张测试图片' } },
    ],
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('MEM2-10 · 退出书房、作者撤回与历史只读（真实 HTTP 黑盒）', () => {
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

  interface TestClock {
    now(): Date;
  }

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

  /** 建立书房并开启当年年册；双方账号与第三人一起返回。 */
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

  function publishEntry(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    entryId: string,
  ) {
    return server()
      .post(`${entriesPath(ctx)}/${entryId}/publish`)
      .set('Cookie', account.cookie);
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

  function withdrawEntry(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    entryId: string,
  ) {
    return server()
      .post(`${entriesPath(ctx)}/${entryId}/withdraw`)
      .set('Cookie', account.cookie);
  }

  function getEntry(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    entryId: string,
  ) {
    return server()
      .get(`${entriesPath(ctx)}/${entryId}`)
      .set('Cookie', account.cookie);
  }

  function listEntries(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    query = '',
  ) {
    return server().get(`${entriesPath(ctx)}${query}`).set('Cookie', account.cookie);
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

  function endSpace(account: Account, ctx: Pick<Ctx, 'spaceId'>) {
    return server()
      .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/end`)
      .set('Cookie', account.cookie);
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

  async function seedPostcard(senderId: string, receiverId: string): Promise<string> {
    const deliverAt = new Date(Date.now() - 60_000);
    const row = await prisma.postcard.create({
      data: {
        senderId,
        receiverId,
        body: '海风把盐留在信封上。',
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

  async function publishEntryWithText(
    ctx: Ctx,
    account: Account,
    title: string,
    text: string,
  ): Promise<EntryBody> {
    const created = await createEntry(account, ctx, { title, content: doc(text) }).expect(201);
    const entry = created.body as EntryBody;
    await publishEntry(account, ctx, entry.id).expect(200);
    return entry;
  }

  /** 2028 建册 + 一篇已发布书页，用于 GRACE / LOCKED 场景。 */
  async function frozenFixture(): Promise<Ctx> {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    await publishEntryWithText(ctx, ctx.owner, '第一页', '海边的第一页');
    return ctx;
  }

  /**
   * 可控事务屏障：测试自己锁住 shared_spaces 行并（可选）写入 ENDED，再放行真实请求。
   * 返回的 Promise 在屏障释放后完成；`run` 里的请求会先卡在行锁上。
   */
  async function whileSpaceLocked<T>(
    spaceId: string,
    run: () => Promise<T>,
    options: { markEnded?: boolean } = {},
  ): Promise<T> {
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    let acquired!: () => void;
    const acquiredSignal = new Promise<void>((resolve) => {
      acquired = resolve;
    });

    const holding = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`
          SELECT "id" FROM "shared_spaces" WHERE "id" = ${spaceId}::uuid FOR UPDATE
        `;
        if (options.markEnded === true) {
          await tx.$executeRaw`
            UPDATE "shared_spaces"
            SET "state" = 'ENDED', "ended_at" = NOW()
            WHERE "id" = ${spaceId}::uuid
          `;
        }
        acquired();
        await gate;
      },
      { maxWait: 10_000, timeout: 30_000 },
    );

    await acquiredSignal;
    const pending = run();
    // 让真实请求先进入队列并卡在锁上，再由测试决定提交顺序。
    await sleep(200);
    releaseGate();
    await holding;
    return pending;
  }

  function expectCode(response: request.Response, status: number, code: string): void {
    expect(response.status).toBe(status);
    expect((response.body as { code?: string }).code).toBe(code);
  }

  it('AC-1 ENDED 后 5 条写面全部 409，双方读取保留', async () => {
    const ctx = await establish();
    const published = await publishEntryWithText(ctx, ctx.owner, '结束前的一页', '正文留在书里');
    const draft = await createEntry(ctx.owner, ctx, {
      title: '只属于我的草稿',
      content: doc('草稿正文'),
    }).expect(201);
    const postcard = await seedPostcard(ctx.owner.id, ctx.partner.id);
    await treasure(ctx.owner, ctx, postcard).expect(201);

    const ended = await endSpace(ctx.partner, ctx).expect(200);
    expect((ended.body as { state: string }).state).toBe('ENDED');
    expect((ended.body as { endedAt: string | null }).endedAt).toBeTruthy();

    const entriesBefore = await prisma.notebookEntry.count();
    const refsBefore = await prisma.postcardReference.count();

    expectCode(
      await createEntry(ctx.owner, ctx, { title: '结束后新页', content: doc('不能写') }),
      409,
      'SHARED_SPACE_ENDED',
    );
    expectCode(
      await patchEntry(ctx.owner, ctx, published.id, {
        expectedRevision: published.revision,
        title: '结束后改标题',
      }),
      409,
      'SHARED_SPACE_ENDED',
    );
    expectCode(
      await publishEntry(ctx.owner, ctx, (draft.body as EntryBody).id),
      409,
      'SHARED_SPACE_ENDED',
    );
    expectCode(
      await treasure(ctx.owner, ctx, await seedPostcard(ctx.partner.id, ctx.owner.id)),
      409,
      'SHARED_SPACE_ENDED',
    );
    expectCode(
      await server()
        .post(volumesPath(ctx))
        .set('Cookie', ctx.owner.cookie)
        .send({}),
      409,
      'SHARED_SPACE_ENDED',
    );

    // 读取保留：书架 / 目录 / 条目 / 珍藏对双方都仍可读。
    await detail(ctx.owner, ctx).expect(200);
    await detail(ctx.partner, ctx).expect(200);
    await server().get(volumesPath(ctx)).set('Cookie', ctx.partner.cookie).expect(200);
    const list = (await listEntries(ctx.partner, ctx).expect(200)).body as EntryListBody;
    expect(list.items.some((item) => item.id === published.id)).toBe(true);
    expect(list.postcardReferences[0]?.available).toBe(true);
    expect(list.postcardReferences[0]?.body).toBe('海风把盐留在信封上。');

    expect(await prisma.notebookEntry.count()).toBe(entriesBefore);
    expect(await prisma.postcardReference.count()).toBe(refsBefore);
  });

  it('AC-2 ENDED + 非 SEALED：如实显示未合册，不生成任何合册事实', async () => {
    const ctx = await frozenFixture();
    await withClock(new Date('2029-02-10T00:00:00.000Z'), async () => {
      await endSpace(ctx.owner, ctx).expect(200);

      const body = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
      expect(body.stage).toBe('LOCKED');
      expect(body.seal?.sealedAt ?? null).toBeNull();
      expect(body.seal?.canConfirm).toBe(false);

      expectCode(
        await confirmSeal(ctx.partner, ctx, body.seal?.manifestHash ?? 'a'.repeat(64)),
        409,
        'SHARED_SPACE_ENDED',
      );
      expect(await prisma.volumeSealConfirmation.count()).toBe(0);
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(0);
    });
  });

  it('AC-2 ENDED + SEALED：真实印章保留，写入口关闭', async () => {
    const ctx = await frozenFixture();
    let sealedAt: string | null = null;
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      const hash = before.seal!.manifestHash;
      await confirmSeal(ctx.owner, ctx, hash).expect(200);
      const sealed = (await confirmSeal(ctx.partner, ctx, hash).expect(200)).body as VolumeBody;
      sealedAt = sealed.seal?.sealedAt ?? null;
      expect(sealedAt).toBeTruthy();
    });

    await endSpace(ctx.owner, ctx).expect(200);

    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const body = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
      expect(body.seal?.sealedAt).toBe(sealedAt);

      expectCode(
        await createEntry(ctx.owner, ctx, { title: '结束后', content: doc('不能写') }),
        409,
        'SHARED_SPACE_ENDED',
      );
      expectCode(
        await treasure(ctx.owner, ctx, await seedPostcard(ctx.partner.id, ctx.owner.id)),
        409,
        'SHARED_SPACE_ENDED',
      );
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(1);
    });
  });

  it('AC-3 作者撤回：对方只拿到安全占位，作者仍可读原文，目录结构保留', async () => {
    const ctx = await establish();
    const entry = await publishEntryWithText(ctx, ctx.owner, `${MARKER} 标题`, `${MARKER} 正文`);

    const withdrawn = await withdrawEntry(ctx.owner, ctx, entry.id).expect(200);
    expect(withdrawn.body as EntryBody).toMatchObject({
      id: entry.id,
      withdrawn: true,
      title: `${MARKER} 标题`,
      body: `${MARKER} 正文`,
    });
    expect((withdrawn.body as EntryBody).withdrawnAt).toBeTruthy();

    const partnerList = (await listEntries(ctx.partner, ctx).expect(200)).body as EntryListBody;
    const placeholder = partnerList.items.find((item) => item.id === entry.id)!;
    expect(placeholder.withdrawn).toBe(true);
    expect(placeholder.title).toBe('');
    expect(placeholder.body).toBe('');
    expect(placeholder.eventDate).toBeNull();
    expect(placeholder.content).toEqual({ schemaVersion: 1, type: 'doc', content: [] });
    // 结构标识仍留在阅读顺序里。
    expect(partnerList.pageOrder).toContainEqual({ kind: 'ENTRY', id: entry.id });
    expect(JSON.stringify(partnerList)).not.toContain(MARKER);

    // 详情不给占位：对方 404，作者仍可读自己的原文。
    await getEntry(ctx.partner, ctx, entry.id).expect(404);
    const own = (await getEntry(ctx.owner, ctx, entry.id).expect(200)).body as EntryBody;
    expect(own.body).toContain(MARKER);
    expect(own.withdrawn).toBe(true);

    // 书架统计不再计入撤回页。
    const volume = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
    expect(volume.stats.publishedEntryCount).toBe(0);
  });

  it('AC-3 搜索不能命中别人已撤回的正文', async () => {
    const ctx = await establish();
    const entry = await publishEntryWithText(ctx, ctx.owner, '一页', `${MARKER} 只在撤回前存在`);
    await withdrawEntry(ctx.owner, ctx, entry.id).expect(200);

    const partnerSearch = (await listEntries(ctx.partner, ctx, `?query=${encodeURIComponent(MARKER)}`)
      .expect(200)) as request.Response;
    expect((partnerSearch.body as EntryListBody).items).toHaveLength(0);

    const ownSearch = (await listEntries(ctx.owner, ctx, `?query=${encodeURIComponent(MARKER)}`)
      .expect(200)) as request.Response;
    expect((ownSearch.body as EntryListBody).items.some((item) => item.id === entry.id)).toBe(true);
  });

  it('AC-3 撤回与媒体撤销同一提交：对方字节 / 缩略图 / 票据全部 404', async () => {
    const ctx = await establish();
    const uploaded = await uploadMedia(app, ctx.owner.cookie, PNG_BYTES, {
      fileName: 'page.png',
      contentType: 'image/png',
    }).expect(201);
    const mediaId = (uploaded.body as { mediaId: string }).mediaId;

    const created = await createEntry(ctx.owner, ctx, {
      title: '带图片的一页',
      content: docWithImage(mediaId, '图片说明'),
    }).expect(201);
    const entryId = (created.body as EntryBody).id;
    await publishEntry(ctx.owner, ctx, entryId).expect(200);

    const bytesPath = (query: string) => `/api/v1/media/assets/${mediaId}/bytes${query}`;
    await server()
      .get(bytesPath(`?entryId=${entryId}`))
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    await server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', ctx.partner.cookie)
      .send({ mediaId, entryId })
      .expect(201);

    await withdrawEntry(ctx.owner, ctx, entryId).expect(200);

    await server()
      .get(bytesPath(`?entryId=${entryId}`))
      .set('Cookie', ctx.partner.cookie)
      .expect(404);
    await server()
      .get(bytesPath(`?entryId=${entryId}&variant=thumbnail`))
      .set('Cookie', ctx.partner.cookie)
      .expect(404);
    await server()
      .post('/api/v1/memories/notebooks/media/tickets')
      .set('Cookie', ctx.partner.cookie)
      .send({ mediaId, entryId })
      .expect(404);

    // 作者本人的私有媒体仍可读（不带 entryId 走所有者分支）。
    await server()
      .get(bytesPath(''))
      .set('Cookie', ctx.owner.cookie)
      .expect(200);
    expect(await prisma.mediaContext.count({ where: { entryId } })).toBe(0);
  });

  it('AC-3 撤回后的页不能再编辑或重新发布；重复撤回幂等', async () => {
    const ctx = await establish();
    const entry = await publishEntryWithText(ctx, ctx.owner, '一页', '正文');
    const first = (await withdrawEntry(ctx.owner, ctx, entry.id).expect(200)).body as EntryBody;

    expectCode(
      await patchEntry(ctx.owner, ctx, entry.id, {
        expectedRevision: first.revision,
        title: '想改回来',
      }),
      409,
      'NOTEBOOK_ENTRY_WITHDRAWN',
    );
    expectCode(
      await publishEntry(ctx.owner, ctx, entry.id),
      409,
      'NOTEBOOK_ENTRY_WITHDRAWN',
    );

    const second = (await withdrawEntry(ctx.owner, ctx, entry.id).expect(200)).body as EntryBody;
    expect(second.withdrawnAt).toBe(first.withdrawnAt);
    expect(second.revision).toBe(first.revision);
  });

  it('AC-3 合册前撤回会改变 manifestHash，使旧确认失效', async () => {
    const ctx = await frozenFixture();
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      const oldHash = before.seal!.manifestHash;
      await confirmSeal(ctx.owner, ctx, oldHash).expect(200);
      const entries = (await listEntries(ctx.owner, ctx).expect(200)).body as EntryListBody;
      const entryId = entries.items[0]!.id;

      await withdrawEntry(ctx.owner, ctx, entryId).expect(200);

      const after = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
      expect(after.seal!.manifestHash).not.toBe(oldHash);
      expectCode(
        await confirmSeal(ctx.partner, ctx, oldHash),
        409,
        'SEAL_VERSION_CHANGED',
      );
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(0);

      // 重新确认当前版本才合册；撤回页不进入已确认版本。
      const newHash = after.seal!.manifestHash;
      await confirmSeal(ctx.owner, ctx, newHash).expect(200);
      await confirmSeal(ctx.partner, ctx, newHash).expect(200);
      const sealed = await prisma.annualVolume.findFirstOrThrow();
      expect(sealed.sealedAt).not.toBeNull();
      expect(sealed.sealedManifestHash).toBe(newHash);
    });
  });

  it('AC-3 撤回权限：他人作品 / 不存在 404，自己的草稿 409', async () => {
    const ctx = await establish();
    const entry = await publishEntryWithText(ctx, ctx.owner, '一页', '正文');
    const draft = await createEntry(ctx.owner, ctx, { title: '草稿', content: doc('草稿') }).expect(
      201,
    );

    await withdrawEntry(ctx.partner, ctx, entry.id).expect(404);
    await withdrawEntry(ctx.stranger, ctx, entry.id).expect(404);
    await withdrawEntry(ctx.owner, ctx, randomUUID()).expect(404);
    expectCode(
      await withdrawEntry(ctx.owner, ctx, (draft.body as EntryBody).id),
      409,
      'NOTEBOOK_ENTRY_CONFLICT',
    );
    // 没有因此产生任何撤回时间。
    expect(await prisma.notebookEntry.count({ where: { withdrawnAt: { not: null } } })).toBe(0);
  });

  it('AC-4/U-16 封锁不影响作者撤回自己的作品，普通读取按已结束只读降级', async () => {
    const ctx = await establish();
    const mine = await publishEntryWithText(ctx, ctx.partner, '对方写的一页', '对方写下的正文');
    const second = await publishEntryWithText(ctx, ctx.partner, '另一页', '另一页正文');

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', ctx.owner.cookie)
      .send({ userId: ctx.partner.id })
      .expect(200);

    // U-16：普通读取不再 404，双方按 CLOSED_UNSEALED 只读浏览历史已发布内容。
    for (const actor of [ctx.owner, ctx.partner]) {
      const list = (await listEntries(actor, ctx).expect(200)).body as EntryListBody;
      expect(list.items.map((item) => item.id).sort()).toEqual([mine.id, second.id].sort());
    }
    // 但被封锁的一方仍能撤回自己的作品（隐私权不取决于对方是否解除封锁）。
    const withdrawn = await withdrawEntry(ctx.partner, ctx, mine.id).expect(200);
    expect((withdrawn.body as EntryBody).withdrawn).toBe(true);
    expect(await prisma.notebookEntry.count({ where: { withdrawnAt: { not: null } } })).toBe(1);
    // 非作者（即使是发起封锁的一方）不能撤回别人的页。
    await withdrawEntry(ctx.owner, ctx, second.id).expect(404);
    expect(await prisma.notebookEntry.count({ where: { withdrawnAt: { not: null } } })).toBe(1);
  });

  it('AC-4 撤回不等于删除：合册后撤回保留 sealedAt，封锁优先且解除后不复活正文', async () => {
    const ctx = await frozenFixture();
    let entryId = '';
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const entries = (await listEntries(ctx.owner, ctx).expect(200)).body as EntryListBody;
      entryId = entries.items[0]!.id;
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;
      await confirmSeal(ctx.owner, ctx, hash).expect(200);
      await confirmSeal(ctx.partner, ctx, hash).expect(200);

      const sealedBefore = await prisma.annualVolume.findFirstOrThrow();
      const withdrawn = (await withdrawEntry(ctx.owner, ctx, entryId).expect(200))
        .body as EntryBody;
      expect(withdrawn.withdrawn).toBe(true);
      expect(await prisma.notebookEntry.count({ where: { id: entryId } })).toBe(1);
      const volume = await prisma.annualVolume.findFirstOrThrow();
      expect(volume.sealedAt?.getTime()).toBe(sealedBefore.sealedAt?.getTime());
      // 合册后的撤回不改写已存的版本标识。
      expect(volume.sealedManifestHash).toBe(sealedBefore.sealedManifestHash);

      await server()
        .post('/api/v1/safety/blocks')
        .set('Cookie', ctx.partner.cookie)
        .send({ userId: ctx.owner.id })
        .expect(200);
      // U-16：封锁期间按已结束只读呈现（已合册保留 SEALED），不再 404 暴露封锁。
      for (const actor of [ctx.owner, ctx.partner]) {
        const blockedDetail = (await detail(actor, ctx).expect(200)).body as VolumeBody;
        expect(blockedDetail.seal?.sealedAt).toBeTruthy();
      }

      await server()
        .delete(`/api/v1/safety/blocks/${ctx.owner.id}`)
        .set('Cookie', ctx.partner.cookie)
        .expect(204);

      const after = (await listEntries(ctx.partner, ctx).expect(200)).body as EntryListBody;
      const page = after.items.find((item) => item.id === entryId)!;
      expect(page.withdrawn).toBe(true);
      expect(page.body).toBe('');
      expect(page.title).toBe('');
      // 解除封锁不会让已撤回的正文复活。
      expect(JSON.stringify(after)).not.toContain('海边的第一页');
      expect(
        ((await detail(ctx.partner, ctx).expect(200)).body as VolumeBody).seal?.sealedAt,
      ).toBeTruthy();
    });
  });

  it('AC-5 屏障：结束先提交时，阻塞中的另一人确认必须 409，不得伪造合册', async () => {
    const ctx = await frozenFixture();
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;
      await confirmSeal(ctx.owner, ctx, hash).expect(200);
      expect(await prisma.volumeSealConfirmation.count()).toBe(1);

      // 测试事务先把书房置为 ENDED 并持锁；另一人的确认会卡在行锁上，
      // 提交后必须重新读取到 ENDED，而不是沿用事务外的 ACTIVE 快照。
      const pending = await whileSpaceLocked(
        ctx.spaceId,
        () => confirmSeal(ctx.partner, ctx, hash),
        { markEnded: true },
      );

      expectCode(pending, 409, 'SHARED_SPACE_ENDED');
      expect(await prisma.volumeSealConfirmation.count()).toBe(1);
      expect(await prisma.annualVolume.count({ where: { sealedAt: { not: null } } })).toBe(0);
    });
  });

  it('AC-5 屏障：合册先完成时结束书房仍成功，真实 SEALED 历史保留', async () => {
    const ctx = await frozenFixture();
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;

      // 同一个屏障下先后放行两次真实确认，证明锁序把「读 manifest → 计票 → 写 sealedAt」串行化。
      const first = await whileSpaceLocked(ctx.spaceId, () => confirmSeal(ctx.owner, ctx, hash));
      expect(first.status).toBe(200);
      const second = await whileSpaceLocked(ctx.spaceId, () => confirmSeal(ctx.partner, ctx, hash));
      expect(second.status).toBe(200);

      const sealed = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(sealed.seal?.sealedAt).toBeTruthy();

      // 同一个服务端时钟推进一天后再结束：endedAt 必须晚于真实 sealedAt。
      await withClock(new Date('2029-01-11T00:00:00.000Z'), async () => {
        await endSpace(ctx.owner, ctx).expect(200);
        const ended = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
        expect(ended.seal?.sealedAt).toBe(sealed.seal?.sealedAt);
      });

      const space = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: ctx.spaceId } });
      const volume = await prisma.annualVolume.findFirstOrThrow();
      expect(space.state).toBe('ENDED');
      expect(space.endedAt).not.toBeNull();
      expect(volume.sealedAt!.getTime()).toBeLessThanOrEqual(space.endedAt!.getTime());
    });
  });

  it('AC-5 结束与合册并发（真实双端点）只产生可解释的先后', async () => {
    const ctx = await frozenFixture();
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;
      await confirmSeal(ctx.owner, ctx, hash).expect(200);

      const [endResponse, confirmResponse] = await Promise.all([
        endSpace(ctx.partner, ctx),
        confirmSeal(ctx.partner, ctx, hash),
      ]);
      expect([200, 409]).toContain(endResponse.status);
      expect([200, 409]).toContain(confirmResponse.status);

      const space = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: ctx.spaceId } });
      const volume = await prisma.annualVolume.findFirstOrThrow();
      expect(space.state).toBe('ENDED');
      if (volume.sealedAt !== null) {
        // 两种合法顺序：合册先完成（endedAt 更晚）或结束先完成（不会被封存）。
        expect(space.endedAt!.getTime()).toBeGreaterThanOrEqual(volume.sealedAt.getTime());
        expect(await prisma.volumeSealConfirmation.count()).toBe(2);
      } else {
        expect((confirmResponse.body as { code?: string }).code).toBe('SHARED_SPACE_ENDED');
        // U-16 CLOSED_UNSEALED：结束同事务清除未决单方确认。
        expect(await prisma.volumeSealConfirmation.count()).toBe(0);
      }
    });
  });

  it('AC-5 发布与合册竞争：封存后不得再出现新发布页', async () => {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    const draft = await createEntry(ctx.owner, ctx, { title: '并发页', content: doc('并发正文') })
      .expect(201);

    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;

      const [published, first, second] = await Promise.all([
        publishEntry(ctx.owner, ctx, (draft.body as EntryBody).id),
        confirmSeal(ctx.owner, ctx, hash),
        confirmSeal(ctx.partner, ctx, hash),
      ]);
      expect([200, 409]).toContain(published.status);
      expect([200, 409]).toContain(first.status);
      expect([200, 409]).toContain(second.status);

      const volume = await prisma.annualVolume.findFirstOrThrow();
      if (volume.sealedAt !== null) {
        const late = await prisma.notebookEntry.count({
          where: { volumeId: ctx.volumeId, publishedAt: { gt: volume.sealedAt } },
        });
        expect(late).toBe(0);
      }
    });
  });

  it('AC-5 已发布页编辑与合册竞争：封存后不得再出现更晚的编辑', async () => {
    const ctx = await frozenFixture();
    const entries = (await listEntries(ctx.owner, ctx).expect(200)).body as EntryListBody;
    const entry = entries.items[0]!;

    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;

      const [patched, first, second] = await Promise.all([
        patchEntry(ctx.owner, ctx, entry.id, {
          expectedRevision: entry.revision,
          content: doc('并发改过的正文'),
        }),
        confirmSeal(ctx.owner, ctx, hash),
        confirmSeal(ctx.partner, ctx, hash),
      ]);
      expect([200, 409]).toContain(patched.status);
      expect([200, 409]).toContain(first.status);
      expect([200, 409]).toContain(second.status);

      const volume = await prisma.annualVolume.findFirstOrThrow();
      if (volume.sealedAt !== null) {
        const late = await prisma.notebookEntry.count({
          where: {
            volumeId: ctx.volumeId,
            withdrawnAt: null,
            updatedAt: { gt: volume.sealedAt },
          },
        });
        expect(late).toBe(0);
      }
    });
  });

  it('AC-5 珍藏与合册竞争：封存后不得再出现新的入册引用', async () => {
    const ctx = await frozenFixture();
    const postcard = await seedPostcard(ctx.partner.id, ctx.owner.id);

    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;

      const [treasured, first, second] = await Promise.all([
        treasure(ctx.owner, ctx, postcard),
        confirmSeal(ctx.owner, ctx, hash),
        confirmSeal(ctx.partner, ctx, hash),
      ]);
      expect([201, 409]).toContain(treasured.status);
      expect([200, 409]).toContain(first.status);
      expect([200, 409]).toContain(second.status);

      const volume = await prisma.annualVolume.findFirstOrThrow();
      if (volume.sealedAt !== null) {
        const late = await prisma.postcardReference.count({
          where: { volumeId: ctx.volumeId, placedAt: { gt: volume.sealedAt } },
        });
        expect(late).toBe(0);
      }
    });
  });

  it('AC-1 旧 ENDED 书房与新 ACTIVE 书房并存：两边都能找到并阅读', async () => {
    const ctx = await establish();
    await publishEntryWithText(ctx, ctx.owner, '旧书房的一页', '旧书房的正文');
    await endSpace(ctx.owner, ctx).expect(200);

    // 同一对用户结束旧书房后可以重新建立一间新书房（D7=A）。
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', ctx.owner.cookie)
      .send({ partnerId: ctx.partner.id })
      .expect(201);
    const next = created.body as { id: string; invitation: { id: string } };
    await server()
      .post(`/api/v1/memories/notebooks/invitations/${next.invitation.id}/accept`)
      .set('Cookie', ctx.partner.cookie)
      .expect(200);
    const nextVolume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${next.id}/volumes`)
      .set('Cookie', ctx.partner.cookie)
      .send({})
      .expect(201);

    const list = (await server()
      .get('/api/v1/memories/notebooks/spaces')
      .set('Cookie', ctx.owner.cookie)
      .expect(200)) as request.Response;
    const spaces = (list.body as { items: Array<{ id: string; state: string }> }).items;
    expect(spaces.find((item) => item.id === ctx.spaceId)?.state).toBe('ENDED');
    expect(spaces.find((item) => item.id === next.id)?.state).toBe('ACTIVE');

    // 旧册仍可按稳定 ID 阅读；新册可正常写入。
    const oldEntries = (await listEntries(ctx.partner, ctx).expect(200)).body as EntryListBody;
    expect(oldEntries.items.some((item) => item.title === '旧书房的一页')).toBe(true);
    const newCtx = { spaceId: next.id, volumeId: (nextVolume.body as { id: string }).id };
    await createEntry(ctx.partner, newCtx, { title: '新书房的一页', content: doc('新正文') }).expect(
      201,
    );
  });

  it('AC-1/U-16 历史只读阶段草稿关闭：双方都读不到，也不能被发布，行保留', async () => {
    const ctx = await establish();
    const draft = await createEntry(ctx.owner, ctx, { title: '私有草稿', content: doc('草稿正文') })
      .expect(201);
    const draftId = (draft.body as EntryBody).id;

    await endSpace(ctx.owner, ctx).expect(200);

    const partnerList = (await listEntries(ctx.partner, ctx).expect(200)).body as EntryListBody;
    expect(partnerList.items).toHaveLength(0);
    await getEntry(ctx.partner, ctx, draftId).expect(404);
    expectCode(
      await publishEntry(ctx.owner, ctx, draftId),
      409,
      'SHARED_SPACE_ENDED',
    );

    // CLOSED_UNSEALED：未发布草稿随书册失效，作者本人也不再可见；行不删除。
    const ownList = (await listEntries(ctx.owner, ctx).expect(200)).body as EntryListBody;
    expect(ownList.items).toHaveLength(0);
    await getEntry(ctx.owner, ctx, draftId).expect(404);
    const draftsView = (
      await server()
        .get(`${entriesPath(ctx)}?state=DRAFT`)
        .set('Cookie', ctx.owner.cookie)
        .expect(200)
    ).body as EntryListBody;
    expect(draftsView.items).toHaveLength(0);
    expect(await prisma.notebookEntry.count({ where: { id: draftId, state: 'DRAFT' } })).toBe(1);
  });

  it('AC-1 结束书房幂等：重复请求 200 且不改写 endedAt', async () => {
    const ctx = await establish();
    const first = (await endSpace(ctx.owner, ctx).expect(200)).body as { endedAt: string };
    const second = (await endSpace(ctx.partner, ctx).expect(200)).body as { endedAt: string };
    expect(second.endedAt).toBe(first.endedAt);
    const space = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: ctx.spaceId } });
    expect(space.state).toBe('ENDED');
  });

  it('AC-1 待邀请态不能结束；非成员结束一律 404', async () => {
    const owner = await register('pending-owner');
    const invitee = await register('pending-invitee');
    const stranger = await register('pending-stranger');
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: invitee.id })
      .expect(201);
    const spaceId = (created.body as { id: string }).id;

    expectCode(
      await endSpace(owner, { spaceId }),
      409,
      'SHARED_SPACE_CONFLICT',
    );
    await endSpace(stranger, { spaceId }).expect(404);
    const space = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: spaceId } });
    expect(space.state).toBe('PENDING_PARTNER');
    expect(space.endedAt).toBeNull();
  });
});

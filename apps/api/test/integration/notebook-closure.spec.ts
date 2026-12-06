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
} from './helpers';

/**
 * ROLES-P0-09 / U-16 期满冻结与封锁降级收口（真实 PostgreSQL / HTTP 黑盒）。
 *
 * 年册固定 2028 年建册：2029-01 为 GRACE，2029-02 起 LOCKED（FROZEN_UNSEALED）。
 * RESTRICTED 珍藏清单与截止后附页媒体由 notebook-seal-manifest.spec.ts 覆盖。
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
  surprise: { id: string; unlocked: boolean } | null;
}

interface EntryListBody {
  items: EntryBody[];
}

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
const OPEN_AT = new Date('2028-06-01T00:00:00.000Z');
const GRACE_AT = new Date('2029-01-10T00:00:00.000Z');
const LOCKED_AT = new Date('2029-02-10T00:00:00.000Z');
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

describe('ROLES-P0-09 · 期满冻结与封锁降级收口（真实 HTTP 黑盒）', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    prisma = app.get(PrismaService);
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

  function createEntry(account: Account, ctx: Ctx, title: string) {
    return server()
      .post(entriesPath(ctx))
      .set('Cookie', account.cookie)
      .send({ kind: 'DIARY', title, content: doc(title) });
  }

  function publishEntry(account: Account, ctx: Ctx, entryId: string) {
    return server()
      .post(`${entriesPath(ctx)}/${entryId}/publish`)
      .set('Cookie', account.cookie);
  }

  function listEntries(account: Account, ctx: Ctx, query = '') {
    return server().get(`${entriesPath(ctx)}${query}`).set('Cookie', account.cookie);
  }

  function detail(account: Account, ctx: Ctx) {
    return server().get(volumePath(ctx)).set('Cookie', account.cookie);
  }

  function confirmSeal(account: Account, ctx: Ctx, manifestHash: string) {
    return server()
      .post(`${volumePath(ctx)}/seal-confirmations`)
      .set('Cookie', account.cookie)
      .send({ manifestHash });
  }

  /** 已发布书页 + 定时附页；unlockLocal 由调用方决定到期点。 */
  async function setupSurprise(
    ctx: Ctx,
    unlockLocal: string,
  ): Promise<{ entryId: string; surpriseId: string }> {
    const entry = await createEntry(ctx.owner, ctx, '有附页的一页').expect(201);
    const entryId = (entry.body as EntryBody).id;
    await publishEntry(ctx.owner, ctx, entryId).expect(200);
    const content = {
      schemaVersion: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '秘密正文' }] }],
    };
    const created = await server()
      .post(`${entriesPath(ctx)}/${entryId}/surprises`)
      .set('Cookie', ctx.owner.cookie)
      .send({ localDateTime: unlockLocal, timezone: 'UTC', content })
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
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '看得见的正文' }] },
            {
              type: 'surpriseRef',
              attrs: { surpriseId, style: 'ENVELOPE', genericLabel: '一份留给未来的心意' },
              content: [],
            },
          ],
        },
      })
      .expect(200);
    return { entryId, surpriseId };
  }

  it('AC-1 GRACE 届满未双签 → FROZEN_UNSEALED：确认关闭、旧票清理、草稿与截止后附页失效', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());
    const published = await withClock(OPEN_AT, async () => {
      const entry = await createEntry(ctx.owner, ctx, '已发布的一页').expect(201);
      const id = (entry.body as EntryBody).id;
      await publishEntry(ctx.owner, ctx, id).expect(200);
      return id;
    });
    const draftId = await withClock(OPEN_AT, async () => {
      const draft = await createEntry(ctx.owner, ctx, '未发布草稿').expect(201);
      return (draft.body as EntryBody).id;
    });
    // 截止点（2029-01-31）前 / 后各一个附页。
    const before = await withClock(OPEN_AT, () => setupSurprise(ctx, '2029-01-15T10:00'));
    const after = await withClock(OPEN_AT, () => setupSurprise(ctx, '2029-03-01T10:00'));

    await withClock(GRACE_AT, async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;
      await confirmSeal(ctx.owner, ctx, hash).expect(200);
      expect(await prisma.volumeSealConfirmation.count()).toBe(1);
    });

    await withClock(LOCKED_AT, async () => {
      const body = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
      expect(body.stage).toBe('LOCKED');
      expect(body.lifecycleState).toBe('FROZEN_UNSEALED');
      expect(body.seal?.canConfirm).toBe(false);
      expect(body.seal?.confirmedByMe).toBe(false);
      expect(body.seal?.counterpartConfirmed).toBe(false);
      expect(body.seal?.sealedAt).toBeNull();

      // 期满确认 409，且旧单方确认在抛出事务之外被持久清理。
      const stale = await confirmSeal(ctx.partner, ctx, body.seal!.manifestHash);
      expect(stale.status).toBe(409);
      expect((stale.body as { code: string }).code).toBe('ANNUAL_VOLUME_CONFLICT');
      expect(await prisma.volumeSealConfirmation.count()).toBe(0);

      // 草稿关闭：列表 / 详情 / DRAFT 视图都不可见，行保留；发布仍 409。
      const list = (await listEntries(ctx.owner, ctx).expect(200)).body as EntryListBody;
      expect(list.items.some((item) => item.id === draftId)).toBe(false);
      expect(list.items.some((item) => item.id === published)).toBe(true);
      const drafts = (await listEntries(ctx.owner, ctx, '?state=DRAFT').expect(200))
        .body as EntryListBody;
      expect(drafts.items).toHaveLength(0);
      await server()
        .get(`${entriesPath(ctx)}/${draftId}`)
        .set('Cookie', ctx.owner.cookie)
        .expect(404);
      expect((await publishEntry(ctx.owner, ctx, draftId)).status).toBe(409);
      expect(await prisma.notebookEntry.count({ where: { id: draftId, state: 'DRAFT' } })).toBe(1);

      // 截止点前已解锁的附页保留只读；截止点后才解锁的附页全通道关闭。
      await server()
        .get(`${volumePath(ctx)}/surprises/${before.surpriseId}`)
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      await server()
        .get(`${volumePath(ctx)}/surprises/${after.surpriseId}`)
        .set('Cookie', ctx.partner.cookie)
        .expect(404);
      await server()
        .get(`${volumePath(ctx)}/surprises/${after.surpriseId}`)
        .set('Cookie', ctx.owner.cookie)
        .expect(404);
      const afterEntry = (
        await server()
          .get(`${entriesPath(ctx)}/${after.entryId}`)
          .set('Cookie', ctx.partner.cookie)
          .expect(200)
      ).body as EntryBody;
      expect(afterEntry.surprise).toBeNull();

      // 写入口全部关闭；珍藏候选为空。
      expect((await createEntry(ctx.owner, ctx, '冻结后')).status).toBe(409);
      const candidates = await server()
        .get(`${volumePath(ctx)}/postcard-candidates`)
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      expect((candidates.body as { items: unknown[] }).items).toEqual([]);
    });
  });

  it('AC-3 单向封锁 → CLOSED_UNSEALED：写入全 409、历史只读、解除后恢复原状态', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());
    const publishedId = await withClock(OPEN_AT, async () => {
      const entry = await createEntry(ctx.partner, ctx, '对方已发布的一页').expect(201);
      const id = (entry.body as EntryBody).id;
      await publishEntry(ctx.partner, ctx, id).expect(200);
      return id;
    });
    const draftId = await withClock(OPEN_AT, async () => {
      const draft = await createEntry(ctx.owner, ctx, '我的草稿').expect(201);
      return (draft.body as EntryBody).id;
    });
    const { surpriseId } = await withClock(OPEN_AT, () => setupSurprise(ctx, '2028-07-01T10:00'));
    const unlockedAt = new Date('2028-07-02T00:00:00.000Z');
    await withClock(unlockedAt, async () => {
      await server()
        .get(`${volumePath(ctx)}/surprises/${surpriseId}`)
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
    });

    const blockedAt = new Date('2028-07-03T00:00:00.000Z');
    await withClock(blockedAt, async () => {
      await server()
        .post('/api/v1/safety/blocks')
        .set('Cookie', ctx.owner.cookie)
        .send({ userId: ctx.partner.id })
        .expect(200);
      // 封锁行 createdAt 走数据库默认时钟；测试库内对齐到注入时间线（晚于附页解锁）。
      await prisma.userBlock.updateMany({
        where: { blockerId: ctx.owner.id, blockedId: ctx.partner.id },
        data: { createdAt: blockedAt },
      });

      for (const actor of [ctx.owner, ctx.partner]) {
        const space = await server()
          .get(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}`)
          .set('Cookie', actor.cookie)
          .expect(200);
        expect((space.body as { state: string }).state).toBe('ENDED');
        // 抗探测：endedAt 与主动结束同构（投影封锁时间），DB 不落库。
        expect((space.body as { endedAt: string | null }).endedAt).toBe(blockedAt.toISOString());
        expect(JSON.stringify(space.body)).not.toContain('blocked');

        const body = (await detail(actor, ctx).expect(200)).body as VolumeBody;
        expect(body.lifecycleState).toBe('CLOSED_UNSEALED');
        expect(body.seal?.canConfirm ?? false).toBe(false);

        // 历史已发布内容与封锁前已解锁附页保留只读。
        const list = (await listEntries(actor, ctx).expect(200)).body as EntryListBody;
        expect(list.items.some((item) => item.id === publishedId)).toBe(true);
        expect(list.items.some((item) => item.id === draftId)).toBe(false);
        await server()
          .get(`${volumePath(ctx)}/surprises/${surpriseId}`)
          .set('Cookie', actor.cookie)
          .expect(200);

        // 一切写入与合册确认统一 409 SHARED_SPACE_ENDED。
        expect((await createEntry(actor, ctx, '封锁后')).status).toBe(409);
        expect((await publishEntry(actor, ctx, draftId)).status).toBe(409);
        const patch = await server()
          .patch(`${entriesPath(ctx)}/${publishedId}`)
          .set('Cookie', actor.cookie)
          .send({ expectedRevision: 1, title: '封锁后改' });
        expect(patch.status).toBe(409);
        expect((patch.body as { code: string }).code).toBe('SHARED_SPACE_ENDED');
        const binding = await server()
          .patch(`${volumePath(ctx)}/binding`)
          .set('Cookie', actor.cookie)
          .send({ coverPreset: 'sage' });
        expect((binding.body as { code: string }).code).toBe('SHARED_SPACE_ENDED');
        const sealAttempt = await confirmSeal(actor, ctx, 'a'.repeat(64));
        expect(sealAttempt.status).toBe(409);
        expect((sealAttempt.body as { code: string }).code).toBe('SHARED_SPACE_ENDED');
        const newVolume = await server()
          .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes`)
          .set('Cookie', actor.cookie)
          .send({});
        expect((newVolume.body as { code: string }).code).toBe('SHARED_SPACE_ENDED');
        const treasure = await server()
          .post(`${volumePath(ctx)}/postcard-references`)
          .set('Cookie', actor.cookie)
          .send({ postcardId: randomUUID() });
        expect((treasure.body as { code: string }).code).toBe('SHARED_SPACE_ENDED');
        const candidates = await server()
          .get(`${volumePath(ctx)}/postcard-candidates`)
          .set('Cookie', actor.cookie)
          .expect(200);
        expect((candidates.body as { items: unknown[] }).items).toEqual([]);
      }

      // 封锁期间「结束」幂等呈现 ENDED，但不落库 endedAt。
      const ended = await server()
        .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/end`)
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      expect((ended.body as { state: string }).state).toBe('ENDED');
      const spaceRow = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: ctx.spaceId } });
      expect(spaceRow.state).toBe('ACTIVE');
      expect(spaceRow.endedAt).toBeNull();

      // 非成员与管理员仍统一 404 / 401，不暴露降级差异。
      await server()
        .get(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}`)
        .set('Cookie', ctx.stranger.cookie)
        .expect(404);
      await detail(ctx.stranger, ctx).expect(404);
      await server()
        .get(`${entriesPath(ctx)}/${draftId}`)
        .set('Cookie', ctx.stranger.cookie)
        .expect(404);
      const { cookie: adminCookie } = await seedAdminSession(app);
      const admin = await server()
        .get(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}`)
        .set('Cookie', adminCookie);
      expect(admin.status).toBe(401);
    });

    // 解除封锁：未真实结束的书房恢复 ACTIVE，读取与写入回到原状态。
    await server()
      .delete(`/api/v1/safety/blocks/${ctx.partner.id}`)
      .set('Cookie', ctx.owner.cookie)
      .expect(204);
    await withClock(new Date('2028-07-04T00:00:00.000Z'), async () => {
      const restored = (await detail(ctx.partner, ctx).expect(200)).body as VolumeBody;
      expect(restored.lifecycleState).toBe('OPEN');
      await createEntry(ctx.partner, ctx, '恢复后的一页').expect(201);
    });
  });

  it('AC-4 GRACE 内结束书房：未决确认同事务清除，呈现 CLOSED_UNSEALED', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());
    await withClock(GRACE_AT, async () => {
      const hash = ((await detail(ctx.owner, ctx).expect(200)).body as VolumeBody).seal!
        .manifestHash;
      await confirmSeal(ctx.owner, ctx, hash).expect(200);
      expect(await prisma.volumeSealConfirmation.count()).toBe(1);

      await server()
        .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/end`)
        .set('Cookie', ctx.partner.cookie)
        .expect(200);
      expect(await prisma.volumeSealConfirmation.count()).toBe(0);

      const body = (await detail(ctx.owner, ctx).expect(200)).body as VolumeBody;
      expect(body.lifecycleState).toBe('CLOSED_UNSEALED');
      expect(body.seal?.confirmedByMe).toBe(false);
      const attempt = await confirmSeal(ctx.owner, ctx, hash);
      expect(attempt.status).toBe(409);
      expect((attempt.body as { code: string }).code).toBe('SHARED_SPACE_ENDED');
    });
  });

  it('AC-6 回归：期满后再封锁 / 结束绝不后移截止点，已失效附页不复活', async () => {
    const ctx = await withClock(OPEN_AT, () => establish());
    // 解锁点晚于整理期截止（2029-01-31）、早于后续封锁 / 结束时间。
    const { surpriseId } = await withClock(OPEN_AT, () => setupSurprise(ctx, '2029-02-10T10:00'));
    const get = (account: Account) =>
      server().get(`${volumePath(ctx)}/surprises/${surpriseId}`).set('Cookie', account.cookie);
    await withClock(new Date('2029-02-12T00:00:00.000Z'), () => get(ctx.partner).expect(404));
    const late = new Date('2029-02-15T00:00:00.000Z');
    await withClock(late, async () => {
      await server().post('/api/v1/safety/blocks')
        .set('Cookie', ctx.owner.cookie).send({ userId: ctx.partner.id }).expect(200);
      await prisma.userBlock.updateMany({
        where: { blockerId: ctx.owner.id, blockedId: ctx.partner.id },
        data: { createdAt: late },
      });
      expect(((await detail(ctx.partner, ctx).expect(200)).body as VolumeBody).lifecycleState)
        .toBe('CLOSED_UNSEALED');
      await get(ctx.partner).expect(404);
    });
    await server().delete(`/api/v1/safety/blocks/${ctx.partner.id}`)
      .set('Cookie', ctx.owner.cookie).expect(204);
    await withClock(new Date('2029-02-20T00:00:00.000Z'), async () => {
      await server()
        .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/end`)
        .set('Cookie', ctx.owner.cookie)
        .expect(200);
      await get(ctx.partner).expect(404);
    });
  });
});
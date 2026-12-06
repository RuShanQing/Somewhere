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
 * O-06 · 开放期 / 整理期装帧定制（封面预设 / 书名 / 题词 / 章名，真实 PostgreSQL / HTTP 黑盒）。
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

interface ChapterBody {
  id: string;
  volumeId: string;
  quarter: number;
  title: string;
  stage: string;
  entryCount: number;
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
  spaceId: string;
  year: number;
  stage: string;
  cover: {
    preset: string;
    title: string;
    epigraph?: string | null;
  };
  bindingRevision?: number;
  stats: { chapterCount: number; publishedEntryCount: number };
  createdAt: string;
}

interface VolumeDetailBody extends VolumeBody {
  chapters: ChapterBody[];
  seal: SealBody | null;
}

interface ShelfBody {
  spaceId: string;
  currentYear: number;
  items: VolumeBody[];
}

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
interface TestClock {
  now(): Date;
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('O-06 · 年册装帧定制与冻结 / 合册联动（真实 PostgreSQL / HTTP 黑盒）', () => {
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

  async function withClock<T>(now: Date, run: () => Promise<T>): Promise<T> {
    const clock = app.get<TestClock | undefined>(CLOCK, { strict: false });
    if (!clock) {
      throw new Error('服务端时钟未注入：无法按时间验证装帧定制边界');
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
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: `${prefix}旅人` }))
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

  function volumesPath(spaceId: string): string {
    return `/api/v1/memories/notebooks/spaces/${spaceId}/volumes`;
  }

  function volumePath(ctx: Pick<Ctx, 'spaceId' | 'volumeId'>): string {
    return `${volumesPath(ctx.spaceId)}/${ctx.volumeId}`;
  }

  function bindingPath(ctx: Pick<Ctx, 'spaceId' | 'volumeId'>): string {
    return `${volumePath(ctx)}/binding`;
  }

  function detail(account: Account, ctx: Pick<Ctx, 'spaceId' | 'volumeId'>) {
    return server().get(volumePath(ctx)).set('Cookie', account.cookie);
  }

  function shelf(account: Account, spaceId: string) {
    return server().get(volumesPath(spaceId)).set('Cookie', account.cookie);
  }

  function chapterDetail(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    chapterId: string,
  ) {
    return server()
      .get(`${volumePath(ctx)}/chapters/${chapterId}`)
      .set('Cookie', account.cookie);
  }

  function patchBinding(
    account: Account,
    ctx: Pick<Ctx, 'spaceId' | 'volumeId'>,
    body: Record<string, unknown>,
  ) {
    return server()
      .patch(bindingPath(ctx))
      .set('Cookie', account.cookie)
      .send(body);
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

  it('AC-1 OPEN 期 OWNER 与 PARTNER 均可更新装帧并支持 null 恢复默认', async () => {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());

    await withClock(new Date('2028-06-02T00:00:00.000Z'), async () => {
      const initial = (await detail(ctx.owner, ctx).expect(200)).body as VolumeDetailBody;
      expect(initial.cover).toEqual({
        preset: 'ivory',
        title: '2028 年 · 我们的书',
        epigraph: null,
      });
      expect(initial.bindingRevision).toBe(1);
      expect(initial.chapters.map((c) => c.title)).toEqual([
        '一月至三月',
        '四月至六月',
        '七月至九月',
        '十月至十二月',
      ]);

      const q1 = initial.chapters[0]!;
      const q4 = initial.chapters[3]!;

      const updatedByOwner = (
        await patchBinding(ctx.owner, ctx, {
          coverPreset: 'sage',
          title: '  山海来信集  ',
          epigraph: '  写给慢下来的日子\r\n留给以后的我们  ',
          chapters: [
            { chapterId: q1.id, title: '  春日信笺  ' },
            { chapterId: q4.id, title: '冬夜灯火' },
          ],
          expectedBindingRevision: 1,
        }).expect(200)
      ).body as VolumeDetailBody;

      expect(updatedByOwner.cover).toEqual({
        preset: 'sage',
        title: '山海来信集',
        epigraph: '写给慢下来的日子\n留给以后的我们',
      });
      expect(updatedByOwner.bindingRevision).toBe(2);
      expect(updatedByOwner.chapters.map((c) => c.title)).toEqual([
        '春日信笺',
        '四月至六月',
        '七月至九月',
        '冬夜灯火',
      ]);

      // 持久化同步体现在书架、详情与单章读取
      const shelfBody = (await shelf(ctx.partner, ctx.spaceId).expect(200)).body as ShelfBody;
      expect(shelfBody.items[0]?.cover).toEqual(updatedByOwner.cover);
      expect(shelfBody.items[0]?.bindingRevision).toBe(2);

      const q1Body = (await chapterDetail(ctx.partner, ctx, q1.id).expect(200))
        .body as ChapterBody;
      expect(q1Body.title).toBe('春日信笺');

      // PARTNER 也可更新并恢复默认
      const resetByPartner = (
        await patchBinding(ctx.partner, ctx, {
          coverPreset: 'lavender',
          title: null,
          epigraph: '   ',
          chapters: [{ chapterId: q1.id, title: null }],
          expectedBindingRevision: 2,
        }).expect(200)
      ).body as VolumeDetailBody;

      expect(resetByPartner.cover).toEqual({
        preset: 'lavender',
        title: '2028 年 · 我们的书',
        epigraph: null,
      });
      expect(resetByPartner.bindingRevision).toBe(3);
      expect(resetByPartner.chapters.map((c) => c.title)).toEqual([
        '一月至三月',
        '四月至六月',
        '七月至九月',
        '冬夜灯火',
      ]);

      // expectedBindingRevision 可选
      const noOcc = (
        await patchBinding(ctx.owner, ctx, { coverPreset: 'parchment' }).expect(200)
      ).body as VolumeDetailBody;
      expect(noOcc.cover.preset).toBe('parchment');
      expect(noOcc.bindingRevision).toBe(4);

      expect(JSON.stringify(noOcc)).not.toMatch(
        /draft|hidden|secret|"body"|"content"|email|otherMember/i,
      );
    });
  });

  it('AC-2 输入校验拒绝非法预设、空白、超长、控制字符、重复章节与额外字段（422），旧版本 409', async () => {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());

    await withClock(new Date('2028-06-02T00:00:00.000Z'), async () => {
      const initial = (await detail(ctx.owner, ctx).expect(200)).body as VolumeDetailBody;
      const q1 = initial.chapters[0]!;

      const invalidPayloads: Array<Record<string, unknown>> = [
        {},
        { expectedBindingRevision: 1 },
        { coverPreset: 'neon-pink' },
        { coverPreset: null },
        { title: '   ' },
        { title: '' },
        { title: '字'.repeat(61) },
        { title: '第一行\n第二行' },
        { epigraph: '词'.repeat(161) },
        { epigraph: '一\n二\n三\n四' },
        { epigraph: '含控制符\u0007文本' },
        { chapters: [] },
        { chapters: null },
        { chapters: [{ chapterId: q1.id }] },
        { chapters: [{ chapterId: q1.id, title: '   ' }] },
        { chapters: [{ chapterId: q1.id, title: '章'.repeat(41) }] },
        { chapters: [{ chapterId: q1.id, title: '折行\n章名' }] },
        {
          chapters: [
            { chapterId: q1.id, title: '甲' },
            { chapterId: q1.id, title: '乙' },
          ],
        },
        { coverPreset: 'sage', year: 1999 },
        { coverPreset: 'sage', stage: 'LOCKED' },
      ];

      for (const payload of invalidPayloads) {
        const res = await patchBinding(ctx.owner, ctx, payload);
        expect(res.status, JSON.stringify(payload)).toBe(422);
        expect((res.body as { code: string }).code).toBe('VALIDATION_ERROR');
      }

      // 乐观锁版本不匹配返回 409 ANNUAL_VOLUME_CONFLICT 且不落库
      const stale = await patchBinding(ctx.owner, ctx, {
        coverPreset: 'sage',
        expectedBindingRevision: 99,
      });
      expect(stale.status).toBe(409);
      expect((stale.body as { code: string }).code).toBe('ANNUAL_VOLUME_CONFLICT');

      const after = (await detail(ctx.owner, ctx).expect(200)).body as VolumeDetailBody;
      expect(after.cover.preset).toBe('ivory');
      expect(after.bindingRevision).toBe(1);
    });
  });

  it('AC-3/U-16 未登录与管理台凭据 401；非成员与跨书房 404；封锁写入 409 SHARED_SPACE_ENDED', async () => {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    const other = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    const otherDetail = (await detail(other.owner, other).expect(200)).body as VolumeDetailBody;
    const otherChapterId = otherDetail.chapters[0]!.id;

    await withClock(new Date('2028-06-02T00:00:00.000Z'), async () => {
      // 未登录 401
      const anon = await server()
        .patch(bindingPath(ctx))
        .send({ coverPreset: 'sage' });
      expect(anon.status).toBe(401);

      // 陌生人 / 跨书房 / 猜 ID / 跨册 chapterId 统一 404
      const notAccessibleAttempts: Array<() => ReturnType<typeof patchBinding>> = [
        () => patchBinding(ctx.stranger, ctx, { coverPreset: 'sage' }),
        () =>
          patchBinding(other.owner, { spaceId: other.spaceId, volumeId: ctx.volumeId }, {
            coverPreset: 'sage',
          }),
        () =>
          patchBinding(ctx.owner, { spaceId: ctx.spaceId, volumeId: randomUUID() }, {
            coverPreset: 'sage',
          }),
        () =>
          patchBinding(ctx.owner, ctx, {
            chapters: [{ chapterId: otherChapterId, title: '越权章名' }],
          }),
        () =>
          patchBinding(ctx.owner, ctx, {
            chapters: [{ chapterId: randomUUID(), title: '未知章名' }],
          }),
      ];
      for (const runAttempt of notAccessibleAttempts) {
        const res = await runAttempt();
        expect(res.status).toBe(404);
        expect((res.body as { code: string }).code).toBe('RESOURCE_NOT_ACCESSIBLE');
      }

      // 管理台凭据修改他人书册装帧一律 401
      const { admin, cookie: adminCookie } = await seedAdminSession(app);
      const adminRes = await patchBinding({ id: admin.id, cookie: adminCookie }, ctx, {
        coverPreset: 'sage',
      });
      expect(adminRes.status).toBe(401);
      expect((adminRes.body as { code: string }).code).toBe('AUTH_REQUIRED');
    });

    // 即使在 LOCKED 阶段，陌生人仍返回 404 而非 409（反枚举顺序）
    await withClock(new Date('2029-02-10T00:00:00.000Z'), async () => {
      const lockedStranger = await patchBinding(ctx.stranger, ctx, { coverPreset: 'sage' });
      expect(lockedStranger.status).toBe(404);
      expect((lockedStranger.body as { code: string }).code).toBe('RESOURCE_NOT_ACCESSIBLE');
    });

    // U-16：封锁后装帧写入按已结束只读拒绝（409 SHARED_SPACE_ENDED），不暴露封锁。
    await withClock(new Date('2028-06-02T00:00:00.000Z'), async () => {
      await server()
        .post('/api/v1/safety/blocks')
        .set('Cookie', ctx.owner.cookie)
        .send({ userId: ctx.partner.id })
        .expect(200);

      for (const actor of [ctx.owner, ctx.partner]) {
        const res = await patchBinding(actor, ctx, { coverPreset: 'sage' });
        expect(res.status).toBe(409);
        expect((res.body as { code: string }).code).toBe('SHARED_SPACE_ENDED');
      }
    });
  });

  it('AC-4 LOCKED / SEALED / ENDED 均拒绝装帧修改（409），落库事实不变', async () => {
    // 1. LOCKED
    const lockedCtx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    await withClock(new Date('2029-02-10T00:00:00.000Z'), async () => {
      const res = await patchBinding(lockedCtx.owner, lockedCtx, {
        coverPreset: 'sage',
        title: '冻结后改名',
      });
      expect(res.status).toBe(409);
      expect((res.body as { code: string }).code).toBe('ANNUAL_VOLUME_LOCKED');

      const after = (await detail(lockedCtx.owner, lockedCtx).expect(200)).body as VolumeDetailBody;
      expect(after.cover.preset).toBe('ivory');
      expect(after.cover.title).toBe('2028 年 · 我们的书');
    });

    // 2. SEALED in GRACE
    const sealedCtx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(sealedCtx.owner, sealedCtx).expect(200)).body as VolumeDetailBody;
      const hash = before.seal!.manifestHash;
      await confirmSeal(sealedCtx.owner, sealedCtx, hash).expect(200);
      await confirmSeal(sealedCtx.partner, sealedCtx, hash).expect(200);

      const res = await patchBinding(sealedCtx.partner, sealedCtx, {
        epigraph: '合册后题词',
      });
      expect(res.status).toBe(409);
      expect((res.body as { code: string }).code).toBe('ANNUAL_VOLUME_SEALED');

      const after = (await detail(sealedCtx.owner, sealedCtx).expect(200)).body as VolumeDetailBody;
      expect(after.cover.epigraph).toBeNull();
      expect(after.seal?.sealedAt).toBeTruthy();
    });

    // 3. ENDED space in OPEN
    const endedCtx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());
    await withClock(new Date('2028-06-05T00:00:00.000Z'), async () => {
      await server()
        .post(`/api/v1/memories/notebooks/spaces/${endedCtx.spaceId}/end`)
        .set('Cookie', endedCtx.owner.cookie)
        .expect(200);

      const res = await patchBinding(endedCtx.partner, endedCtx, { coverPreset: 'lavender' });
      expect(res.status).toBe(409);
      expect((res.body as { code: string }).code).toBe('SHARED_SPACE_ENDED');
    });
  });

  it('AC-5 GRACE 期任一装帧字段变化都会改变 manifestHash，使既有确认票自动失效而不删票', async () => {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());

    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const base = (await detail(ctx.owner, ctx).expect(200)).body as VolumeDetailBody;
      const q2 = base.chapters[1]!;
      let prevHash = base.seal!.manifestHash;

      // 逐项验证 preset / title / epigraph / chapter.title 均影响 manifestHash
      const mutations: Array<Record<string, unknown>> = [
        { coverPreset: 'sage' },
        { title: '整理期改定书名' },
        { epigraph: '整理期题词' },
        { chapters: [{ chapterId: q2.id, title: '仲夏漫步' }] },
      ];

      for (const mutation of mutations) {
        await confirmSeal(ctx.owner, ctx, prevHash).expect(200);
        const beforeCount = await prisma.volumeSealConfirmation.count({
          where: { volumeId: ctx.volumeId },
        });
        expect(beforeCount).toBe(1);

        const patched = (await patchBinding(ctx.partner, ctx, mutation).expect(200))
          .body as VolumeDetailBody;
        const nextHash = patched.seal!.manifestHash;
        expect(nextHash).not.toBe(prevHash);
        expect(patched.seal?.confirmedByMe).toBe(false);
        expect(patched.seal?.counterpartConfirmed).toBe(false);
        expect(patched.seal?.sealedAt).toBeNull();

        // 旧确认行保留在库中但不计票，提交旧哈希返回 409 SEAL_VERSION_CHANGED
        expect(
          await prisma.volumeSealConfirmation.count({ where: { volumeId: ctx.volumeId } }),
        ).toBe(1);
        const staleSeal = await confirmSeal(ctx.partner, ctx, prevHash);
        expect(staleSeal.status).toBe(409);
        expect((staleSeal.body as { code: string }).code).toBe('SEAL_VERSION_CHANGED');

        prevHash = nextHash;
      }

      // 对最终版本双方确认后才合册
      await confirmSeal(ctx.owner, ctx, prevHash).expect(200);
      const sealed = (await confirmSeal(ctx.partner, ctx, prevHash).expect(200))
        .body as VolumeDetailBody;
      expect(sealed.seal?.sealedAt).toBeTruthy();
      expect(sealed.seal?.manifestHash).toBe(prevHash);
    });
  });

  it('AC-6 并发乐观锁与 GRACE 期装帧编辑 vs 第二票合册确认严格串行化', async () => {
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), () => establish());

    // 1. 两个并发装帧请求带同一 expectedBindingRevision → 一成一 409
    await withClock(new Date('2028-06-02T00:00:00.000Z'), async () => {
      const [first, second] = await Promise.all([
        patchBinding(ctx.owner, ctx, { coverPreset: 'sage', expectedBindingRevision: 1 }),
        patchBinding(ctx.partner, ctx, { coverPreset: 'lavender', expectedBindingRevision: 1 }),
      ]);
      expect([first.status, second.status].sort()).toEqual([200, 409]);
      const loser = first.status === 409 ? first : second;
      expect((loser.body as { code: string }).code).toBe('ANNUAL_VOLUME_CONFLICT');
      const after = (await detail(ctx.owner, ctx).expect(200)).body as VolumeDetailBody;
      expect(after.bindingRevision).toBe(2);
    });

    // 2. GRACE 期 owner 已确认，partner 同时提交装帧编辑与第二票合册确认：必为一胜一 409，无撕裂态
    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const before = (await detail(ctx.owner, ctx).expect(200)).body as VolumeDetailBody;
      const hash = before.seal!.manifestHash;
      await confirmSeal(ctx.owner, ctx, hash).expect(200);

      const [patchRes, sealRes] = await Promise.all([
        patchBinding(ctx.partner, ctx, { title: '竞态新书名' }),
        confirmSeal(ctx.partner, ctx, hash),
      ]);
      expect([patchRes.status, sealRes.status].sort()).toEqual([200, 409]);

      const finalView = (await detail(ctx.owner, ctx).expect(200)).body as VolumeDetailBody;
      if (sealRes.status === 200) {
        expect((patchRes.body as { code: string }).code).toBe('ANNUAL_VOLUME_SEALED');
        expect(finalView.seal?.sealedAt).toBeTruthy();
        expect(finalView.cover.title).not.toBe('竞态新书名');
      } else {
        expect((sealRes.body as { code: string }).code).toBe('SEAL_VERSION_CHANGED');
        expect(finalView.seal?.sealedAt).toBeNull();
        expect(finalView.cover.title).toBe('竞态新书名');
      }
    });
  });
});

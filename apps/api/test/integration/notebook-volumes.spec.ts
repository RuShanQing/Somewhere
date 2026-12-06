import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface Account {
  id: string;
  cookie: string;
}

interface VolumeBody {
  id: string;
  spaceId: string;
  year: number;
  stage: string;
  lifecycleState: string;
  cover: { preset: string; title: string };
  stats: { chapterCount: number; publishedEntryCount: number };
  createdAt: string;
}

interface ShelfBody {
  spaceId: string;
  currentYear: number;
  items: VolumeBody[];
}

interface ChapterBody {
  id: string;
  volumeId: string;
  quarter: number;
  title: string;
  stage: string;
  entryCount: number;
}

interface VolumeDetailBody extends VolumeBody {
  chapters: ChapterBody[];
  seal: { canConfirm: boolean; sealedAt: string | null } | null;
}

interface SpaceBody {
  id: string;
  invitation: { id: string } | null;
}

/** 注入的服务端时钟由生产容器提供；测试只替换它，不调用生产 Service 内部 helper。 */
const VOLUME_CLOCK = Symbol.for('NOTEBOOK_CLOCK');
interface TestClock {
  now(): Date;
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('MEM2-03 · 年度书册、季度章节与书架（真实 PostgreSQL / HTTP 黑盒）', () => {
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
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: `${prefix}旅人` }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  async function establishSpace(): Promise<{
    owner: Account;
    partner: Account;
    stranger: Account;
    spaceId: string;
  }> {
    const owner = await register('owner');
    const partner = await register('partner');
    const stranger = await register('stranger');
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const space = created.body as SpaceBody;
    await server()
      .post(`/api/v1/memories/notebooks/invitations/${space.invitation?.id as string}/accept`)
      .set('Cookie', partner.cookie)
      .expect(200);
    return { owner, partner, stranger, spaceId: space.id };
  }

  function volumesPath(spaceId: string): string {
    return `/api/v1/memories/notebooks/spaces/${spaceId}/volumes`;
  }

  function createVolume(account: Account, spaceId: string, body: object = {}) {
    return server()
      .post(volumesPath(spaceId))
      .set('Cookie', account.cookie)
      .send(body);
  }

  function shelf(account: Account, spaceId: string) {
    return server().get(volumesPath(spaceId)).set('Cookie', account.cookie);
  }

  function volumeDetail(account: Account, spaceId: string, volumeId: string) {
    return server()
      .get(`${volumesPath(spaceId)}/${volumeId}`)
      .set('Cookie', account.cookie);
  }

  function chapterDetail(
    account: Account,
    spaceId: string,
    volumeId: string,
    chapterId: string,
  ) {
    return server()
      .get(`${volumesPath(spaceId)}/${volumeId}/chapters/${chapterId}`)
      .set('Cookie', account.cookie);
  }

  async function withClock<T>(now: Date, run: () => Promise<T>): Promise<T> {
    const clock = app.get<TestClock | undefined>(VOLUME_CLOCK, { strict: false });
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

  it('MEM2-03-RED-01 每书房每年最多一本年册，默认四个季度章节；重复与并发创建被拒', async () => {
    const { owner, spaceId } = await establishSpace();

    const created = await createVolume(owner, spaceId).expect(201);
    const volume = created.body as VolumeBody;
    expect(volume.spaceId).toBe(spaceId);
    expect(volume.year).toBe(new Date().getUTCFullYear());
    expect(volume.stage).toBe('OPEN');
    expect(volume.cover.preset).toBeTruthy();
    expect(volume.cover.title).toContain(String(volume.year));
    expect(volume.stats.chapterCount).toBe(4);
    expect(volume.stats.publishedEntryCount).toBe(0);

    const detail = await volumeDetail(owner, spaceId, volume.id).expect(200);
    const chapters = (detail.body as VolumeDetailBody).chapters;
    expect(chapters.map((item) => item.quarter)).toEqual([1, 2, 3, 4]);
    expect(new Set(chapters.map((item) => item.id)).size).toBe(4);

    const duplicate = await createVolume(owner, spaceId).expect(409);
    expect((duplicate.body as { code: string }).code).toBe('ANNUAL_VOLUME_CONFLICT');
    const listed = await shelf(owner, spaceId).expect(200);
    expect((listed.body as ShelfBody).items).toHaveLength(1);

    // 并发创建必须用一间还没有年册的书房，否则两次都是已存在冲突。
    const fresh = await establishSpace();
    const concurrent = await Promise.all([
      createVolume(fresh.owner, fresh.spaceId),
      createVolume(fresh.owner, fresh.spaceId),
    ]);
    expect(concurrent.map((item) => item.status).sort()).toEqual([201, 409]);
    const freshShelf = (await shelf(fresh.owner, fresh.spaceId).expect(200)).body as ShelfBody;
    expect(freshShelf.items).toHaveLength(1);
  });

  it('MEM2-03-RED-02 章节可按稳定 ID 定位，空章统计不泄露草稿与隐藏内容', async () => {
    const { owner, partner, spaceId } = await establishSpace();
    const volume = (await createVolume(owner, spaceId).expect(201)).body as VolumeBody;
    const chapters = (await volumeDetail(owner, spaceId, volume.id).expect(200)).body as VolumeDetailBody;

    for (const item of chapters.chapters) {
      const response = await chapterDetail(owner, spaceId, volume.id, item.id).expect(200);
      const chapter = response.body as ChapterBody;
      expect(chapter.id).toBe(item.id);
      expect(chapter.volumeId).toBe(volume.id);
      expect(chapter.entryCount).toBe(0);
      expect(chapter.title).toBeTruthy();
      expect(chapter.stage).toBe('OPEN');
    }

    const ownerShelf = (await shelf(owner, spaceId).expect(200)).body as ShelfBody;
    const partnerShelf = (await shelf(partner, spaceId).expect(200)).body as ShelfBody;
    expect(partnerShelf).toEqual(ownerShelf);
    expect(ownerShelf.currentYear).toBe(volume.year);
    expect(ownerShelf.spaceId).toBe(spaceId);

    const serialized = JSON.stringify([
      ownerShelf,
      chapters,
      (await chapterDetail(partner, spaceId, volume.id, chapters.chapters[0]?.id as string).expect(200))
        .body,
    ]);
    expect(serialized).not.toMatch(/draft|hidden|secret|"body"|"content"|email|otherMember/i);
  });

  it('MEM2-03-AC-03 非成员、猜 ID、跨书房一律 404 不暴露存在性，管理台凭据 401', async () => {
    const { owner, stranger, spaceId } = await establishSpace();
    const volume = (await createVolume(owner, spaceId).expect(201)).body as VolumeBody;
    const chapters = (await volumeDetail(owner, spaceId, volume.id).expect(200)).body as VolumeDetailBody;
    const chapterId = chapters.chapters[0]?.id as string;

    const attempts = [
      shelf(stranger, spaceId),
      volumeDetail(stranger, spaceId, volume.id),
      chapterDetail(stranger, spaceId, volume.id, chapterId),
      volumeDetail(owner, spaceId, randomUUID()),
      chapterDetail(owner, spaceId, volume.id, randomUUID()),
    ];
    for (const attempt of await Promise.all(attempts)) {
      expect(attempt.status).toBe(404);
      expect((attempt.body as { code: string }).code).toBe('RESOURCE_NOT_ACCESSIBLE');
    }

    // 管理台凭据访问 C 端书架一律 401
    const { admin, cookie: adminCookie } = await seedAdminSession(app);
    const adminShelf = await shelf({ id: admin.id, cookie: adminCookie }, spaceId);
    expect(adminShelf.status).toBe(401);
    expect((adminShelf.body as { code: string }).code).toBe('AUTH_REQUIRED');

    const another = await establishSpace();
    const anotherVolume = (await createVolume(another.owner, another.spaceId).expect(201))
      .body as VolumeBody;
    expect((await volumeDetail(owner, spaceId, anotherVolume.id)).status).toBe(404);
    expect((await volumeDetail(another.owner, spaceId, volume.id)).status).toBe(404);
  });

  it('MEM2-03-AC-04/U-16 封锁后书架与章节按 CLOSED_UNSEALED 只读呈现', async () => {
    const { owner, partner, spaceId } = await establishSpace();
    const volume = (await createVolume(owner, spaceId).expect(201)).body as VolumeBody;
    const chapters = (await volumeDetail(owner, spaceId, volume.id).expect(200)).body as VolumeDetailBody;

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', owner.cookie)
      .send({ userId: partner.id })
      .expect(200);

    for (const actor of [owner, partner]) {
      const shelfBody = (await shelf(actor, spaceId).expect(200)).body as ShelfBody;
      expect(shelfBody.items[0]?.lifecycleState).toBe('CLOSED_UNSEALED');
      const detailBody = (await volumeDetail(actor, spaceId, volume.id).expect(200))
        .body as VolumeDetailBody;
      expect(detailBody.lifecycleState).toBe('CLOSED_UNSEALED');
      expect(detailBody.seal?.canConfirm ?? false).toBe(false);
      expect(
        (await chapterDetail(actor, spaceId, volume.id, chapters.chapters[0]?.id as string)).status,
      ).toBe(200);
    }
  });

  it('MEM2-03-AC-05 OPEN / GRACE / LOCKED 由注入的服务端时钟判定，客户端不能指定年份', async () => {
    const { owner, spaceId } = await establishSpace();
    const openAt = new Date('2028-06-01T00:00:00.000Z');

    const volume = (await withClock(openAt, async () =>
      (await createVolume(owner, spaceId, { year: 1999 }).expect(201)).body,
    )) as VolumeBody;
    expect(volume.year).toBe(2028);
    expect(volume.stage).toBe('OPEN');

    await withClock(new Date('2029-01-10T00:00:00.000Z'), async () => {
      const grace = (await shelf(owner, spaceId).expect(200)).body as ShelfBody;
      expect(grace.currentYear).toBe(2029);
      expect(grace.items.find((item) => item.id === volume.id)?.stage).toBe('GRACE');
    });

    await withClock(new Date('2029-02-10T00:00:00.000Z'), async () => {
      const locked = (await shelf(owner, spaceId).expect(200)).body as ShelfBody;
      expect(locked.items.find((item) => item.id === volume.id)?.stage).toBe('LOCKED');
      const detail = (await volumeDetail(owner, spaceId, volume.id).expect(200))
        .body as VolumeDetailBody;
      expect(detail.stage).toBe('LOCKED');
      expect(detail.chapters.every((item) => item.stage === 'LOCKED')).toBe(true);
    });
  });
});

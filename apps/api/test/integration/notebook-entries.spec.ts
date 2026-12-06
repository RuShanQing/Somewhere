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
} from './helpers';

interface Account {
  id: string;
  cookie: string;
}

interface EntryBody {
  id: string;
  spaceId: string;
  volumeId: string;
  chapterId: string | null;
  kind: string;
  state: string;
  title: string;
  content: Record<string, unknown>;
  body: string;
  eventDate: string | null;
  parentEntryId: string | null;
  revision: number;
  isMine: boolean;
  placedAt: string | null;
  placementKey: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

interface EntryListBody {
  items: EntryBody[];
}

interface VolumeBody {
  id: string;
  year: number;
  stats: { chapterCount: number; publishedEntryCount: number };
}

interface ShelfBody {
  items: VolumeBody[];
}

interface VolumeDetailBody {
  chapters: Array<{ id: string; quarter: number; entryCount: number }>;
}

interface SpaceBody {
  id: string;
  invitation: { id: string } | null;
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

function doc(text: string): Record<string, unknown> {
  return {
    schemaVersion: 1,
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

describe('MEM2-04 · 原创书页：草稿、发布与稳定入册排序（真实 PostgreSQL / HTTP 黑盒）', () => {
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

  async function establish(): Promise<{
    owner: Account;
    partner: Account;
    stranger: Account;
    spaceId: string;
    volumeId: string;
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
      volumeId: (volume.body as VolumeBody).id,
    };
  }

  function entriesPath(spaceId: string, volumeId: string): string {
    return `/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}/entries`;
  }

  function createEntry(account: Account, spaceId: string, volumeId: string, body: object) {
    return server()
      .post(entriesPath(spaceId, volumeId))
      .set('Cookie', account.cookie)
      .send(body);
  }

  function listEntries(account: Account, spaceId: string, volumeId: string, query = '') {
    return server()
      .get(`${entriesPath(spaceId, volumeId)}${query}`)
      .set('Cookie', account.cookie);
  }

  function getEntry(account: Account, spaceId: string, volumeId: string, entryId: string) {
    return server()
      .get(`${entriesPath(spaceId, volumeId)}/${entryId}`)
      .set('Cookie', account.cookie);
  }

  function patchEntry(
    account: Account,
    spaceId: string,
    volumeId: string,
    entryId: string,
    body: object,
  ) {
    return server()
      .patch(`${entriesPath(spaceId, volumeId)}/${entryId}`)
      .set('Cookie', account.cookie)
      .send(body);
  }

  function publishEntry(account: Account, spaceId: string, volumeId: string, entryId: string) {
    return server()
      .post(`${entriesPath(spaceId, volumeId)}/${entryId}/publish`)
      .set('Cookie', account.cookie)
      .send({});
  }

  async function withClock<T>(now: Date, run: () => Promise<T>): Promise<T> {
    const clock = app.get<TestClock | undefined>(CLOCK, { strict: false });
    if (!clock) {
      throw new Error('服务端时钟未注入：书页放置还不能按注入时间验证');
    }
    const original = clock.now;
    clock.now = () => now;
    try {
      return await run();
    } finally {
      clock.now = original;
    }
  }

  it('MEM2-04-RED-01 草稿仅作者可见；列表、详情、搜索都不泄露存在性，统计不计草稿', async () => {
    const { owner, partner, spaceId, volumeId } = await establish();

    const draft = await createEntry(owner, spaceId, volumeId, {
      kind: 'DIARY',
      title: '只给自己看的草稿',
      content: doc('草稿独有的关键词'),
    }).expect(201);
    const entry = draft.body as EntryBody;
    expect(entry.state).toBe('DRAFT');
    expect(entry.revision).toBe(1);
    expect(entry.isMine).toBe(true);
    expect(entry.placedAt).toBeNull();
    expect(entry.body).toContain('草稿独有的关键词');

    const ownList = (await listEntries(owner, spaceId, volumeId).expect(200)).body as EntryListBody;
    expect(ownList.items.map((item) => item.id)).toContain(entry.id);

    const partnerLists = await Promise.all([
      listEntries(partner, spaceId, volumeId),
      listEntries(partner, spaceId, volumeId, '?state=DRAFT'),
      listEntries(partner, spaceId, volumeId, '?query=%E8%8D%89%E7%A8%BF%E7%8B%AC%E6%9C%89'),
    ]);
    for (const response of partnerLists) {
      expect(response.status).toBe(200);
      expect((response.body as EntryListBody).items).toEqual([]);
    }
    expect((await getEntry(partner, spaceId, volumeId, entry.id)).status).toBe(404);
    expect((await publishEntry(partner, spaceId, volumeId, entry.id)).status).toBe(404);

    const shelf = (
      await server()
        .get(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes`)
        .set('Cookie', owner.cookie)
        .expect(200)
    ).body as ShelfBody;
    expect(shelf.items[0]?.stats.publishedEntryCount).toBe(0);
    const detail = (await server()
      .get(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes/${volumeId}`)
      .set('Cookie', owner.cookie)
      .expect(200)).body as VolumeDetailBody;
    expect(detail.chapters.every((item) => item.entryCount === 0)).toBe(true);
  });

  it('MEM2-04-RED-02 发布后另一成员可读；顺序只认 placedAt 与稳定 tie-break', async () => {
    const firstAt = new Date('2028-06-01T09:00:00.000Z');
    const secondAt = new Date('2028-06-01T10:00:00.000Z');
    // 年册年份由创建时的注入时钟决定；先建立 2028 年册，避免后续写入落在 LOCKED 年册。
    const { owner, partner, spaceId, volumeId } = await withClock(firstAt, () => establish());

    // 先创建的草稿最后发布，且带不同 eventDate：草稿创建时间与事件日期都不改序。
    const earlyDraft = (await withClock(firstAt, async () =>
      (await createEntry(owner, spaceId, volumeId, {
        kind: 'DIARY',
        title: '先写后发',
        content: doc('第一页'),
        eventDate: '2035-01-01T00:00:00.000Z',
      }).expect(201)).body,
    )) as EntryBody;
    const lateDraft = (await withClock(secondAt, async () =>
      (await createEntry(owner, spaceId, volumeId, {
        kind: 'NOTE',
        title: '后写先发',
        content: doc('第二页'),
        eventDate: '2001-01-01T00:00:00.000Z',
      }).expect(201)).body,
    )) as EntryBody;

    await withClock(firstAt, async () => {
      await publishEntry(owner, spaceId, volumeId, lateDraft.id).expect(200);
    });
    await withClock(secondAt, async () => {
      await publishEntry(owner, spaceId, volumeId, earlyDraft.id).expect(200);
    });

    const partnerList = (await listEntries(partner, spaceId, volumeId).expect(200))
      .body as EntryListBody;
    expect(partnerList.items.map((item) => item.id)).toEqual([lateDraft.id, earlyDraft.id]);
    expect(partnerList.items.every((item) => item.state === 'PUBLISHED')).toBe(true);
    expect(partnerList.items.every((item) => item.placedAt !== null)).toBe(true);
    expect(partnerList.items[0]?.chapterId).toBeTruthy();

    // 编辑已发布条目只增 revision，不改 placedAt / placementKey / 顺序。
    const before = partnerList.items[0] as EntryBody;
    const edited = await patchEntry(owner, spaceId, volumeId, before.id, {
      expectedRevision: before.revision,
      title: '改过标题',
      content: doc('改过正文'),
    }).expect(200);
    expect((edited.body as EntryBody).revision).toBe(before.revision + 1);
    const after = (await listEntries(partner, spaceId, volumeId).expect(200)).body as EntryListBody;
    expect(after.items.map((item) => item.id)).toEqual([lateDraft.id, earlyDraft.id]);
    expect(after.items[0]?.placedAt).toBe(before.placedAt);
    expect(after.items[0]?.placementKey).toBe(before.placementKey);
    expect(after.items[0]?.title).toBe('改过标题');

    // 同刻并发发布不重复、不丢页；两次读取顺序一致。
    const concurrentDrafts = await Promise.all([
      createEntry(owner, spaceId, volumeId, { kind: 'NOTE', title: '并发甲', content: doc('甲') }),
      createEntry(owner, spaceId, volumeId, { kind: 'NOTE', title: '并发乙', content: doc('乙') }),
    ]);
    const ids = concurrentDrafts.map((item) => (item.body as EntryBody).id);
    await withClock(new Date('2028-06-02T00:00:00.000Z'), async () => {
      const results = await Promise.all(ids.map((id) => publishEntry(owner, spaceId, volumeId, id)));
      expect(results.map((item) => item.status).sort()).toEqual([200, 200]);
    });
    const stable = (await listEntries(partner, spaceId, volumeId).expect(200)).body as EntryListBody;
    const again = (await listEntries(owner, spaceId, volumeId).expect(200)).body as EntryListBody;
    expect(stable.items.map((item) => item.id)).toEqual(again.items.map((item) => item.id));
    expect(stable.items).toHaveLength(4);
    expect(new Set(stable.items.map((item) => item.id)).size).toBe(4);

    // 书内发布不产生第二条投递管线。
    expect(
      (await server().get('/api/v1/postcards/transit').set('Cookie', owner.cookie).expect(200)).body,
    ).toEqual([]);
    expect(JSON.stringify(stable)).not.toMatch(/SENT|DELIVERED|deliveredAt|readAt/i);
  });

  it('MEM2-04-AC-03 ECHO 独立成页可跳回来源，不移动顺序、不无限嵌套', async () => {
    const { owner, partner, spaceId, volumeId } = await establish();
    const note = (await createEntry(owner, spaceId, volumeId, {
      kind: 'NOTE',
      title: '原留笺',
      content: doc('来源'),
    }).expect(201)).body as EntryBody;
    await publishEntry(owner, spaceId, volumeId, note.id).expect(200);

    const echo = (await createEntry(owner, spaceId, volumeId, {
      kind: 'ECHO',
      title: '回音',
      content: doc('回应'),
      parentEntryId: note.id,
    }).expect(201)).body as EntryBody;
    expect(echo.parentEntryId).toBe(note.id);
    await publishEntry(owner, spaceId, volumeId, echo.id).expect(200);

    const list = (await listEntries(partner, spaceId, volumeId).expect(200)).body as EntryListBody;
    expect(list.items.map((item) => item.id)).toEqual([note.id, echo.id]);
    expect(list.items[1]?.parentEntryId).toBe(note.id);

    const invalidParents = [
      { kind: 'ECHO', title: '回音作来源', content: doc('非法'), parentEntryId: echo.id },
      { kind: 'ECHO', title: '草稿作来源', content: doc('非法'), parentEntryId: randomUUID() },
      { kind: 'DIARY', title: '普通页误带来源', content: doc('非法'), parentEntryId: note.id },
    ];
    for (const body of invalidParents) {
      expect((await createEntry(owner, spaceId, volumeId, body)).status).toBe(422);
    }
    expect((await createEntry(owner, spaceId, volumeId, {
      kind: 'ECHO', title: '缺来源', content: doc('非法'),
    })).status).toBe(422);
  });

  it('MEM2-04-AC-04 并发编辑 409 不静默覆盖；白名单拒绝任意 HTML / JS', async () => {
    const { owner, spaceId, volumeId } = await establish();
    const entry = (await createEntry(owner, spaceId, volumeId, {
      kind: 'DIARY', title: '并发编辑', content: doc('原文'),
    }).expect(201)).body as EntryBody;

    const results = await Promise.all([
      patchEntry(owner, spaceId, volumeId, entry.id, {
        expectedRevision: 1, title: '甲设备', content: doc('甲的修改'),
      }),
      patchEntry(owner, spaceId, volumeId, entry.id, {
        expectedRevision: 1, title: '乙设备', content: doc('乙的修改'),
      }),
    ]);
    expect(results.map((item) => item.status).sort()).toEqual([200, 409]);
    const conflict = results.find((item) => item.status === 409);
    expect((conflict?.body as { code: string }).code).toBe('NOTEBOOK_ENTRY_CONFLICT');
    const final = (await getEntry(owner, spaceId, volumeId, entry.id).expect(200)).body as EntryBody;
    expect(final.revision).toBe(2);
    expect(['甲设备', '乙设备']).toContain(final.title);

    const rejected = [
      { kind: 'DIARY', title: '脚本', content: { type: 'doc', schemaVersion: 1, content: [{ type: 'html', text: '<script>alert(1)</script>' }] } },
      { kind: 'DIARY', title: '未知字段', content: { type: 'doc', schemaVersion: 1, content: [{ type: 'paragraph', text: 'x', onclick: 'alert(1)' }] } },
      { kind: 'LETTER', title: '非法类型', content: doc('x') },
    ];
    for (const body of rejected) {
      expect((await createEntry(owner, spaceId, volumeId, body)).status).toBe(422);
    }
  });

  it('MEM2-04-AC-05/U-16 非成员与猜 ID 一律 404；封锁按只读降级；统计只数已发布行', async () => {
    const { owner, partner, stranger, spaceId, volumeId } = await establish();
    const draft = (await createEntry(owner, spaceId, volumeId, {
      kind: 'DIARY', title: '待发布', content: doc('一'),
    }).expect(201)).body as EntryBody;
    const second = (await createEntry(partner, spaceId, volumeId, {
      kind: 'NOTE', title: '另一人', content: doc('二'),
    }).expect(201)).body as EntryBody;
    await publishEntry(owner, spaceId, volumeId, draft.id).expect(200);
    await publishEntry(partner, spaceId, volumeId, second.id).expect(200);

    const shelf = (
      await server().get(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes`)
        .set('Cookie', owner.cookie).expect(200)
    ).body as ShelfBody;
    expect(shelf.items[0]?.stats.publishedEntryCount).toBe(2);

    const attempts = [
      listEntries(stranger, spaceId, volumeId),
      getEntry(stranger, spaceId, volumeId, draft.id),
      createEntry(stranger, spaceId, volumeId, { kind: 'NOTE', title: 'x', content: doc('x') }),
      getEntry(owner, spaceId, volumeId, randomUUID()),
    ];
    for (const attempt of await Promise.all(attempts)) {
      expect(attempt.status).toBe(404);
      expect((attempt.body as { code: string }).code).toBe('RESOURCE_NOT_ACCESSIBLE');
    }

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', owner.cookie)
      .send({ userId: partner.id })
      .expect(200);
    // U-16：封锁后按 CLOSED_UNSEALED 只读呈现，历史已发布内容双方仍可读。
    for (const actor of [owner, partner]) {
      const list = (await listEntries(actor, spaceId, volumeId).expect(200))
        .body as EntryListBody;
      expect(list.items.map((item) => item.id).sort()).toEqual([draft.id, second.id].sort());
      expect(list.items.every((item) => item.state === 'PUBLISHED')).toBe(true);
    }
  });
});

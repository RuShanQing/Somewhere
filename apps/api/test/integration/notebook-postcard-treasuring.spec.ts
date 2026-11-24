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
} from './helpers';

/**
 * MEM2-08 邮局明信片单方珍藏（真实 HTTP 黑盒）。
 *
 * 邮局投递是时间驱动的，黑盒无法等一天，所以源信由数据库夹具准备（与 postcard-archive 同法），
 * 珍藏动作、授权判定与占位一律走真实端点。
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

const BODY = '海风把盐留在信封上。';

describe('MEM2-08 · 邮局明信片单方珍藏（真实 HTTP 黑盒）', () => {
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

  async function register(prefix: string): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `treasure.${prefix}.${randomUUID()}@example.test`, nickname: prefix }))
      .expect(201);
    return { id: (response.body as { id: string }).id, cookie: sessionCookiePair(response) };
  }

  async function establish(): Promise<Ctx> {
    const owner = await register('甲');
    const partner = await register('乙');
    const stranger = await register('丙');
    const space = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const spaceId = (space.body as { id: string }).id;
    await server()
      .post(
        `/api/v1/memories/notebooks/invitations/${(space.body as { invitation: { id: string } }).invitation.id}/accept`,
      )
      .set('Cookie', partner.cookie)
      .expect(200);
    const volume = await server()
      .post(`/api/v1/memories/notebooks/spaces/${spaceId}/volumes`)
      .set('Cookie', owner.cookie)
      .send({})
      .expect(201);
    return { owner, partner, stranger, spaceId, volumeId: (volume.body as { id: string }).id };
  }

  async function seedPostcard(input: {
    senderId: string;
    receiverId: string;
    status?: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED';
    deliverAt?: Date;
    body?: string;
  }): Promise<string> {
    const status = input.status ?? 'DELIVERED';
    const deliverAt = input.deliverAt ?? new Date(Date.now() - 60_000);
    const row = await prisma.postcard.create({
      data: {
        senderId: input.senderId,
        receiverId: input.receiverId,
        body: input.body ?? BODY,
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

  function treasure(cookie: string, ctx: Pick<Ctx, 'spaceId' | 'volumeId'>, postcardId: string) {
    return server()
      .post(
        `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}/postcard-references`,
      )
      .set('Cookie', cookie)
      .send({ postcardId });
  }

  function listEntries(cookie: string, ctx: Pick<Ctx, 'spaceId' | 'volumeId'>, query = '') {
    return server()
      .get(
        `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}/entries${query}`,
      )
      .set('Cookie', cookie);
  }

  function candidates(cookie: string, ctx: Pick<Ctx, 'spaceId' | 'volumeId'>) {
    return server()
      .get(
        `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}/postcard-candidates`,
      )
      .set('Cookie', cookie);
  }

  it('AC-1 单方珍藏已送达明信片：201、只存引用、不经过另一位成员确认', async () => {
    const ctx = await establish();
    const postcardId = await seedPostcard({ senderId: ctx.partner.id, receiverId: ctx.owner.id });

    const response = await treasure(ctx.owner.cookie, ctx, postcardId);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      postcardId,
      available: true,
      body: BODY,
    });
    expect((response.body as { placementKey: string }).placementKey).toMatch(/^[0-9a-f-]{36}$/);

    const rows = await prisma.postcardReference.findMany({ where: { volumeId: ctx.volumeId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ postcardId, createdById: ctx.owner.id, spaceId: ctx.spaceId });
    // 只存引用：表里没有任何正文字段。
    expect(Object.keys(rows[0]!)).not.toContain('body');

    const list = await listEntries(ctx.owner.cookie, ctx);
    expect(list.status).toBe(200);
    const body = list.body as {
      items: unknown[];
      postcardReferences: Array<{ id: string; available: boolean; body: string | null }>;
      pageOrder: Array<{ kind: string; id: string }>;
    };
    expect(body.postcardReferences).toHaveLength(1);
    expect(body.postcardReferences[0]).toMatchObject({ available: true, body: BODY });
    expect(body.pageOrder).toEqual([{ kind: 'POSTCARD_REF', id: body.postcardReferences[0]!.id }]);
    // 另一位成员也看到同一页，但没有任何「确认」痕迹。
    const partnerList = await listEntries(ctx.partner.cookie, ctx);
    expect((partnerList.body as { postcardReferences: unknown[] }).postcardReferences).toHaveLength(1);
  });

  it('AC-2 未送达、未到点、第三人、跨书房、不存在一律 404', async () => {
    const ctx = await establish();
    const inTransit = await seedPostcard({
      senderId: ctx.partner.id,
      receiverId: ctx.owner.id,
      status: 'IN_TRANSIT',
    });
    const future = await seedPostcard({
      senderId: ctx.partner.id,
      receiverId: ctx.owner.id,
      deliverAt: new Date(Date.now() + 86_400_000),
    });
    const thirdParty = await seedPostcard({
      senderId: ctx.owner.id,
      receiverId: ctx.stranger.id,
    });
    const otherPair = await seedPostcard({
      senderId: ctx.stranger.id,
      receiverId: ctx.partner.id,
    });

    for (const postcardId of [inTransit, future, thirdParty, otherPair, randomUUID()]) {
      const response = await treasure(ctx.owner.cookie, ctx, postcardId);
      expect(response.status).toBe(404);
      expect((response.body as { code: string }).code).toBe('RESOURCE_NOT_ACCESSIBLE');
    }

    // 非书房成员连入口都不存在。
    expect((await treasure(ctx.stranger.cookie, ctx, thirdParty)).status).toBe(404);
    // 另一个书房的年册不能接收本册的引用。
    const other = await establish();
    expect((await treasure(ctx.owner.cookie, other, await seedPostcard({
      senderId: ctx.partner.id,
      receiverId: ctx.owner.id,
    }))).status).toBe(404);

    expect(await prisma.postcardReference.count()).toBe(0);
  });

  it('AC-3 源信受限后只显示安全占位：不返回正文、日期与源信 ID', async () => {
    const ctx = await establish();
    const postcardId = await seedPostcard({ senderId: ctx.partner.id, receiverId: ctx.owner.id });
    expect((await treasure(ctx.owner.cookie, ctx, postcardId)).status).toBe(201);

    await prisma.postcard.update({ where: { id: postcardId }, data: { status: 'RESTRICTED' } });

    const list = await listEntries(ctx.partner.cookie, ctx);
    expect(list.status).toBe(200);
    const references = (list.body as { postcardReferences: Array<Record<string, unknown>> })
      .postcardReferences;
    expect(references).toHaveLength(1);
    expect(references[0]).toMatchObject({
      available: false,
      body: null,
      postcardId: null,
      sentAt: null,
      deliveredAt: null,
    });
    // 占位仍然保留书页定位信息，且响应里不出现原文。
    expect(references[0]!.placedAt).toBeTruthy();
    expect(references[0]!.placementKey).toBeTruthy();
    expect(JSON.stringify(list.body)).not.toContain(BODY);
    // 引用行本身不因源信受限而被删除。
    expect(await prisma.postcardReference.count()).toBe(1);
  });

  it('PATCH-08 非本册双方的引用行只返回安全占位（数据库完整性防御）', async () => {
    const ctx = await establish();
    const foreignBody = '这封信只发生在我和第三人之间。';
    // 这封信发生在本册成员 A 与第三人 C 之间：公开珍藏入口会拒绝它（AC-2），
    // 所以这里直接写数据库，模拟迁移失误或未来某个写面漏掉配对校验。
    // 本用例不是用户可达路径，只证明读取侧不依赖写入侧的唯一一道校验。
    const thirdPartyPostcard = await seedPostcard({
      senderId: ctx.owner.id,
      receiverId: ctx.stranger.id,
      body: foreignBody,
    });
    const chapter = await prisma.volumeChapter.findFirstOrThrow({
      where: { volumeId: ctx.volumeId, quarter: 1 },
    });
    await prisma.postcardReference.create({
      data: {
        spaceId: ctx.spaceId,
        volumeId: ctx.volumeId,
        chapterId: chapter.id,
        postcardId: thirdPartyPostcard,
        createdById: ctx.owner.id,
        placedAt: new Date(),
        placementKey: randomUUID(),
      },
    });

    // 读者是这封信的寄件人：邮局侧确实允许他读正文，书册侧仍必须按「本册双方」收窄。
    const list = await listEntries(ctx.owner.cookie, ctx);
    expect(list.status).toBe(200);
    const body = list.body as {
      postcardReferences: Array<Record<string, unknown>>;
      pageOrder: Array<{ kind: string; id: string }>;
    };
    expect(body.postcardReferences).toHaveLength(1);
    expect(body.postcardReferences[0]).toMatchObject({
      available: false,
      postcardId: null,
      body: null,
      sentAt: null,
      deliveredAt: null,
    });
    // 结构标识留在阅读顺序里，正文与元数据一点不剩。
    expect(body.pageOrder).toEqual([{ kind: 'POSTCARD_REF', id: body.postcardReferences[0]!.id }]);
    expect(JSON.stringify(list.body)).not.toContain(foreignBody);

    // 另一位成员本来就读不到这封信；行为不因加固而改变。
    const partnerList = await listEntries(ctx.partner.cookie, ctx);
    expect(
      (partnerList.body as { postcardReferences: Array<{ available: boolean }> })
        .postcardReferences[0]?.available,
    ).toBe(false);

    // 引用行不因收窄而被删除：这不是撤回，也不是清理。
    expect(await prisma.postcardReference.count({ where: { volumeId: ctx.volumeId } })).toBe(1);
  });

  it('AC-4 重复与并发珍藏都只留一条引用', async () => {
    const ctx = await establish();
    const postcardId = await seedPostcard({ senderId: ctx.partner.id, receiverId: ctx.owner.id });

    const first = await treasure(ctx.owner.cookie, ctx, postcardId);
    const second = await treasure(ctx.owner.cookie, ctx, postcardId);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect((second.body as { id: string }).id).toBe((first.body as { id: string }).id);

    const burst = await Promise.all(
      Array.from({ length: 5 }, () =>
        treasure(ctx.partner.cookie, ctx, postcardId).then((response) => response),
      ),
    );
    const ids = new Set(
      burst.map((response) => (response.body as { id: string }).id).filter(Boolean),
    );
    expect(burst.every((response) => response.status === 201)).toBe(true);
    expect(ids.size).toBe(1);
    expect(await prisma.postcardReference.count({ where: { volumeId: ctx.volumeId } })).toBe(1);
  });

  it('AC-5 珍藏不改动邮局状态与投递时间', async () => {
    const ctx = await establish();
    const postcardId = await seedPostcard({ senderId: ctx.partner.id, receiverId: ctx.owner.id });
    const before = await prisma.postcard.findUniqueOrThrow({ where: { id: postcardId } });

    expect((await treasure(ctx.owner.cookie, ctx, postcardId)).status).toBe(201);

    const after = await prisma.postcard.findUniqueOrThrow({ where: { id: postcardId } });
    expect(after.status).toBe(before.status);
    expect(after.deliverAt.getTime()).toBe(before.deliverAt.getTime());
    expect(after.deliveredAt?.getTime()).toBe(before.deliveredAt?.getTime());
  });

  it('AC-3 候选列表只给本册尚未珍藏的可读来信，珍藏后消失', async () => {
    const ctx = await establish();
    const incoming = await seedPostcard({ senderId: ctx.partner.id, receiverId: ctx.owner.id });
    const outgoing = await seedPostcard({ senderId: ctx.owner.id, receiverId: ctx.partner.id });
    await seedPostcard({ senderId: ctx.partner.id, receiverId: ctx.owner.id, status: 'IN_TRANSIT' });
    await seedPostcard({ senderId: ctx.owner.id, receiverId: ctx.stranger.id });

    const before = await candidates(ctx.owner.cookie, ctx);
    expect(before.status).toBe(200);
    const items = (before.body as { items: Array<{ postcardId: string; fromMe: boolean; excerpt: string }> })
      .items;
    expect(items.map((item) => item.postcardId).sort()).toEqual([incoming, outgoing].sort());
    expect(items.find((item) => item.postcardId === incoming)?.fromMe).toBe(false);
    expect(items.find((item) => item.postcardId === outgoing)?.fromMe).toBe(true);
    expect(items.every((item) => item.excerpt.startsWith('海风'))).toBe(true);

    expect((await treasure(ctx.owner.cookie, ctx, incoming)).status).toBe(201);
    const after = await candidates(ctx.owner.cookie, ctx);
    expect(
      (after.body as { items: Array<{ postcardId: string }> }).items.map((item) => item.postcardId),
    ).toEqual([outgoing]);
  });

  it('AC-1 阅读顺序把已发布条目与珍藏引用排在同一条序列里', async () => {
    const ctx = await establish();
    const entry = await server()
      .post(`/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}/entries`)
      .set('Cookie', ctx.owner.cookie)
      .send({
        kind: 'NOTE',
        title: '先写的一页',
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文' }] }],
        },
      })
      .expect(201);
    const entryId = (entry.body as { id: string }).id;
    await server()
      .post(
        `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}/entries/${entryId}/publish`,
      )
      .set('Cookie', ctx.owner.cookie)
      .send({})
      .expect(200);

    const postcardId = await seedPostcard({ senderId: ctx.partner.id, receiverId: ctx.owner.id });
    const reference = await treasure(ctx.partner.cookie, ctx, postcardId);
    expect(reference.status).toBe(201);

    const list = await listEntries(ctx.owner.cookie, ctx);
    const pageOrder = (list.body as { pageOrder: Array<{ kind: string; id: string }> }).pageOrder;
    expect(pageOrder).toEqual([
      { kind: 'ENTRY', id: entryId },
      { kind: 'POSTCARD_REF', id: (reference.body as { id: string }).id },
    ]);

    // 草稿视图与全文搜索都不带珍藏引用。
    const drafts = await listEntries(ctx.owner.cookie, ctx, '?state=DRAFT');
    expect((drafts.body as { postcardReferences: unknown[] }).postcardReferences).toHaveLength(0);
    const searched = await listEntries(ctx.owner.cookie, ctx, '?query=正文');
    expect((searched.body as { postcardReferences: unknown[] }).postcardReferences).toHaveLength(0);
  });
});

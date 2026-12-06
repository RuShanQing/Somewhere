import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryService } from '../../src/modules/memory/memory.service';
import { PostcardDeliveryService } from '../../src/modules/postcard/postcard-delivery.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  seedPassage,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface Account {
  id: string;
  cookie: string;
}

interface JourneyExchangeBody {
  direction: 'SENT' | 'RECEIVED';
  status: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED';
  sentAt: string;
  deliveredAt: string | null;
  canOpen: boolean;
  postcardId: string;
  canReply: boolean;
  hasReply: boolean;
}

interface JourneyBody {
  passageId: string;
  kind: 'ONE_OFF' | 'ONGOING';
  progressStatus: 'ACTIVE' | 'COMPLETED' | 'ENDED';
  deliveryProgress: {
    selfState: 'NONE' | 'IN_TRANSIT' | 'DELIVERED' | 'UNAVAILABLE';
    counterpartState: 'NONE' | 'IN_TRANSIT' | 'DELIVERED' | 'UNAVAILABLE';
    bilateralDelivered: boolean;
    selfDeliveredCount: number;
    counterpartDeliveredCount: number;
    asOf: string;
  };
  exchanges?: JourneyExchangeBody[];
  keepsake?: {
    theme: string;
    completedAt: string;
    cityLabels: string[];
    kind: 'ONE_OFF' | 'ONGOING';
    bilateralDelivered: boolean;
    diaryAvailability: 'READY' | 'PENDING' | 'NO_ACCESS';
    diaryId: string | null;
  } | null;
}

interface JourneyListBody {
  items: JourneyBody[];
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('JOURNEY · 共途旅程读取（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cityId = '';

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    await ensureCitiesSeeded(app);
    const city = await prisma.city.findFirstOrThrow({ select: { id: true } });
    cityId = city.id;
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
    await ensureCitiesSeeded(app);
    const city = await prisma.city.findFirstOrThrow({ select: { id: true } });
    cityId = city.id;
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

  async function seedPostcard(input: {
    senderId: string;
    receiverId: string;
    passageId: string;
    status: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED';
    replyToPostcardId?: string;
  }): Promise<string> {
    const deliverAt = new Date(Date.now() + 60 * 60 * 1000);
    const created = await prisma.postcard.create({
      data: {
        senderId: input.senderId,
        receiverId: input.receiverId,
        passageId: input.passageId,
        replyToPostcardId: input.replyToPostcardId ?? null,
        body: '双邮戳测试正文，不应出现在旅程响应里',
        status: input.status,
        originCityId: cityId,
        destinationCityId: cityId,
        sentAt: new Date(deliverAt.getTime() - 12 * 60 * 60 * 1000),
        deliverAt,
        ...(input.status === 'DELIVERED' ? { deliveredAt: deliverAt } : {}),
      },
      select: { id: true },
    });
    return created.id;
  }

  async function journey(account: Account, passageId: string): Promise<JourneyBody> {
    const response = await server()
      .get(`/api/v1/passages/${passageId}/journey`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as JourneyBody;
  }

  async function timeline(
    account: Account,
    passageId: string,
    query = '',
  ): Promise<{ items: Array<{ id: string; kind: string; occurredAt: string }>; nextCursor: string | null }> {
    const response = await server()
      .get(`/api/v1/passages/${passageId}/timeline${query}`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as { items: Array<{ id: string; kind: string; occurredAt: string }>; nextCursor: string | null };
  }

  async function lineage(
    account: Account,
    passageId: string,
    query = '',
  ): Promise<{
    items: Array<{ passageId: string; topic: string; role: string }>;
    currentPassageId: string;
    truncated: boolean;
    nextCursor: string | null;
  }> {
    const response = await server()
      .get(`/api/v1/passages/${passageId}/lineage${query}`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as {
      items: Array<{ passageId: string; topic: string; role: string }>;
      currentPassageId: string;
      truncated: boolean;
      nextCursor: string | null;
    };
  }

  it('匿名 401；非参与者与不存在的共途一律 404', async () => {
    const viewer = await register('viewer');
    const outsider = await register('outsider');
    const { id } = await seedPassage(app, {
      topic: '只给参与者看的旅程',
      participants: [{ userId: viewer.id }, { userId: outsider.id }],
    });
    const stranger = await register('stranger');

    await server().get(`/api/v1/passages/${id}/journey`).expect(401);

    await server()
      .get('/api/v1/passages/00000000-0000-4000-8000-000000000000/journey')
      .set('Cookie', viewer.cookie)
      .expect(404);

    await server()
      .get(`/api/v1/passages/${id}/journey`)
      .set('Cookie', stranger.cookie)
      .expect(404);
  });

  it('只有一方送达时只点亮该方向，不判成双向完成', async () => {
    const viewer = await register('one-side');
    const other = await register('one-side-peer');
    const { id } = await seedPassage(app, {
      topic: '单向抵达',
      participants: [{ userId: viewer.id }, { userId: other.id }],
    });
    await seedPostcard({
      senderId: viewer.id,
      receiverId: other.id,
      passageId: id,
      status: 'DELIVERED',
    });

    const body = await journey(viewer, id);
    expect(body.deliveryProgress.selfState).toBe('DELIVERED');
    expect(body.deliveryProgress.counterpartState).toBe('NONE');
    expect(body.deliveryProgress.bilateralDelivered).toBe(false);
    expect(body.progressStatus).toBe('ACTIVE');

    const peerView = await journey(other, id);
    expect(peerView.deliveryProgress.selfState).toBe('NONE');
    expect(peerView.deliveryProgress.counterpartState).toBe('DELIVERED');
  });

  it('一方多封送达不折算成双方各一封；对方在途对收件人保持尚未寄出（PASS3-04B）', async () => {
    const viewer = await register('multi');
    const other = await register('multi-peer');
    const { id } = await seedPassage(app, {
      topic: '几封信都在路上',
      participants: [{ userId: viewer.id }, { userId: other.id }],
    });
    await seedPostcard({ senderId: viewer.id, receiverId: other.id, passageId: id, status: 'DELIVERED' });
    await seedPostcard({ senderId: viewer.id, receiverId: other.id, passageId: id, status: 'DELIVERED' });
    await seedPostcard({ senderId: other.id, receiverId: viewer.id, passageId: id, status: 'IN_TRANSIT' });

    const body = await journey(viewer, id);
    expect(body.deliveryProgress.selfState).toBe('DELIVERED');
    expect(body.deliveryProgress.counterpartState).toBe('NONE');
    expect(body.deliveryProgress.bilateralDelivered).toBe(false);
    expect(body.deliveryProgress.selfDeliveredCount).toBe(2);
    expect(body.deliveryProgress.counterpartDeliveredCount).toBe(0);

    // 寄件人自己仍能看到在途进度。
    const senderView = await journey(other, id);
    expect(senderView.deliveryProgress.selfState).toBe('IN_TRANSIT');
    expect(senderView.deliveryProgress.counterpartState).toBe('DELIVERED');
    expect(senderView.deliveryProgress.counterpartDeliveredCount).toBe(2);
  });

  it('受限信件不计入已抵达，该方向呈暂时无法确认', async () => {
    const viewer = await register('restricted');
    const other = await register('restricted-peer');
    const { id } = await seedPassage(app, {
      topic: '被拦下的一封',
      participants: [{ userId: viewer.id }, { userId: other.id }],
    });
    await seedPostcard({ senderId: viewer.id, receiverId: other.id, passageId: id, status: 'RESTRICTED' });

    const body = await journey(viewer, id);
    expect(body.deliveryProgress.selfState).toBe('UNAVAILABLE');
    expect(body.deliveryProgress.counterpartState).toBe('NONE');
    expect(body.deliveryProgress.bilateralDelivered).toBe(false);
  });

  it('ONGOING 双向送达也不自动完成', async () => {
    const viewer = await register('ongoing');
    const other = await register('ongoing-peer');
    const { id } = await seedPassage(app, {
      topic: '长期分享的一程',
      kind: 'ONGOING',
      participants: [{ userId: viewer.id }, { userId: other.id }],
    });
    await seedPostcard({ senderId: viewer.id, receiverId: other.id, passageId: id, status: 'DELIVERED' });
    await seedPostcard({ senderId: viewer.id, receiverId: other.id, passageId: id, status: 'DELIVERED' });
    await seedPostcard({ senderId: other.id, receiverId: viewer.id, passageId: id, status: 'DELIVERED' });

    await app.get(PostcardDeliveryService).deliverDue(10);

    const body = await journey(viewer, id);
    expect(body.deliveryProgress.bilateralDelivered).toBe(true);
    expect(body.progressStatus).toBe('ACTIVE');
    // ONGOING 双邮戳客观计数：只数已抵达，不折算方向。
    expect(body.deliveryProgress.selfDeliveredCount).toBe(2);
    expect(body.deliveryProgress.counterpartDeliveredCount).toBe(1);
  });

  it('响应不含正文；批量接口只返回本人参与的共途', async () => {
    const viewer = await register('batch');
    const other = await register('batch-peer');
    const outsider = await register('batch-outsider');
    const mine = await seedPassage(app, {
      topic: '我的旅程',
      participants: [{ userId: viewer.id }, { userId: other.id }],
    });
    const theirs = await seedPassage(app, {
      topic: '别人的旅程',
      participants: [{ userId: other.id }, { userId: outsider.id }],
    });
    await seedPostcard({
      senderId: viewer.id,
      receiverId: other.id,
      passageId: mine.id,
      status: 'DELIVERED',
    });

    const single = await server()
      .get(`/api/v1/passages/${mine.id}/journey`)
      .set('Cookie', viewer.cookie)
      .expect(200);
    expect(JSON.stringify(single.body)).not.toContain('双邮戳测试正文');
    expect(JSON.stringify(single.body)).not.toContain('"body"');
    expect((single.body as JourneyBody).exchanges).toHaveLength(1);

    const batch = await server()
      .get(`/api/v1/journeys?passageIds=${mine.id},${theirs.id}`)
      .set('Cookie', viewer.cookie)
      .expect(200);
    const items = (batch.body as JourneyListBody).items;
    expect(items).toHaveLength(1);
    expect(items[0]?.passageId).toBe(mine.id);
    // 批量接口不返回 exchanges（防 N+1），但客观抵达计数仍在。
    expect(items[0]?.exchanges).toBeUndefined();
    expect(items[0]?.deliveryProgress.selfDeliveredCount).toBe(1);
    expect(items[0]?.deliveryProgress.counterpartDeliveredCount).toBe(0);
  });

  it('PASS3-04B exchanges 对收件人整条隐匿对方在途信件（含托管首信形态），不返回占位行', async () => {
    const viewer = await register('ex-iso');
    const peer = await register('ex-iso-peer');
    const { id } = await seedPassage(app, {
      topic: '往来的隔离',
      kind: 'ONGOING',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const mine = await seedPostcard({ senderId: viewer.id, receiverId: peer.id, passageId: id, status: 'DELIVERED' });
    // 托管首信接受后与普通在途信在数据层同构：IN_TRANSIT 且未送达。
    const peerTransit = await seedPostcard({ senderId: peer.id, receiverId: viewer.id, passageId: id, status: 'IN_TRANSIT' });

    const viewerBody = await journey(viewer, id);
    const exchanges = viewerBody.exchanges ?? [];
    expect(exchanges.map((item) => item.postcardId)).toEqual([mine]);
    expect(JSON.stringify(viewerBody)).not.toContain(peerTransit);
    expect(exchanges.every((item) => item.postcardId !== null)).toBe(true);
    expect(exchanges[0]?.direction).toBe('SENT');

    // 寄件人自己看得到在途信；来信已送达可回信。
    const peerBody = await journey(peer, id);
    const peerExchanges = peerBody.exchanges ?? [];
    expect(peerExchanges.map((item) => item.postcardId).sort()).toEqual([mine, peerTransit].sort());
    const inTransit = peerExchanges.find((item) => item.postcardId === peerTransit);
    expect(inTransit?.direction).toBe('SENT');
    expect(inTransit?.status).toBe('IN_TRANSIT');
    expect(inTransit?.canOpen).toBe(true);
    const received = peerExchanges.find((item) => item.postcardId === mine);
    expect(received?.direction).toBe('RECEIVED');
    expect(received?.canReply).toBe(true);
    expect(JSON.stringify(peerBody)).not.toContain('"body"');
  });

  it('PASS3-04B hasReply 只在可见集合内判定：对方回信在途时不泄露已回信', async () => {
    const viewer = await register('ex-reply');
    const peer = await register('ex-reply-peer');
    const { id } = await seedPassage(app, {
      topic: '回信在路上',
      kind: 'ONGOING',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const original = await seedPostcard({ senderId: viewer.id, receiverId: peer.id, passageId: id, status: 'DELIVERED' });
    await seedPostcard({
      senderId: peer.id,
      receiverId: viewer.id,
      passageId: id,
      status: 'IN_TRANSIT',
      replyToPostcardId: original,
    });

    const viewerExchanges = (await journey(viewer, id)).exchanges ?? [];
    expect(viewerExchanges).toHaveLength(1);
    expect(viewerExchanges[0]?.hasReply).toBe(false);

    const peerExchanges = (await journey(peer, id)).exchanges ?? [];
    expect(peerExchanges.find((item) => item.postcardId === original)?.hasReply).toBe(true);
  });

  it('PASS3-04B 停泊后 exchanges 的 canReply 收敛为 false，受限来信只读不可回', async () => {
    const viewer = await register('ex-paused');
    const peer = await register('ex-paused-peer');
    const { id } = await seedPassage(app, {
      topic: '停泊的往来',
      kind: 'ONGOING',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const delivered = await seedPostcard({ senderId: peer.id, receiverId: viewer.id, passageId: id, status: 'DELIVERED' });
    const restricted = await seedPostcard({ senderId: peer.id, receiverId: viewer.id, passageId: id, status: 'RESTRICTED' });

    const before = (await journey(viewer, id)).exchanges ?? [];
    expect(before.find((item) => item.postcardId === delivered)?.canReply).toBe(true);
    const restrictedItem = before.find((item) => item.postcardId === restricted);
    expect(restrictedItem?.status).toBe('RESTRICTED');
    expect(restrictedItem?.canReply).toBe(false);

    await server()
      .post(`/api/v1/passages/${id}/pause`)
      .set('Cookie', peer.cookie)
      .expect(200);

    const after = (await journey(viewer, id)).exchanges ?? [];
    expect(after.every((item) => item.canReply === false)).toBe(true);
  });

  it('批量参数混入非法 ID 时静默忽略，不落到数据库报错', async () => {
    const viewer = await register('bad-ids');
    const other = await register('bad-ids-peer');
    const { id } = await seedPassage(app, {
      topic: '合法的一段',
      participants: [{ userId: viewer.id }, { userId: other.id }],
    });
    const notAUuid = '-'.repeat(36);

    const response = await server()
      .get(`/api/v1/journeys?passageIds=${notAUuid},${id}`)
      .set('Cookie', viewer.cookie)
      .expect(200);

    expect((response.body as JourneyListBody).items.map((item) => item.passageId)).toEqual([id]);
  });

  it('时间轴合并共途状态与信件事实，停泊只出现在本人视角', async () => {
    const viewer = await register('tl');
    const peer = await register('tl-peer');
    const { id } = await seedPassage(app, {
      topic: '有时间轴的一段',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    await seedPostcard({ senderId: viewer.id, receiverId: peer.id, passageId: id, status: 'DELIVERED' });
    await server()
      .post(`/api/v1/passages/${id}/pause`)
      .set('Cookie', viewer.cookie)
      .expect(200);

    const mine = await timeline(viewer, id);
    const mineKinds = mine.items.map((item) => item.kind);
    expect(mineKinds).toContain('CREATED');
    expect(mineKinds).toContain('SENT');
    expect(mineKinds).toContain('DELIVERED');
    expect(mineKinds).toContain('PAUSED');

    const theirs = await timeline(peer, id);
    const theirKinds = theirs.items.map((item) => item.kind);
    expect(theirKinds).toContain('CREATED');
    expect(theirKinds).toContain('DELIVERED');
    expect(theirKinds).not.toContain('PAUSED');

    expect(JSON.stringify(mine.items)).not.toContain('metadata');
    expect(JSON.stringify(mine.items)).not.toContain('双邮戳测试正文');
  });

  it('时间轴游标翻页不重复不漏项', async () => {
    const viewer = await register('tl-page');
    const peer = await register('tl-page-peer');
    const { id } = await seedPassage(app, {
      topic: '很多足迹的一段',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    for (let index = 0; index < 3; index += 1) {
      await seedPostcard({ senderId: viewer.id, receiverId: peer.id, passageId: id, status: 'DELIVERED' });
    }

    const all = await timeline(viewer, id);
    expect(all.items.length).toBeGreaterThan(4);

    const first = await timeline(viewer, id, '?limit=2');
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();

    const second = await timeline(viewer, id, `?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    const ids = [...first.items, ...second.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('受限信件不产生时间轴事件；非参与者读取 404', async () => {
    const viewer = await register('tl-restricted');
    const peer = await register('tl-restricted-peer');
    const stranger = await register('tl-stranger');
    const { id } = await seedPassage(app, {
      topic: '被拦下的一封',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    await seedPostcard({ senderId: viewer.id, receiverId: peer.id, passageId: id, status: 'RESTRICTED' });

    const mine = await timeline(viewer, id);
    // 共途建立本身仍是一条事件；受限信件不额外产生寄出或抵达。
    expect(mine.items.map((item) => item.kind)).toEqual(['CREATED']);

    await server()
      .get(`/api/v1/passages/${id}/timeline`)
      .set('Cookie', stranger.cookie)
      .expect(404);

    await server().get(`/api/v1/passages/${id}/timeline`).expect(401);
  });

  it('非法游标返回 422；对方在途信件不给收件人任何 SENT 节点（PASS3-04B）', async () => {
    const viewer = await register('tl-cursor');
    const peer = await register('tl-cursor-peer');
    const { id } = await seedPassage(app, {
      topic: '游标与入口',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    await seedPostcard({ senderId: peer.id, receiverId: viewer.id, passageId: id, status: 'IN_TRANSIT' });

    await server()
      .get(`/api/v1/passages/${id}/timeline?cursor=not-a-cursor`)
      .set('Cookie', viewer.cookie)
      .expect(422);

    const response = await server()
      .get(`/api/v1/passages/${id}/timeline`)
      .set('Cookie', viewer.cookie)
      .expect(200);
    const body = response.body as {
      items: Array<{ kind: string; relatedResource?: { type: string; id: string } }>;
    };
    // 在途绝对隔离：收件人连寄出事件都看不到，只剩共途创建。
    expect(body.items.map((item) => item.kind)).toEqual(['CREATED']);

    const senderView = await server()
      .get(`/api/v1/passages/${id}/timeline`)
      .set('Cookie', peer.cookie)
      .expect(200);
    const senderSent = (senderView.body as { items: Array<{ kind: string; relatedResource?: unknown }> }).items.find(
      (item) => item.kind === 'SENT',
    );
    expect(senderSent?.relatedResource).toBeDefined();
  });

  it('续程序列按时间串起前后各程，并标出当前这一程', async () => {
    const viewer = await register('ln');
    const peer = await register('ln-peer');
    const first = await seedPassage(app, {
      topic: '第一程',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const second = await seedPassage(app, {
      topic: '第二程',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const third = await seedPassage(app, {
      topic: '第三程',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    await prisma.passage.update({
      where: { id: second.id },
      data: { previousPassageId: first.id },
    });
    await prisma.passage.update({
      where: { id: third.id },
      data: { previousPassageId: second.id },
    });

    const middle = await lineage(viewer, second.id);
    expect(middle.items.map((item) => item.topic)).toEqual(['第一程', '第二程', '第三程']);
    expect(middle.items.map((item) => item.role)).toEqual(['PREVIOUS', 'CURRENT', 'NEXT']);
    expect(middle.currentPassageId).toBe(second.id);
    expect(middle.truncated).toBe(false);

    const latest = await lineage(viewer, third.id);
    expect(latest.items.map((item) => item.role)).toEqual(['PREVIOUS', 'PREVIOUS', 'CURRENT']);
  });

  it('同一上一程的两段续程按真实分支返回，不伪造单线', async () => {
    const viewer = await register('ln-branch');
    const peer = await register('ln-branch-peer');
    const root = await seedPassage(app, {
      topic: '共同的第一程',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const branchA = await seedPassage(app, {
      topic: '分支甲',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const branchB = await seedPassage(app, {
      topic: '分支乙',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    for (const id of [branchA.id, branchB.id]) {
      await prisma.passage.update({ where: { id }, data: { previousPassageId: root.id } });
    }

    const result = await lineage(viewer, root.id);
    const topics = result.items.map((item) => item.topic);
    expect(topics).toContain('分支甲');
    expect(topics).toContain('分支乙');
    expect(result.items.filter((item) => item.role === 'NEXT')).toHaveLength(2);
  });

  it('无权访问的历史段落截断且不泄露主题；非参与者 404', async () => {
    const viewer = await register('ln-hidden');
    const peer = await register('ln-hidden-peer');
    const outsider = await register('ln-outsider');
    const secret = await seedPassage(app, {
      topic: '不该被看到的一程',
      participants: [{ userId: peer.id }, { userId: outsider.id }],
    });
    const current = await seedPassage(app, {
      topic: '当前这一程',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    await prisma.passage.update({
      where: { id: current.id },
      data: { previousPassageId: secret.id },
    });

    const result = await lineage(viewer, current.id);
    expect(result.truncated).toBe(true);
    expect(result.items.map((item) => item.topic)).toEqual(['当前这一程']);
    expect(JSON.stringify(result)).not.toContain('不该被看到的一程');

    await server()
      .get(`/api/v1/passages/${current.id}/lineage`)
      .set('Cookie', outsider.cookie)
      .expect(404);
  });

  it('完成票根只在有完成事实时出现，个人收纳不撤销；提前结束不生成票根且时间轴双方可见 ENDED 事件', async () => {
    const viewer = await register('kp');
    const peer = await register('kp-peer');
    const completed = await seedPassage(app, {
      topic: '已经完成的一程',
      progressStatus: 'COMPLETED',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const endedPassage = await seedPassage(app, {
      topic: '提前结束的一程',
      progressStatus: 'ACTIVE',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });

    await server()
      .post(`/api/v1/passages/${endedPassage.id}/end`)
      .set('Cookie', viewer.cookie)
      .expect(200);

    const done = await journey(viewer, completed.id);
    expect(done.keepsake?.theme).toBe('已经完成的一程');
    expect(done.keepsake?.diaryAvailability).toBe('PENDING');
    expect(done.keepsake?.diaryId).toBeNull();
    expect(done.keepsake?.completedAt).toBeTruthy();

    const endedJourney = await journey(viewer, endedPassage.id);
    expect(endedJourney.progressStatus).toBe('ENDED');
    expect(endedJourney.keepsake).toBeNull();

    // 双方时间轴均展示 ENDED 事件
    const viewerTimeline = await server()
      .get(`/api/v1/passages/${endedPassage.id}/timeline`)
      .set('Cookie', viewer.cookie)
      .expect(200);
    const peerTimeline = await server()
      .get(`/api/v1/passages/${endedPassage.id}/timeline`)
      .set('Cookie', peer.cookie)
      .expect(200);
    expect(
      (viewerTimeline.body as { items: Array<{ kind: string }> }).items.map((item) => item.kind),
    ).toContain('ENDED');
    expect(
      (peerTimeline.body as { items: Array<{ kind: string }> }).items.map((item) => item.kind),
    ).toContain('ENDED');

    // 完成后个人收纳：票根仍在，经历进度保持 COMPLETED
    await server()
      .post(`/api/v1/passages/${completed.id}/archive`)
      .set('Cookie', viewer.cookie)
      .expect(200);
    const archivedAfterDone = await journey(viewer, completed.id);
    expect(archivedAfterDone.progressStatus).toBe('COMPLETED');
    expect(archivedAfterDone.keepsake?.theme).toBe('已经完成的一程');

    // ONGOING 手动完成后生成票根
    const ongoing = await seedPassage(app, {
      topic: '持续共途手动完成',
      kind: 'ONGOING',
      progressStatus: 'ACTIVE',
      bilateralDeliveredAt: new Date(),
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    expect((await journey(viewer, ongoing.id)).keepsake).toBeNull();
    await server()
      .post(`/api/v1/passages/${ongoing.id}/complete`)
      .set('Cookie', peer.cookie)
      .expect(200);
    const completedOngoing = await journey(viewer, ongoing.id);
    expect(completedOngoing.progressStatus).toBe('COMPLETED');
    expect(completedOngoing.keepsake?.theme).toBe('持续共途手动完成');
    expect(completedOngoing.keepsake?.kind).toBe('ONGOING');
  });

  it('日记生成后票根给出 READY 与日记 ID，可读性沿用纪念册判断', async () => {
    const viewer = await register('kp-diary');
    const peer = await register('kp-diary-peer');
    const { id } = await seedPassage(app, {
      topic: '有双城日记的一程',
      progressStatus: 'COMPLETED',
      participants: [{ userId: viewer.id }, { userId: peer.id }],
    });
    const original = await seedPostcard({
      senderId: viewer.id,
      receiverId: peer.id,
      passageId: id,
      status: 'DELIVERED',
    });
    await seedPostcard({
      senderId: peer.id,
      receiverId: viewer.id,
      passageId: id,
      status: 'DELIVERED',
      replyToPostcardId: original,
    });

    await app.get(MemoryService).generateDueDiaries();

    const result = await journey(viewer, id);
    expect(result.keepsake?.diaryAvailability).toBe('READY');
    expect(result.keepsake?.diaryId).toBeTruthy();

    const detail = await server()
      .get(`/api/v1/memories/diaries/${result.keepsake?.diaryId}`)
      .set('Cookie', viewer.cookie)
      .expect(200);
    expect((detail.body as { id: string }).id).toBe(result.keepsake?.diaryId);
  });
});

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

interface JourneyBody {
  passageId: string;
  kind: 'ONE_OFF' | 'ONGOING' | 'SEASONAL';
  progressStatus: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  deliveryProgress: {
    selfState: 'NONE' | 'IN_TRANSIT' | 'DELIVERED' | 'UNAVAILABLE';
    counterpartState: 'NONE' | 'IN_TRANSIT' | 'DELIVERED' | 'UNAVAILABLE';
    bilateralDelivered: boolean;
    asOf: string;
  };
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
  }): Promise<void> {
    const deliverAt = new Date(Date.now() + 60 * 60 * 1000);
    await prisma.postcard.create({
      data: {
        senderId: input.senderId,
        receiverId: input.receiverId,
        passageId: input.passageId,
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
  }

  async function journey(account: Account, passageId: string): Promise<JourneyBody> {
    const response = await server()
      .get(`/api/v1/passages/${passageId}/journey`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as JourneyBody;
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

  it('一方多封送达不折算成双方各一封；在途只显示在途', async () => {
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
    expect(body.deliveryProgress.counterpartState).toBe('IN_TRANSIT');
    expect(body.deliveryProgress.bilateralDelivered).toBe(false);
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
    await seedPostcard({ senderId: other.id, receiverId: viewer.id, passageId: id, status: 'DELIVERED' });

    await app.get(PostcardDeliveryService).deliverDue(10);

    const body = await journey(viewer, id);
    expect(body.deliveryProgress.bilateralDelivered).toBe(true);
    expect(body.progressStatus).toBe('ACTIVE');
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

    const batch = await server()
      .get(`/api/v1/journeys?passageIds=${mine.id},${theirs.id}`)
      .set('Cookie', viewer.cookie)
      .expect(200);
    const items = (batch.body as JourneyListBody).items;
    expect(items).toHaveLength(1);
    expect(items[0]?.passageId).toBe(mine.id);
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
});

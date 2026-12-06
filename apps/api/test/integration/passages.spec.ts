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
  seedAdminSession,
  seedPassage,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

interface Account {
  id: string;
  nickname: string;
  cookie: string;
}

interface ApiErrorBody {
  code: string;
  message: string;
  requestId: string;
  details?: string[];
}

type ConsentState = 'ALLOW' | 'PAUSED' | 'CLOSED';

interface PassageBody {
  id: string;
  topic: string;
  kind: 'ONE_OFF' | 'ONGOING';
  progressStatus: 'ACTIVE' | 'COMPLETED' | 'ENDED';
  createdAt: string;
  updatedAt: string;
  bilateralDeliveredAt: string | null;
  completedAt: string | null;
  endedAt: string | null;
  me: { consentState: ConsentState; pausedAt: string | null; archivedAt: string | null };
  counterpart: { id: string; nickname: string; city: CityBody | null; consentState: ConsentState };
  permissions: { canSend: boolean };
  sourceStoryAvailable: boolean | null;
  sourceStory: { id: string; title: string } | null;
}

interface PassageListBody {
  items: PassageBody[];
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('PASSAGE · 共途状态与参与者许可（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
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
    const email = uniqueEmail(prefix);
    const nickname = `${prefix}旅人`;
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email, nickname }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      nickname,
      cookie: sessionCookiePair(response),
    };
  }

  async function list(account: Account, status?: string): Promise<PassageListBody> {
    const suffix = status ? `?status=${status}` : '';
    const response = await server()
      .get(`/api/v1/passages${suffix}`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as PassageListBody;
  }

  async function detail(account: Account, id: string): Promise<PassageBody> {
    const response = await server()
      .get(`/api/v1/passages/${id}`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as PassageBody;
  }

  async function act(
    account: Account,
    id: string,
    action: 'pause' | 'resume' | 'complete' | 'end' | 'archive',
  ): Promise<PassageBody> {
    const response = await server()
      .post(`/api/v1/passages/${id}/${action}`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as PassageBody;
  }

  async function unarchive(account: Account, id: string): Promise<PassageBody> {
    const response = await server()
      .delete(`/api/v1/passages/${id}/archive`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as PassageBody;
  }

  async function seedPair(
    input: {
      topic?: string;
      kind?: 'ONE_OFF' | 'ONGOING';
      aConsent?: ConsentState;
      bConsent?: ConsentState;
    } = {},
  ): Promise<{ a: Account; b: Account; id: string }> {
    const a = await register('甲');
    const b = await register('乙');
    const seeded = await seedPassage(app, {
      topic: input.topic,
      kind: input.kind,
      participants: [
        { userId: a.id, consentState: input.aConsent ?? 'ALLOW' },
        { userId: b.id, consentState: input.bConsent ?? 'ALLOW' },
      ],
    });
    return { a, b, id: seeded.id };
  }

  async function seedPostcard(input: {
    passageId: string;
    senderId: string;
    receiverId: string;
    status?: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED';
    deliverAt?: Date;
    deliveredAt?: Date;
  }): Promise<{ id: string }> {
    const city = await prisma.city.findFirstOrThrow();
    const deliverAt = input.deliverAt ?? new Date(Date.now() - 60_000);
    const status = input.status ?? 'IN_TRANSIT';
    return prisma.postcard.create({
      data: {
        senderId: input.senderId,
        receiverId: input.receiverId,
        passageId: input.passageId,
        body: '完成判定测试正文',
        status,
        originCityId: city.id,
        destinationCityId: city.id,
        sentAt: new Date(deliverAt.getTime() - 12 * 60 * 60 * 1000),
        deliverAt,
        ...(status === 'DELIVERED' ? { deliveredAt: input.deliveredAt ?? deliverAt } : {}),
      },
      select: { id: true },
    });
  }

  it('AC-01 匿名访问全部共途端点返回 401', async () => {
    const anonymousId = '00000000-0000-4000-8000-000000000000';
    const calls = [
      () => server().get('/api/v1/passages'),
      () => server().get(`/api/v1/passages/${anonymousId}`),
      () => server().post(`/api/v1/passages/${anonymousId}/pause`),
      () => server().post(`/api/v1/passages/${anonymousId}/resume`),
      () => server().post(`/api/v1/passages/${anonymousId}/complete`),
      () => server().post(`/api/v1/passages/${anonymousId}/end`),
      () => server().post(`/api/v1/passages/${anonymousId}/archive`),
      () => server().delete(`/api/v1/passages/${anonymousId}/archive`),
    ];
    for (const call of calls) {
      const response = await call().expect(401);
      expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    }
  });

  it('AC-01 非参与者列表不含、详情 404，管理台凭据一律 401', async () => {
    const { a, id } = await seedPair();
    const outsider = await register('局外');

    expect((await list(outsider)).items).toEqual([]);
    const outsiderDetail = await server()
      .get(`/api/v1/passages/${id}`)
      .set('Cookie', outsider.cookie)
      .expect(404);
    expect((outsiderDetail.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    // 管理台凭据访问 C 端共途接口一律 401
    const { cookie: adminCookie } = await seedAdminSession(app);
    for (const call of [
      () => server().get('/api/v1/passages').set('Cookie', adminCookie),
      () => server().get(`/api/v1/passages/${id}`).set('Cookie', adminCookie),
    ]) {
      const response = await call().expect(401);
      expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    }

    const own = await list(a);
    expect(own.items.map((item) => item.id)).toEqual([id]);
    expect(own.items[0]?.counterpart.nickname).toBe('乙旅人');
  });

  it('AC-02 字段白名单且对方资料最小化', async () => {
    const { a, b, id } = await seedPair({ topic: '海边的冬天' });

    const cities = await server().get('/api/v1/cities').expect(200);
    const city = (cities.body as CityBody[])[0];
    if (!city) {
      throw new Error('城市目录为空');
    }
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', b.cookie)
      .send({ cityId: city.id })
      .expect(200);

    const response = await server()
      .get(`/api/v1/passages/${id}`)
      .set('Cookie', a.cookie)
      .expect(200);
    const passage = response.body as PassageBody;
    const text = JSON.stringify(response.body);

    expect(text).not.toContain('@example.test');
    expect(text).not.toMatch(/centroidLat|centroidLon|receptionMode|password|session/i);

    expect(Object.keys(passage).sort()).toEqual([
      'bilateralDeliveredAt',
      'completedAt',
      'counterpart',
      'createdAt',
      'endedAt',
      'id',
      'kind',
      'me',
      'permissions',
      'previousPassage',
      'progressStatus',
      'sourceStory',
      'sourceStoryAvailable',
      'topic',
      'updatedAt',
    ]);
    expect(passage.sourceStoryAvailable).toBeNull();
    expect(passage.sourceStory).toBeNull();
    expect(Object.keys(passage.me).sort()).toEqual(['archivedAt', 'consentState', 'pausedAt']);
    expect(Object.keys(passage.counterpart).sort()).toEqual([
      'avatar',
      'city',
      'consentState',
      'id',
      'nickname',
    ]);
    expect(Object.keys(passage.permissions)).toEqual(['canSend']);
    expect(Object.keys(passage.counterpart.city ?? {}).sort()).toEqual([
      'countryCode',
      'id',
      'name',
    ]);
  });

  it('AC-03 停泊只改本人；对方不能替其续程；本人续程后恢复', async () => {
    const { a, b, id } = await seedPair();

    expect((await detail(a, id)).permissions.canSend).toBe(true);
    const paused = await act(a, id, 'pause');
    expect(paused.me.consentState).toBe('PAUSED');
    expect(paused.me.pausedAt).not.toBeNull();
    expect(paused.permissions.canSend).toBe(false);

    const bView = await detail(b, id);
    expect(bView.me.consentState).toBe('ALLOW');
    expect(bView.counterpart.consentState).toBe('PAUSED');
    expect(bView.permissions.canSend).toBe(false);

    const bResume = await act(b, id, 'resume');
    expect(bResume.me.consentState).toBe('ALLOW');
    expect((await detail(a, id)).me.consentState).toBe('PAUSED');
    expect((await detail(a, id)).permissions.canSend).toBe(false);

    const resumed = await act(a, id, 'resume');
    expect(resumed.me.consentState).toBe('ALLOW');
    expect(resumed.me.pausedAt).toBeNull();
    expect(resumed.permissions.canSend).toBe(true);
  });

  it('AC-03 重复停泊返回 200 且只写一条事件', async () => {
    const { a, id } = await seedPair();

    await act(a, id, 'pause');
    await act(a, id, 'pause');

    const pausedEvents = await prisma.passageEvent.count({
      where: { passageId: id, eventType: 'PAUSED' },
    });
    expect(pausedEvents).toBe(1);
  });

  it('AC-01 双方各一封送达后自动完成，只写一条事件且不回写许可', async () => {
    const { a, b, id } = await seedPair();
    const delivery = app.get(PostcardDeliveryService);

    await seedPostcard({ passageId: id, senderId: a.id, receiverId: b.id });
    expect(await delivery.deliverDue()).toBe(1);
    expect((await detail(a, id)).progressStatus).toBe('ACTIVE');

    await seedPostcard({ passageId: id, senderId: b.id, receiverId: a.id });
    expect(await delivery.deliverDue()).toBe(1);

    const completed = await detail(a, id);
    expect(completed.progressStatus).toBe('COMPLETED');
    expect(completed.completedAt).not.toBeNull();
    expect(completed.permissions.canSend).toBe(false);

    const participants = await prisma.passageParticipant.findMany({
      where: { passageId: id },
      orderBy: { userId: 'asc' },
    });
    expect(participants.map((item) => item.consentState)).toEqual(['ALLOW', 'ALLOW']);

    expect(await delivery.deliverDue()).toBe(0);
    const completedEvents = await prisma.passageEvent.count({
      where: { passageId: id, eventType: 'COMPLETED' },
    });
    expect(completedEvents).toBe(1);

    const conflict = await server()
      .post(`/api/v1/passages/${id}/resume`)
      .set('Cookie', b.cookie)
      .expect(409);
    expect((conflict.body as ApiErrorBody).code).toBe('PASSAGE_STATE_CONFLICT');
  });

  it('AC-02 只有一方送达或另一方受限时不自动完成', async () => {
    const { a, b, id } = await seedPair();
    const delivery = app.get(PostcardDeliveryService);

    await seedPostcard({ passageId: id, senderId: a.id, receiverId: b.id });
    await seedPostcard({ passageId: id, senderId: a.id, receiverId: b.id });
    expect(await delivery.deliverDue()).toBe(2);
    expect((await detail(a, id)).progressStatus).toBe('ACTIVE');

    await seedPostcard({
      passageId: id,
      senderId: b.id,
      receiverId: a.id,
      status: 'RESTRICTED',
    });
    expect(await delivery.deliverDue()).toBe(0);
    expect((await detail(a, id)).progressStatus).toBe('ACTIVE');
    expect(
      await prisma.passageEvent.count({
        where: { passageId: id, eventType: 'COMPLETED' },
      }),
    ).toBe(0);
  });

  it('AC-02 已提前结束共途不因后续送达变成 COMPLETED，且已在途明信片按时送达', async () => {
    const { a, b, id } = await seedPair({ kind: 'ONE_OFF' });
    const delivery = app.get(PostcardDeliveryService);

    const cardA = await seedPostcard({ passageId: id, senderId: a.id, receiverId: b.id });
    const cardB = await seedPostcard({ passageId: id, senderId: b.id, receiverId: a.id });

    const ended = await act(a, id, 'end');
    expect(ended.progressStatus).toBe('ENDED');
    expect(ended.endedAt).not.toBeNull();
    expect(ended.completedAt).toBeNull();
    expect(ended.permissions.canSend).toBe(false);

    // 提前结束不取消已在途明信片，它们仍按既定时间送达
    expect(await delivery.deliverDue()).toBe(2);
    const deliveredCards = await prisma.postcard.findMany({
      where: { id: { in: [cardA.id, cardB.id] } },
    });
    expect(deliveredCards.every((card) => card.status === 'DELIVERED')).toBe(true);

    const row = await prisma.passage.findUniqueOrThrow({ where: { id } });
    expect(row.progressStatus).toBe('ENDED');
    expect(row.completedAt).toBeNull();
    expect(
      await prisma.passageEvent.count({
        where: { passageId: id, eventType: 'COMPLETED' },
      }),
    ).toBe(0);
    expect(
      await prisma.passageEvent.count({
        where: { passageId: id, eventType: 'ENDED' },
      }),
    ).toBe(1);
  });

  it('PASS3-01 个人收纳与取消收纳仅影响本人视图，不改变对方视图或经历进度，且不写事件', async () => {
    const { a, b, id } = await seedPair({ kind: 'ONGOING' });
    const bBefore = await detail(b, id);

    const archivedByA = await act(a, id, 'archive');
    expect(archivedByA.progressStatus).toBe('ACTIVE');
    expect(archivedByA.me.archivedAt).not.toBeNull();
    expect(archivedByA.permissions.canSend).toBe(true);

    // 重复收纳幂等，不覆盖原收纳时间
    const archivedAgain = await act(a, id, 'archive');
    expect(archivedAgain.me.archivedAt).toBe(archivedByA.me.archivedAt);

    // B 视角完全不受影响
    const bAfter = await detail(b, id);
    expect(bAfter.progressStatus).toBe('ACTIVE');
    expect(bAfter.me.archivedAt).toBeNull();
    expect(bAfter.updatedAt).toBe(bBefore.updatedAt);
    expect(bAfter.permissions.canSend).toBe(true);

    // 个人收纳不污染共享时间轴事件表
    expect(
      await prisma.passageEvent.count({
        where: { passageId: id, eventType: 'ARCHIVED' },
      }),
    ).toBe(0);

    // A 取消收纳后还原，重复取消收纳幂等
    const unarchivedByA = await unarchive(a, id);
    expect(unarchivedByA.me.archivedAt).toBeNull();
    expect(unarchivedByA.progressStatus).toBe('ACTIVE');
    const unarchivedAgain = await unarchive(a, id);
    expect(unarchivedAgain.me.archivedAt).toBeNull();
  });

  it('PASS3-01 ONGOING 双向送达后幂等写 bilateralDeliveredAt 并保持 ACTIVE，支持手动完成；ONE_OFF 或未双向送达 409', async () => {
    const { a, b, id } = await seedPair({ kind: 'ONGOING' });
    const delivery = app.get(PostcardDeliveryService);

    // 未双向送达时手动完成 → 409 PASSAGE_NOT_COMPLETABLE
    const beforeDelivery = await server()
      .post(`/api/v1/passages/${id}/complete`)
      .set('Cookie', a.cookie)
      .expect(409);
    expect((beforeDelivery.body as ApiErrorBody).code).toBe('PASSAGE_NOT_COMPLETABLE');

    // 仅一方送达后仍未满足双向送达
    await seedPostcard({ passageId: id, senderId: a.id, receiverId: b.id });
    expect(await delivery.deliverDue()).toBe(1);
    expect((await detail(a, id)).bilateralDeliveredAt).toBeNull();
    const oneSideOnly = await server()
      .post(`/api/v1/passages/${id}/complete`)
      .set('Cookie', a.cookie)
      .expect(409);
    expect((oneSideOnly.body as ApiErrorBody).code).toBe('PASSAGE_NOT_COMPLETABLE');

    // 另一方送达后：ONGOING 保持 ACTIVE、可继续发信，但 bilateralDeliveredAt 非空且重复扫描幂等
    await seedPostcard({ passageId: id, senderId: b.id, receiverId: a.id });
    expect(await delivery.deliverDue()).toBe(1);
    const afterBilateral = await detail(a, id);
    expect(afterBilateral.progressStatus).toBe('ACTIVE');
    expect(afterBilateral.completedAt).toBeNull();
    expect(afterBilateral.bilateralDeliveredAt).not.toBeNull();
    expect(afterBilateral.permissions.canSend).toBe(true);

    expect(await delivery.deliverDue()).toBe(0);
    expect((await detail(a, id)).bilateralDeliveredAt).toBe(afterBilateral.bilateralDeliveredAt);

    // 任一参与者手动完成 → COMPLETED + 1 条事件；重复完成幂等
    const completed = await act(b, id, 'complete');
    expect(completed.progressStatus).toBe('COMPLETED');
    expect(completed.completedAt).not.toBeNull();
    expect(completed.permissions.canSend).toBe(false);

    const repeated = await act(a, id, 'complete');
    expect(repeated.progressStatus).toBe('COMPLETED');
    expect(
      await prisma.passageEvent.count({
        where: { passageId: id, eventType: 'COMPLETED' },
      }),
    ).toBe(1);

    // 已完成的共途不能再提前结束 → 409
    const endAfterComplete = await server()
      .post(`/api/v1/passages/${id}/end`)
      .set('Cookie', a.cookie)
      .expect(409);
    expect((endAfterComplete.body as ApiErrorBody).code).toBe('PASSAGE_STATE_CONFLICT');
  });

  it('PASS3-01 ONE_OFF 禁止手动完成（409 PASSAGE_NOT_COMPLETABLE），非参与者 404、管理台凭据 401', async () => {
    const { a, id } = await seedPair({ kind: 'ONE_OFF' });
    const outsider = await register('局外完成');

    const oneOffComplete = await server()
      .post(`/api/v1/passages/${id}/complete`)
      .set('Cookie', a.cookie)
      .expect(409);
    expect((oneOffComplete.body as ApiErrorBody).code).toBe('PASSAGE_NOT_COMPLETABLE');
    expect((await detail(a, id)).progressStatus).toBe('ACTIVE');

    await server().post(`/api/v1/passages/${id}/complete`).set('Cookie', outsider.cookie).expect(404);
    await server().post(`/api/v1/passages/${id}/end`).set('Cookie', outsider.cookie).expect(404);
    await server().post(`/api/v1/passages/${id}/archive`).set('Cookie', outsider.cookie).expect(404);
    await server().delete(`/api/v1/passages/${id}/archive`).set('Cookie', outsider.cookie).expect(404);

    // 管理台凭据访问 C 端共途操作一律 401
    const { cookie: adminCookie } = await seedAdminSession(app);
    for (const call of [
      () => server().post(`/api/v1/passages/${id}/complete`).set('Cookie', adminCookie),
      () => server().post(`/api/v1/passages/${id}/end`).set('Cookie', adminCookie),
      () => server().post(`/api/v1/passages/${id}/archive`).set('Cookie', adminCookie),
      () => server().delete(`/api/v1/passages/${id}/archive`).set('Cookie', adminCookie),
    ]) {
      const response = await call().expect(401);
      expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    }
  });

  it('PASS3-01 投递对账防饥饿：大量既有 ONGOING 双向已送达记录存在时，本批新送达的共途仍立即对账', async () => {
    const fillerA = await register('防饥饿甲');
    const fillerB = await register('防饥饿乙');
    const futureDelivered = new Date(Date.now() + 300_000);
    // 写入 55 段拥有更晚 deliveredAt 的 ONGOING 共途，足以占满通用 LIMIT 50 窗口
    for (let index = 0; index < 55; index += 1) {
      const filler = await seedPassage(app, {
        topic: `占位持续共途 ${index}`,
        kind: 'ONGOING',
        bilateralDeliveredAt: futureDelivered,
        participants: [{ userId: fillerA.id }, { userId: fillerB.id }],
      });
      await seedPostcard({
        passageId: filler.id,
        senderId: fillerA.id,
        receiverId: fillerB.id,
        status: 'DELIVERED',
        deliveredAt: futureDelivered,
      });
      await seedPostcard({
        passageId: filler.id,
        senderId: fillerB.id,
        receiverId: fillerA.id,
        status: 'DELIVERED',
        deliveredAt: futureDelivered,
      });
    }

    const oneOff = await seedPair({ kind: 'ONE_OFF', topic: '新送达一次交换' });
    await seedPostcard({
      passageId: oneOff.id,
      senderId: oneOff.a.id,
      receiverId: oneOff.b.id,
      status: 'DELIVERED',
    });
    await seedPostcard({
      passageId: oneOff.id,
      senderId: oneOff.b.id,
      receiverId: oneOff.a.id,
      status: 'IN_TRANSIT',
    });

    const ongoing = await seedPair({ kind: 'ONGOING', topic: '新送达持续共途' });
    await seedPostcard({
      passageId: ongoing.id,
      senderId: ongoing.a.id,
      receiverId: ongoing.b.id,
      status: 'DELIVERED',
    });
    await seedPostcard({
      passageId: ongoing.id,
      senderId: ongoing.b.id,
      receiverId: ongoing.a.id,
      status: 'IN_TRANSIT',
    });

    expect(await app.get(PostcardDeliveryService).deliverDue()).toBe(2);

    const oneOffAfter = await detail(oneOff.a, oneOff.id);
    expect(oneOffAfter.progressStatus).toBe('COMPLETED');
    expect(oneOffAfter.bilateralDeliveredAt).not.toBeNull();

    const ongoingAfter = await detail(ongoing.a, ongoing.id);
    expect(ongoingAfter.progressStatus).toBe('ACTIVE');
    expect(ongoingAfter.bilateralDeliveredAt).not.toBeNull();
  });

  it('AC-04 status=ENDED 筛选只返回提前结束的共途，重复结束幂等', async () => {
    const { a, b, id } = await seedPair();
    const ended = await act(b, id, 'end');
    expect(ended.progressStatus).toBe('ENDED');
    expect(ended.endedAt).not.toBeNull();

    expect((await list(a, 'ACTIVE')).items).toEqual([]);
    const endedList = await list(a, 'ENDED');
    expect(endedList.items.map((item) => item.id)).toEqual([id]);

    expect((await detail(a, id)).progressStatus).toBe('ENDED');
    expect((await detail(b, id)).progressStatus).toBe('ENDED');

    await act(a, id, 'end');
    const endedEvents = await prisma.passageEvent.count({
      where: { passageId: id, eventType: 'ENDED' },
    });
    expect(endedEvents).toBe(1);
  });

  it('AC-05 CLOSED 参与者 canSend=false 且不能续程', async () => {
    const { a, b, id } = await seedPair({ aConsent: 'CLOSED' });

    const view = await detail(a, id);
    expect(view.me.consentState).toBe('CLOSED');
    expect(view.permissions.canSend).toBe(false);

    const conflict = await server()
      .post(`/api/v1/passages/${id}/resume`)
      .set('Cookie', a.cookie)
      .expect(409);
    expect((conflict.body as ApiErrorBody).code).toBe('PASSAGE_STATE_CONFLICT');

    expect((await detail(b, id)).permissions.canSend).toBe(false);
  });

  it('AC-01 非法 status 查询参数（含已移除的 ARCHIVED）返回 422', async () => {
    const { a } = await seedPair();
    for (const badStatus of ['UNKNOWN', 'ARCHIVED']) {
      const response = await server()
        .get(`/api/v1/passages?status=${badStatus}`)
        .set('Cookie', a.cookie)
        .expect(422);
      expect((response.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }
  });

  it('AC-03 并发停泊只产生一条事件并保持 PAUSED', async () => {
    const { a, id } = await seedPair();

    const [first, second] = await Promise.all([
      server().post(`/api/v1/passages/${id}/pause`).set('Cookie', a.cookie),
      server().post(`/api/v1/passages/${id}/pause`).set('Cookie', a.cookie),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    expect((await detail(a, id)).me.consentState).toBe('PAUSED');
    const pausedEvents = await prisma.passageEvent.count({
      where: { passageId: id, eventType: 'PAUSED' },
    });
    expect(pausedEvents).toBe(1);
  });

  it('AC-03 自动完成与提前结束并发时终态一致且事件不重复', async () => {
    const { a, b, id } = await seedPair();
    await seedPostcard({ passageId: id, senderId: a.id, receiverId: b.id });
    await seedPostcard({ passageId: id, senderId: b.id, receiverId: a.id });

    const [delivered, ended] = await Promise.all([
      app.get(PostcardDeliveryService).deliverDue(),
      server().post(`/api/v1/passages/${id}/end`).set('Cookie', b.cookie),
    ]);

    expect(delivered).toBe(2);
    expect([200, 409]).toContain(ended.status);

    const final = await detail(a, id);
    expect(['COMPLETED', 'ENDED']).toContain(final.progressStatus);
    if (final.progressStatus === 'ENDED') {
      expect(final.completedAt).toBeNull();
    }
    const completedEvents = await prisma.passageEvent.count({
      where: { passageId: id, eventType: 'COMPLETED' },
    });
    const endedEvents = await prisma.passageEvent.count({
      where: { passageId: id, eventType: 'ENDED' },
    });
    expect(completedEvents + endedEvents).toBe(1);
  });

  async function seedStorySource(
    author: Account,
    counterpart: Account,
    passageId: string,
    title: string,
  ): Promise<{ storyId: string }> {
    const city = await prisma.city.findFirstOrThrow();
    const now = new Date();
    const { admin } = await seedAdminSession(app);
    const story = await prisma.story.create({
      data: {
        authorId: author.id,
        cityId: city.id,
        title,
        body: '一段已公开审核的来源故事正文，仅作为夹具使用。',
        topicTags: ['雨天'],
        reviewStatus: 'APPROVED',
        inviteOptIn: true,
        publicConsentAt: now,
        submittedAt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
        reviewedAt: now,
        reviewedById: admin.id,
        publishedAt: now,
      },
      select: { id: true },
    });
    await prisma.passageInvitation.create({
      data: {
        initiatorId: counterpart.id,
        receiverId: author.id,
        storyId: story.id,
        topic: '源自故事的一程',
        kind: 'ONGOING',
        state: 'ACCEPTED',
        source: 'STORY',
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        respondedAt: now,
        passageId,
      },
    });
    return { storyId: story.id };
  }

  it('PASS3-04B 来源故事关闭邀请与撤回后，既有共途通信与完成不受影响，摘要降级不回显标题', async () => {
    const { a, b, id } = await seedPair({ kind: 'ONGOING', topic: '源自故事的一程' });
    const { storyId } = await seedStorySource(a, b, id, '雨夜书店来源');
    const city = await prisma.city.findFirstOrThrow();
    for (const account of [a, b]) {
      await server()
        .patch('/api/v1/profile/me')
        .set('Cookie', account.cookie)
        .send({ cityId: city.id, receptionMode: 'OPEN' })
        .expect(200);
    }

    const before = await detail(a, id);
    expect(before.sourceStoryAvailable).toBe(true);
    expect(before.sourceStory).toEqual({ id: storyId, title: '雨夜书店来源' });

    // 关闭邀请开关只拦截新邀请：故事仍公开，既有共途照常写信寄出。
    await server()
      .patch(`/api/v1/stories/${storyId}/invite-opt-in`)
      .set('Cookie', a.cookie)
      .send({ acceptsPassageInvites: false })
      .expect(200);
    expect((await detail(a, id)).sourceStoryAvailable).toBe(true);

    const draftRes = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', a.cookie)
      .send({ body: '关闭开关后照常写信。', passageId: id })
      .expect(201);
    const draftId = (draftRes.body as { id: string }).id;
    await server()
      .post(`/api/v1/postcards/drafts/${draftId}/send`)
      .set('Cookie', a.cookie)
      .set('Idempotency-Key', `story-optout-${Date.now()}`)
      .expect(201);

    // 作者撤回后：摘要统一降级，不回显失效标题；送达、停泊、恢复与手动完成不受影响。
    await server()
      .post(`/api/v1/stories/${storyId}/withdraw`)
      .set('Cookie', a.cookie)
      .expect(200);
    const after = await detail(a, id);
    expect(after.sourceStoryAvailable).toBe(false);
    expect(after.sourceStory).toBeNull();
    expect(JSON.stringify(after)).not.toContain('雨夜书店来源');
    const listed = (await list(a)).items.find((item) => item.id === id);
    expect(listed?.sourceStoryAvailable).toBe(false);
    expect(listed?.sourceStory).toBeNull();

    await seedPostcard({ passageId: id, senderId: a.id, receiverId: b.id });
    await seedPostcard({ passageId: id, senderId: b.id, receiverId: a.id });
    expect(await app.get(PostcardDeliveryService).deliverDue()).toBe(2);
    expect((await detail(a, id)).bilateralDeliveredAt).not.toBeNull();

    expect((await act(a, id, 'pause')).me.consentState).toBe('PAUSED');
    expect((await act(a, id, 'resume')).me.consentState).toBe('ALLOW');
    const completed = await act(a, id, 'complete');
    expect(completed.progressStatus).toBe('COMPLETED');
    expect(completed.sourceStoryAvailable).toBe(false);
    expect(completed.sourceStory).toBeNull();
  });

  it('PASS3-04B 管理员下架来源故事后，ONE_OFF 共途照常自动完成且双方摘要统一降级', async () => {
    const { a, b, id } = await seedPair({ kind: 'ONE_OFF', topic: '下架后的一次交换' });
    const { storyId } = await seedStorySource(a, b, id, '待下架的来源故事');
    expect((await detail(b, id)).sourceStoryAvailable).toBe(true);

    const { cookie: adminCookie } = await seedAdminSession(app);
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', adminCookie)
      .send({ action: 'REMOVE', reasonCode: 'OTHER' })
      .expect(200);

    for (const account of [a, b]) {
      const view = await detail(account, id);
      expect(view.sourceStoryAvailable).toBe(false);
      expect(view.sourceStory).toBeNull();
      expect(JSON.stringify(view)).not.toContain('待下架的来源故事');
    }

    await seedPostcard({ passageId: id, senderId: a.id, receiverId: b.id });
    await seedPostcard({ passageId: id, senderId: b.id, receiverId: a.id });
    expect(await app.get(PostcardDeliveryService).deliverDue()).toBe(2);
    expect((await detail(a, id)).progressStatus).toBe('COMPLETED');
  });
});

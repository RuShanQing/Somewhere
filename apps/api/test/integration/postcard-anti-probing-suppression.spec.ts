import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryService } from '../../src/modules/memory/memory.service';
import { NotificationService } from '../../src/modules/notification/notification.service';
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

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

interface Account {
  id: string;
  nickname: string;
  email: string;
  cookie: string;
}

interface ApiErrorBody {
  code: string;
  message: string;
  requestId: string;
  details?: string[];
}

interface DraftBody {
  id: string;
  recipient: { id: string; nickname: string } | null;
  body: string;
  replyToPostcardId: string | null;
  updatedAt: string;
}

interface SendBody {
  postcardId: string;
  status: string;
  sentAt: string;
  deliverAt: string;
}

interface SummaryBody {
  incoming: Array<{ id: string; senderNickname: string; deliveredAt: string }>;
  inTransit: Array<{ id: string; deliverAt: string; stage: string }>;
  drafts: Array<{ id: string; updatedAt: string }>;
}

interface DetailBody {
  id: string;
  status: string;
  body: string | null;
  sentAt: string;
  deliverAt: string;
  deliveredAt: string | null;
  sender: { id: string; nickname: string };
  receiver: { id: string; nickname: string };
  originCity: CityBody;
  destinationCity: CityBody;
}

interface ExchangeItem {
  direction: 'SENT' | 'RECEIVED';
  status: string;
  sentAt: string;
  deliveredAt: string | null;
  canOpen: boolean;
  postcardId: string;
  canReply: boolean;
  hasReply: boolean;
}

interface JourneyBody {
  passageId: string;
  deliveryProgress: {
    selfState: string;
    counterpartState: string;
    bilateralDelivered: boolean;
    selfDeliveredCount: number;
    counterpartDeliveredCount: number;
  };
  exchanges: ExchangeItem[];
}

interface TimelineBody {
  items: Array<{ id: string; kind: string; occurredAt: string }>;
  nextCursor: string | null;
}

const DEMO_RECIPIENT_EMAIL = 'postcard.recipient@example.test';
let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('ROLES-P0-06 · 写寄抗探测与在途封锁抑止（真实 PostgreSQL）', () => {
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

  async function register(prefix: string, email = uniqueEmail(prefix)): Promise<Account> {
    const nickname = `${prefix}旅人`;
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email, nickname }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      nickname,
      email,
      cookie: sessionCookiePair(response),
    };
  }

  async function registerDemoRecipient(): Promise<Account> {
    return register('收件人', DEMO_RECIPIENT_EMAIL);
  }

  async function cityAt(index: number): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const cities = response.body as CityBody[];
    const city = cities[index];
    if (!city) {
      throw new Error(`城市目录不足 ${index + 1} 条`);
    }
    return city;
  }

  async function setCity(account: Account, cityId: string, receptionMode = 'OPEN'): Promise<void> {
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({ cityId, receptionMode })
      .expect(200);
  }

  async function createDraft(
    account: Account,
    input: { body?: string; recipientId?: string | null; replyToPostcardId?: string } = {},
  ): Promise<DraftBody> {
    const response = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', account.cookie)
      .send({
        body: input.body ?? '海风把这句话吹慢了一点。',
        ...(input.recipientId !== undefined ? { recipientId: input.recipientId } : {}),
        ...(input.replyToPostcardId !== undefined
          ? { replyToPostcardId: input.replyToPostcardId }
          : {}),
      })
      .expect(201);
    return response.body as DraftBody;
  }

  async function sendDraft(
    account: Account,
    draftId: string,
    idempotencyKey?: string,
  ): Promise<SendBody> {
    const call = server()
      .post(`/api/v1/postcards/drafts/${draftId}/send`)
      .set('Cookie', account.cookie);
    if (idempotencyKey) {
      call.set('Idempotency-Key', idempotencyKey);
    }
    const response = await call.expect(201);
    return response.body as SendBody;
  }

  async function summary(account: Account): Promise<SummaryBody> {
    const response = await server()
      .get('/api/v1/post-office/summary')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as SummaryBody;
  }

  async function block(account: Account, targetId: string): Promise<void> {
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', account.cookie)
      .send({ userId: targetId })
      .expect(200);
  }

  async function unblock(account: Account, targetId: string): Promise<void> {
    await server()
      .delete(`/api/v1/safety/blocks/${targetId}`)
      .set('Cookie', account.cookie)
      .expect(204);
  }

  async function makeDue(postcardId: string): Promise<void> {
    const past = new Date(Date.now() - 60_000);
    await prisma.postcard.update({
      where: { id: postcardId },
      data: { sentAt: new Date(past.getTime() - 12 * 60 * 60 * 1000), deliverAt: past },
    });
  }

  async function recipientIds(account: Account): Promise<string[]> {
    const response = await server()
      .get('/api/v1/postcards/recipients')
      .set('Cookie', account.cookie)
      .expect(200);
    return (response.body as Array<{ id: string }>).map((item) => item.id);
  }

  async function journey(account: Account, passageId: string): Promise<JourneyBody> {
    const response = await server()
      .get(`/api/v1/passages/${passageId}/journey`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as JourneyBody;
  }

  async function timeline(account: Account, passageId: string): Promise<TimelineBody> {
    const response = await server()
      .get(`/api/v1/passages/${passageId}/timeline`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as TimelineBody;
  }

  async function diaryItems(account: Account): Promise<unknown[]> {
    const response = await server()
      .get('/api/v1/memories/diaries')
      .set('Cookie', account.cookie)
      .expect(200);
    return (response.body as { items: unknown[] }).items;
  }

  it('U-04 封锁与 RESTING/CLOSED 的建草稿、改草稿、发送报错完全一致，收件人列表等价过滤', async () => {
    const recipient = await registerDemoRecipient();
    const city = await cityAt(0);
    await setCity(recipient, city.id);
    const sender = await register('抗探测寄件人');
    await setCity(sender, city.id);

    // 基准：对方 RESTING 时建草稿与发送的中性响应。
    await setCity(recipient, city.id, 'RESTING');
    const restingDraft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', sender.cookie)
      .send({ body: '休息中不该建立。', recipientId: recipient.id })
      .expect(409);
    const restingDraftBody = restingDraft.body as ApiErrorBody;
    expect(restingDraftBody.code).toBe('RECIPIENT_UNAVAILABLE');
    const restingRecipients = await recipientIds(sender);
    expect(restingRecipients).not.toContain(recipient.id);

    const savedDraft = await prisma.postcardDraft.create({
      data: { ownerId: sender.id, recipientId: recipient.id, body: '休息中发送。' },
    });
    const restingSend = await server()
      .post(`/api/v1/postcards/drafts/${savedDraft.id}/send`)
      .set('Cookie', sender.cookie)
      .expect(409);
    const restingSendBody = restingSend.body as ApiErrorBody;
    expect(restingSendBody.code).toBe('RECIPIENT_UNAVAILABLE');
    expect(restingSendBody.message).toBe(restingDraftBody.message);

    // 未定向草稿改收件人为 RESTING 对象：同一中性响应。
    const openDraft = await createDraft(sender, { body: '先不选收件人。' });
    const restingPatch = await server()
      .patch(`/api/v1/postcards/drafts/${openDraft.id}`)
      .set('Cookie', sender.cookie)
      .send({ recipientId: recipient.id })
      .expect(409);
    expect((restingPatch.body as ApiErrorBody).code).toBe('RECIPIENT_UNAVAILABLE');
    expect((restingPatch.body as ApiErrorBody).message).toBe(restingDraftBody.message);

    // CLOSED 与 RESTING 完全一致。
    await setCity(recipient, city.id, 'CLOSED');
    const closedDraft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', sender.cookie)
      .send({ body: '关闭中不该建立。', recipientId: recipient.id })
      .expect(409);
    expect((closedDraft.body as ApiErrorBody).code).toBe('RECIPIENT_UNAVAILABLE');
    expect((closedDraft.body as ApiErrorBody).message).toBe(restingDraftBody.message);
    const closedSend = await server()
      .post(`/api/v1/postcards/drafts/${savedDraft.id}/send`)
      .set('Cookie', sender.cookie)
      .expect(409);
    expect((closedSend.body as ApiErrorBody).message).toBe(restingSendBody.message);
    const closedPatch = await server()
      .patch(`/api/v1/postcards/drafts/${openDraft.id}`)
      .set('Cookie', sender.cookie)
      .send({ recipientId: recipient.id })
      .expect(409);
    expect((closedPatch.body as ApiErrorBody).message).toBe(restingDraftBody.message);
    expect(await recipientIds(sender)).toEqual(restingRecipients);

    // 对方单向封锁：与 RESTING/CLOSED 完全一致，不暴露 CONTACT_BLOCKED。
    await setCity(recipient, city.id, 'OPEN');
    await block(recipient, sender.id);
    const blockedDraft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', sender.cookie)
      .send({ body: '封锁中不该建立。', recipientId: recipient.id })
      .expect(409);
    expect((blockedDraft.body as ApiErrorBody).code).toBe('RECIPIENT_UNAVAILABLE');
    expect((blockedDraft.body as ApiErrorBody).message).toBe(restingDraftBody.message);
    const blockedSend = await server()
      .post(`/api/v1/postcards/drafts/${savedDraft.id}/send`)
      .set('Cookie', sender.cookie)
      .expect(409);
    expect((blockedSend.body as ApiErrorBody).code).toBe('RECIPIENT_UNAVAILABLE');
    expect((blockedSend.body as ApiErrorBody).message).toBe(restingSendBody.message);
    const blockedPatch = await server()
      .patch(`/api/v1/postcards/drafts/${openDraft.id}`)
      .set('Cookie', sender.cookie)
      .send({ recipientId: recipient.id })
      .expect(409);
    expect((blockedPatch.body as ApiErrorBody).message).toBe(restingDraftBody.message);
    expect(await recipientIds(sender)).toEqual(restingRecipients);

    // 本人主动封锁对方也收敛为同一中性响应。
    await unblock(recipient, sender.id);
    await block(sender, recipient.id);
    const selfBlocked = await server()
      .post(`/api/v1/postcards/drafts/${savedDraft.id}/send`)
      .set('Cookie', sender.cookie)
      .expect(409);
    expect((selfBlocked.body as ApiErrorBody).message).toBe(restingSendBody.message);
    expect(await recipientIds(sender)).toEqual(restingRecipients);

    expect(await prisma.postcard.count()).toBe(0);
    expect(await prisma.postcardDraft.count({ where: { sentPostcardId: { not: null } } })).toBe(0);

    // 陌生人仍优先 404 防枚举，不因封锁/接信状态泄露存在性。
    const outsider = await register('抗探测陌生人');
    await setCity(outsider, city.id);
    const outsiderDraft = await prisma.postcardDraft.create({
      data: { ownerId: sender.id, recipientId: outsider.id, body: '写给陌生人。' },
    });
    const notAllowed = await server()
      .post(`/api/v1/postcards/drafts/${outsiderDraft.id}/send`)
      .set('Cookie', sender.cookie)
      .expect(404);
    expect((notAllowed.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');
  });

  it('U-05/U-14 在途任一方封锁到期转 DELIVERED_SUPPRESSED：不通知、不入收件箱/档案/日记、不推进共途、解封不补发', async () => {
    const recipient = await registerDemoRecipient();
    const city = await cityAt(0);
    await setCity(recipient, city.id);
    const sender = await register('抑止寄件人');
    await setCity(sender, city.id);
    const seeded = await seedPassage(app, {
      topic: '在途封锁的一程',
      participants: [{ userId: sender.id }, { userId: recipient.id }],
    });

    // 对方已有一封真实送达信；本人这封在途信到期时命中封锁。
    const peerDelivered = await prisma.postcard.create({
      data: {
        senderId: recipient.id,
        receiverId: sender.id,
        passageId: seeded.id,
        body: '对方先抵达的信。',
        status: 'DELIVERED',
        originCityId: city.id,
        destinationCityId: city.id,
        sentAt: new Date(Date.now() - 2 * 86_400_000),
        deliverAt: new Date(Date.now() - 86_400_000),
        deliveredAt: new Date(Date.now() - 86_400_000),
      },
      select: { id: true },
    });
    const draft = await createDraft(sender, { recipientId: recipient.id });
    const sent = await sendDraft(sender, draft.id);
    await prisma.postcard.update({
      where: { id: sent.postcardId },
      data: {
        passageId: seeded.id,
        sentAt: new Date(Date.now() - 12 * 60 * 60 * 1000),
        deliverAt: new Date(Date.now() - 60_000),
      },
    });

    // 收件人单向封锁寄件人；到期扫描在锁内复检后静默抑止。
    await block(recipient, sender.id);
    const delivery = app.get(PostcardDeliveryService);
    expect(await delivery.deliverDue()).toBe(0);

    const suppressed = await prisma.postcard.findUniqueOrThrow({
      where: { id: sent.postcardId },
    });
    expect(suppressed.status).toBe('DELIVERED_SUPPRESSED');
    expect(suppressed.deliveredAt).toBeNull();

    // 不产生送达通知；收件箱与概览无变化。
    await app.get(NotificationService).syncDeliveredPostcards();
    const notices = await server()
      .get('/api/v1/notifications')
      .set('Cookie', recipient.cookie)
      .expect(200);
    expect((notices.body as { items: unknown[] }).items).toHaveLength(0);
    const inbox = await server()
      .get('/api/v1/postcards/inbox')
      .set('Cookie', recipient.cookie)
      .expect(200);
    expect(inbox.body).toHaveLength(0);
    expect((await summary(recipient)).incoming).toHaveLength(0);

    // 收件人任何入口都不可见；寄件人详情呈中性已寄出完结态。
    await server()
      .get(`/api/v1/postcards/${sent.postcardId}`)
      .set('Cookie', recipient.cookie)
      .expect(404);
    const senderDetail = await server()
      .get(`/api/v1/postcards/${sent.postcardId}`)
      .set('Cookie', sender.cookie)
      .expect(200);
    const senderDetailBody = senderDetail.body as DetailBody;
    expect(senderDetailBody.status).toBe('DELIVERED');
    expect(senderDetailBody.deliveredAt).toBe(suppressed.deliverAt.toISOString());
    expect(senderDetailBody.body).toBe(draft.body);
    expect(JSON.stringify(senderDetailBody)).not.toContain('SUPPRESSED');
    expect((await summary(sender)).inTransit).toEqual([]);

    // 双方按月档案都不收录抑止信。
    const now = new Date();
    const from = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const to = new Date(now.getTime() + 60_000).toISOString();
    for (const [account, direction] of [
      [recipient, 'received'],
      [sender, 'sent'],
    ] as const) {
      const page = await server()
        .get('/api/v1/postcards/archive')
        .query({ direction, from, to })
        .set('Cookie', account.cookie)
        .expect(200);
      expect(
        (page.body as { items: Array<{ id: string }> }).items.some(
          (item) => item.id === sent.postcardId,
        ),
      ).toBe(false);
    }

    // 共途旅程双向视角：收件人整条隔离，寄件人中性完结态，客观计数不伪造。
    const recipientJourney = await journey(recipient, seeded.id);
    expect(recipientJourney.deliveryProgress.counterpartState).toBe('NONE');
    expect(recipientJourney.deliveryProgress.bilateralDelivered).toBe(false);
    expect(
      recipientJourney.exchanges.some((item) => item.postcardId === sent.postcardId),
    ).toBe(false);
    expect(JSON.stringify(recipientJourney)).not.toContain('SUPPRESSED');
    expect(JSON.stringify(recipientJourney)).not.toContain(sent.postcardId);

    const senderJourney = await journey(sender, seeded.id);
    expect(senderJourney.deliveryProgress.selfState).toBe('DELIVERED');
    expect(senderJourney.deliveryProgress.bilateralDelivered).toBe(false);
    expect(senderJourney.deliveryProgress.selfDeliveredCount).toBe(0);
    expect(senderJourney.deliveryProgress.counterpartDeliveredCount).toBe(1);
    const senderExchange = senderJourney.exchanges.find(
      (item) => item.postcardId === sent.postcardId,
    );
    expect(senderExchange).toMatchObject({
      direction: 'SENT',
      status: 'DELIVERED',
      deliveredAt: suppressed.deliverAt.toISOString(),
      canOpen: true,
      canReply: false,
    });
    expect(JSON.stringify(senderJourney)).not.toContain('SUPPRESSED');

    // 时间轴：收件人无抑止信节点；寄件人得到中性 SENT + DELIVERED。
    const recipientTimeline = await timeline(recipient, seeded.id);
    expect(
      recipientTimeline.items.some((item) => item.id.endsWith(sent.postcardId)),
    ).toBe(false);
    const senderTimeline = await timeline(sender, seeded.id);
    const suppressedNodes = senderTimeline.items.filter((item) =>
      item.id.endsWith(sent.postcardId),
    );
    expect(suppressedNodes.map((item) => item.kind)).toEqual(['SENT', 'DELIVERED']);
    expect(JSON.stringify(senderTimeline)).not.toContain('SUPPRESSED');
    expect(
      senderTimeline.items.some(
        (item) => item.kind === 'DELIVERED' && item.id === `delivered:${peerDelivered.id}`,
      ),
    ).toBe(true);

    // 一次性共途不因抑止信推进完成；日记封锁期与解封后都不成页。
    const passage = await prisma.passage.findUniqueOrThrow({ where: { id: seeded.id } });
    expect(passage.progressStatus).toBe('ACTIVE');
    expect(passage.completedAt).toBeNull();
    expect(await app.get(MemoryService).generateDueDiaries()).toBe(0);
    expect(await prisma.diaryPage.count()).toBe(0);
    expect(await diaryItems(sender)).toEqual([]);
    expect(await diaryItems(recipient)).toEqual([]);

    // 解除封锁后再扫描也不补发，日记仍不成页。
    await unblock(recipient, sender.id);
    expect(await delivery.deliverDue()).toBe(0);
    const afterUnblock = await prisma.postcard.findUniqueOrThrow({
      where: { id: sent.postcardId },
    });
    expect(afterUnblock.status).toBe('DELIVERED_SUPPRESSED');
    expect(afterUnblock.deliveredAt).toBeNull();
    await server()
      .get(`/api/v1/postcards/${sent.postcardId}`)
      .set('Cookie', recipient.cookie)
      .expect(404);
    expect(await app.get(MemoryService).generateDueDiaries()).toBe(0);
    expect(await prisma.diaryPage.count()).toBe(0);
    expect(await diaryItems(sender)).toEqual([]);
    expect(await diaryItems(recipient)).toEqual([]);
  });

  it('U-05 寄件人主动封锁时到期信同样静默抑止', async () => {
    const recipient = await registerDemoRecipient();
    const city = await cityAt(0);
    await setCity(recipient, city.id);
    const sender = await register('主动封锁寄件人');
    await setCity(sender, city.id);

    const blockedDraft = await createDraft(sender, { recipientId: recipient.id, body: '封锁前寄出。' });
    const blockedSent = await sendDraft(sender, blockedDraft.id);
    const normalDraft = await createDraft(sender, { recipientId: recipient.id, body: '正常寄出。' });
    const normalSent = await sendDraft(sender, normalDraft.id);
    await makeDue(blockedSent.postcardId);
    await makeDue(normalSent.postcardId);

    await block(sender, recipient.id);

    // 双向封锁复检不区分发起方：本人主动封锁同样抑止全部到期信。
    expect(await app.get(PostcardDeliveryService).deliverDue()).toBe(0);
    const rows = await prisma.postcard.findMany({
      where: { id: { in: [blockedSent.postcardId, normalSent.postcardId] } },
    });
    expect(rows.map((row) => row.status)).toEqual([
      'DELIVERED_SUPPRESSED',
      'DELIVERED_SUPPRESSED',
    ]);
    expect(rows.every((row) => row.deliveredAt === null)).toBe(true);
  });

  it('U-14 错身未回信在途命中封锁：抑止后双城日记封锁期与解封后均不成页', async () => {
    const a = await register('错身甲');
    const b = await register('错身乙', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(a, city.id);
    await setCity(b, city.id);
    const seeded = await seedPassage(app, {
      topic: '错身抑止的一程',
      participants: [{ userId: a.id }, { userId: b.id }],
    });

    const left = await prisma.postcard.create({
      data: {
        senderId: a.id,
        receiverId: b.id,
        passageId: seeded.id,
        body: '错身的去信。',
        originCityId: city.id,
        destinationCityId: city.id,
        sentAt: new Date(Date.now() - 12 * 60 * 60 * 1000),
        deliverAt: new Date(Date.now() - 60_000),
      },
      select: { id: true },
    });
    const right = await prisma.postcard.create({
      data: {
        senderId: b.id,
        receiverId: a.id,
        passageId: seeded.id,
        body: '错身的回信。',
        originCityId: city.id,
        destinationCityId: city.id,
        sentAt: new Date(Date.now() - 11 * 60 * 60 * 1000),
        deliverAt: new Date(Date.now() - 30_000),
      },
      select: { id: true },
    });

    await block(b, a.id);
    expect(await app.get(PostcardDeliveryService).deliverDue()).toBe(0);
    const rows = await prisma.postcard.findMany({
      where: { id: { in: [left.id, right.id] } },
    });
    expect(rows.every((row) => row.status === 'DELIVERED_SUPPRESSED')).toBe(true);

    expect(await app.get(MemoryService).generateDueDiaries()).toBe(0);
    expect(await prisma.diaryPage.count()).toBe(0);
    expect(await diaryItems(a)).toEqual([]);
    expect(await diaryItems(b)).toEqual([]);

    await unblock(b, a.id);
    expect(await app.get(PostcardDeliveryService).deliverDue()).toBe(0);
    expect(await app.get(MemoryService).generateDueDiaries()).toBe(0);
    expect(await prisma.diaryPage.count()).toBe(0);
    expect(await diaryItems(a)).toEqual([]);
    expect(await diaryItems(b)).toEqual([]);
  });

  it('U-14 显式回信在途命中封锁：原信已送达也不与抑止回信成页', async () => {
    const a = await register('回信甲');
    const b = await register('回信乙', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(a, city.id);
    await setCity(b, city.id);
    const seeded = await seedPassage(app, {
      topic: '回信抑止的一程',
      participants: [{ userId: a.id }, { userId: b.id }],
    });

    const original = await prisma.postcard.create({
      data: {
        senderId: a.id,
        receiverId: b.id,
        passageId: seeded.id,
        body: '已送达的原信。',
        status: 'DELIVERED',
        originCityId: city.id,
        destinationCityId: city.id,
        sentAt: new Date(Date.now() - 2 * 86_400_000),
        deliverAt: new Date(Date.now() - 86_400_000),
        deliveredAt: new Date(Date.now() - 86_400_000),
      },
      select: { id: true },
    });
    const replyDraft = await createDraft(b, {
      body: '在途的回信。',
      replyToPostcardId: original.id,
    });
    const reply = await sendDraft(b, replyDraft.id);
    await makeDue(reply.postcardId);

    await block(a, b.id);
    expect(await app.get(PostcardDeliveryService).deliverDue()).toBe(0);
    const suppressedReply = await prisma.postcard.findUniqueOrThrow({
      where: { id: reply.postcardId },
    });
    expect(suppressedReply.status).toBe('DELIVERED_SUPPRESSED');
    expect(suppressedReply.deliveredAt).toBeNull();

    expect(await app.get(MemoryService).generateDueDiaries()).toBe(0);
    expect(await prisma.diaryPage.count()).toBe(0);
    expect(await diaryItems(a)).toEqual([]);
    expect(await diaryItems(b)).toEqual([]);

    await unblock(a, b.id);
    expect(await app.get(MemoryService).generateDueDiaries()).toBe(0);
    expect(await prisma.diaryPage.count()).toBe(0);
    expect(await diaryItems(a)).toEqual([]);
    expect(await diaryItems(b)).toEqual([]);
  });
});
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { expect } from 'vitest';
import { PostcardDeliveryService } from '../../src/modules/postcard/postcard-delivery.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { registerPayload, seedAdminSession, sessionCookiePair } from './helpers';

/**
 * ROLES-P0-10 举报追踪 / 封锁编排 / 受限一致性集成测试的公共夹具。
 * 全部经真实 HTTP 黑盒观察；数据库只用于构造前置事实与核对落库状态。
 */
export interface Account {
  id: string;
  nickname: string;
  cookie: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
}

export interface MyReportBody {
  id: string;
  targetType: string;
  reason: string;
  status: string;
  resolutionAction: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface NotificationBody {
  kind: string;
  target: { type: string; id: string };
}

export const DEMO_RECIPIENT_EMAIL = 'postcard.recipient@example.test';
export const SHORT_BODY = '港口的雾慢慢散开，灯塔还亮着。';
export const MY_REPORT_KEYS = [
  'createdAt',
  'id',
  'reason',
  'resolutionAction',
  'resolvedAt',
  'status',
  'targetType',
];

const CLOCK = Symbol.for('NOTEBOOK_CLOCK');
export const OPEN_2028 = new Date('2028-06-01T00:00:00.000Z');
export const GRACE_2029 = new Date('2029-01-10T00:00:00.000Z');
export const OPEN_2030 = new Date('2030-06-01T00:00:00.000Z');
export const GRACE_2031 = new Date('2031-01-10T00:00:00.000Z');

export function doc(nodes: unknown[]): Record<string, unknown> {
  return { schemaVersion: 1, type: 'doc', content: nodes };
}

export function paragraph(text: string): Record<string, unknown> {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

export function createSafetyFixtures(app: INestApplication) {
  const prisma = app.get(PrismaService);
  const server = (): ReturnType<typeof request> => request(app.getHttpServer());
  let sequence = 0;

  function uniqueEmail(prefix: string): string {
    sequence += 1;
    return `${prefix}.${Date.now()}.${sequence}@example.test`;
  }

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

  async function register(prefix: string, email = uniqueEmail(prefix)): Promise<Account> {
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

  async function makeModerator(): Promise<Account> {
    const { admin, cookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    return { id: admin.id, nickname: admin.displayName, cookie };
  }

  async function cityAt(index: number): Promise<{ id: string }> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as Array<{ id: string }>)[index];
    if (!city) {
      throw new Error(`城市目录不足 ${index + 1} 条`);
    }
    return city;
  }

  async function setCity(account: Account, cityId: string): Promise<void> {
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({ cityId, receptionMode: 'OPEN' })
      .expect(200);
  }

  async function publishStory(author: Account, cityId: string, title: string): Promise<string> {
    const created = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({
        cityId,
        title,
        body: '傍晚的港口总是很安静，海风吹过灯塔和石阶，我想把这一刻写下来。',
        topicTags: ['海边', '夜色'],
        acceptsPassageInvites: true,
      })
      .expect(201);
    const storyId = (created.body as { id: string }).id;
    await server().post(`/api/v1/stories/${storyId}/submit`).set('Cookie', author.cookie).expect(200);
    const moderator = await makeModerator();
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'APPROVE' })
      .expect(200);
    return storyId;
  }

  async function block(account: Account, targetId: string): Promise<void> {
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', account.cookie)
      .send({ userId: targetId })
      .expect(200);
  }

  async function sendPostcard(
    sender: Account,
    receiver: Account,
    body = SHORT_BODY,
  ): Promise<string> {
    const draft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', sender.cookie)
      .send({ recipientId: receiver.id, body })
      .expect(201);
    const draftId = (draft.body as { id: string }).id;
    const sent = await server()
      .post(`/api/v1/postcards/drafts/${draftId}/send`)
      .set('Cookie', sender.cookie)
      .set('Idempotency-Key', `p10-${draftId}`)
      .expect(201);
    return (sent.body as { postcardId: string }).postcardId;
  }

  async function deliver(postcardId: string): Promise<void> {
    const past = new Date(Date.now() - 60_000);
    await prisma.postcard.update({
      where: { id: postcardId },
      data: { sentAt: new Date(past.getTime() - 12 * 60 * 60 * 1000), deliverAt: past },
    });
    expect(await app.get(PostcardDeliveryService).deliverDue()).toBeGreaterThanOrEqual(1);
  }

  async function deliveredPair(): Promise<{
    sender: Account;
    receiver: Account;
    postcardId: string;
  }> {
    const sender = await register('寄件人');
    const receiver = await register('收件人', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);
    const postcardId = await sendPostcard(sender, receiver);
    await deliver(postcardId);
    return { sender, receiver, postcardId };
  }

  async function openPostcardReport(account: Account, targetId: string): Promise<string> {
    const created = await server()
      .post('/api/v1/safety/reports')
      .set('Cookie', account.cookie)
      .send({ targetType: 'POSTCARD', targetId, reason: 'HARASSMENT' })
      .expect(201);
    return (created.body as { id: string }).id;
  }

  function decide(moderator: Account, reportId: string, action: string) {
    return server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action });
  }

  async function listMine(account: Account): Promise<MyReportBody[]> {
    const response = await server()
      .get('/api/v1/safety/reports/mine')
      .set('Cookie', account.cookie)
      .expect(200);
    return (response.body as { items: MyReportBody[] }).items;
  }

  async function notifications(account: Account): Promise<NotificationBody[]> {
    const response = await server()
      .get('/api/v1/notifications')
      .set('Cookie', account.cookie)
      .expect(200);
    return (response.body as { items: NotificationBody[] }).items;
  }

  return {
    prisma,
    server,
    withClock,
    register,
    makeModerator,
    cityAt,
    setCity,
    publishStory,
    block,
    sendPostcard,
    deliver,
    deliveredPair,
    openPostcardReport,
    decide,
    listMine,
    notifications,
  };
}

export type SafetyFixtures = ReturnType<typeof createSafetyFixtures>;
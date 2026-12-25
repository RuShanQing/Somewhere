import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NotificationService } from '../../src/modules/notification/notification.service';
import { PostcardDeliveryService } from '../../src/modules/postcard/postcard-delivery.service';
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

interface Account {
  id: string;
  nickname: string;
  email: string;
  cookie: string;
}

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

interface SendBody {
  postcardId: string;
  status: string;
  sentAt: string;
  deliverAt: string;
}

interface NotificationBody {
  id: string;
  kind: string;
  target: { type: string; id: string };
  createdAt: string;
  dismissedAt: string | null;
}

interface NotificationListBody {
  items: NotificationBody[];
  nextCursor: string | null;
  unreadCount: number;
}

interface ApiErrorBody {
  code: string;
  message: string;
  details?: string[];
}

const DEMO_RECIPIENT_EMAIL = 'postcard.recipient@example.test';
const BODY = '港口的灯亮起来的时候，我正把这张明信片写完。';
let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('NOTICE · 明信片送达通知（真实 PostgreSQL）', () => {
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

  async function cityAt(index: number): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as CityBody[])[index];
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

  async function sendPostcard(sender: Account, receiver: Account): Promise<SendBody> {
    const draft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', sender.cookie)
      .send({ recipientId: receiver.id, body: BODY })
      .expect(201);
    const draftId = (draft.body as { id: string }).id;
    const sent = await server()
      .post(`/api/v1/postcards/drafts/${draftId}/send`)
      .set('Cookie', sender.cookie)
      .set('Idempotency-Key', `notice-${draftId}`)
      .expect(201);
    return sent.body as SendBody;
  }

  /** 让明信片到期并运行真实投递；通知同步由调用方显式触发，便于验证“投递本身不产生通知”。 */
  async function deliver(postcardId: string): Promise<void> {
    const past = new Date(Date.now() - 60_000);
    await prisma.postcard.update({
      where: { id: postcardId },
      data: { sentAt: new Date(past.getTime() - 60 * 60 * 1000), deliverAt: past },
    });
    const delivered = await app.get(PostcardDeliveryService).deliverDue();
    expect(delivered).toBeGreaterThanOrEqual(1);
  }

  function sync(now?: Date): Promise<number> {
    return app.get(NotificationService).syncDeliveredPostcards(now);
  }

  async function list(account: Account): Promise<NotificationListBody> {
    const response = await server()
      .get('/api/v1/notifications')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as NotificationListBody;
  }

  it('匿名访问列表、未读数与标记已处理均 401', async () => {
    await server().get('/api/v1/notifications').expect(401);
    await server().get('/api/v1/notifications/unread-count').expect(401);
    await server()
      .post(`/api/v1/notifications/${randomUUID()}/dismiss`)
      .expect(401);
  });

  it('新账号列表为空且未读数为 0', async () => {
    const account = await register('空信箱');
    const body = await list(account);
    expect(body.items).toEqual([]);
    expect(body.nextCursor).toBeNull();
    expect(body.unreadCount).toBe(0);

    const count = await server()
      .get('/api/v1/notifications/unread-count')
      .set('Cookie', account.cookie)
      .expect(200);
    expect(count.body).toEqual({ unreadCount: 0 });
  });

  it('在途信件不产生通知；投递并同步后收件人恰好一条，寄件人零条', async () => {
    const sender = await register('寄件人');
    const receiver = await register('收件人', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);

    const sent = await sendPostcard(sender, receiver);
    expect(await sync()).toBe(0);
    expect((await list(receiver)).items).toHaveLength(0);

    await deliver(sent.postcardId);
    expect(await prisma.notification.count()).toBe(0);
    expect(await sync()).toBe(1);

    const body = await list(receiver);
    expect(body.items).toHaveLength(1);
    expect(body.unreadCount).toBe(1);
    expect(body.items[0]?.kind).toBe('POSTCARD_DELIVERED');
    expect(body.items[0]?.target).toEqual({ type: 'POSTCARD', id: sent.postcardId });
    expect(body.items[0]?.dismissedAt).toBeNull();

    const senderBody = await list(sender);
    expect(senderBody.items).toHaveLength(0);
    expect(senderBody.unreadCount).toBe(0);
  });

  it('重复与并发同步仍只有一条通知', async () => {
    const sender = await register('重复寄件');
    const receiver = await register('重复收件', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);

    const sent = await sendPostcard(sender, receiver);
    await deliver(sent.postcardId);

    expect(await sync()).toBe(1);
    expect(await sync()).toBe(0);
    expect(await prisma.notification.count()).toBe(1);

    const results = await Promise.all([sync(), sync()]);
    expect(results.reduce((sum, item) => sum + item, 0)).toBe(0);
    expect(await prisma.notification.count()).toBe(1);
  });

  it('他人通知、非法 UUID 与不存在的通知统一 404', async () => {
    const sender = await register('读信人');
    const receiver = await register('被读人', DEMO_RECIPIENT_EMAIL);
    const stranger = await register('陌生人');
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);

    const sent = await sendPostcard(sender, receiver);
    await deliver(sent.postcardId);
    const synced = await sync();

    const target = (await list(receiver)).items[0];
    // 失败时把「同步看到几条」「这封信到底送达没有」一并带出，省得下次还要猜。
    const facts = await prisma.postcard.findUniqueOrThrow({
      where: { id: sent.postcardId },
      select: { status: true, deliveredAt: true },
    });
    expect(
      target,
      `synced=${synced} status=${facts.status} deliveredAt=${facts.deliveredAt?.toISOString() ?? 'null'}`,
    ).toBeTruthy();

    const readOther = await server()
      .post(`/api/v1/notifications/${target?.id}/dismiss`)
      .set('Cookie', stranger.cookie)
      .expect(404);
    expect((readOther.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    await server()
      .post(`/api/v1/notifications/${randomUUID()}/dismiss`)
      .set('Cookie', stranger.cookie)
      .expect(404);
    await server()
      .post('/api/v1/notifications/not-a-uuid/dismiss')
      .set('Cookie', receiver.cookie)
      .expect(404);

    const strangerList = await list(stranger);
    expect(strangerList.items).toHaveLength(0);
    expect(strangerList.unreadCount).toBe(0);
  });

  it('标记已处理后未读数递减，重复标记幂等，通知仍可回看', async () => {
    const sender = await register('标记寄件');
    const receiver = await register('标记收件', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);

    const sent = await sendPostcard(sender, receiver);
    await deliver(sent.postcardId);
    await sync();

    const target = (await list(receiver)).items[0];
    const first = await server()
      .post(`/api/v1/notifications/${target?.id}/dismiss`)
      .set('Cookie', receiver.cookie)
      .expect(200);
    const firstBody = first.body as { id: string; dismissedAt: string };
    expect(firstBody.id).toBe(target?.id);
    expect(firstBody.dismissedAt).toBeTruthy();

    const second = await server()
      .post(`/api/v1/notifications/${target?.id}/dismiss`)
      .set('Cookie', receiver.cookie)
      .expect(200);
    expect((second.body as { dismissedAt: string }).dismissedAt).toBe(firstBody.dismissedAt);

    const after = await list(receiver);
    expect(after.unreadCount).toBe(0);
    expect(after.items).toHaveLength(1);
    expect(after.items[0]?.dismissedAt).toBe(firstBody.dismissedAt);

    const count = await server()
      .get('/api/v1/notifications/unread-count')
      .set('Cookie', receiver.cookie)
      .expect(200);
    expect(count.body).toEqual({ unreadCount: 0 });
  });

  it('列表按创建时间倒序并支持游标分页，不重复不遗漏', async () => {
    const account = await register('分页人');
    const rows = Array.from({ length: 21 }, (_, index) => ({
      id: randomUUID(),
      userId: account.id,
      kind: 'POSTCARD_DELIVERED' as const,
      targetType: 'POSTCARD' as const,
      targetId: randomUUID(),
      eventKey: `postcard_delivered:${randomUUID()}`,
      createdAt: new Date(Date.now() - index * 60_000),
    }));
    await prisma.notification.createMany({ data: rows });

    const first = await server()
      .get('/api/v1/notifications?limit=20')
      .set('Cookie', account.cookie)
      .expect(200);
    const firstBody = first.body as NotificationListBody;
    expect(firstBody.items).toHaveLength(20);
    expect(firstBody.unreadCount).toBe(21);
    expect(firstBody.nextCursor).toBeTruthy();

    const second = await server()
      .get(`/api/v1/notifications?limit=20&cursor=${encodeURIComponent(firstBody.nextCursor ?? '')}`)
      .set('Cookie', account.cookie)
      .expect(200);
    const secondBody = second.body as NotificationListBody;
    expect(secondBody.items).toHaveLength(1);
    expect(secondBody.nextCursor).toBeNull();

    const ids = [...firstBody.items, ...secondBody.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(21);

    const createdTimes = [...firstBody.items, ...secondBody.items].map((item) =>
      new Date(item.createdAt).getTime(),
    );
    const descending = [...createdTimes].sort((a, b) => b - a);
    expect(createdTimes).toEqual(descending);
  });

  it('非法 limit 与非法 cursor 返回 422', async () => {
    const account = await register('参数人');
    const zero = await server()
      .get('/api/v1/notifications?limit=0')
      .set('Cookie', account.cookie)
      .expect(422);
    expect((zero.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');

    await server()
      .get('/api/v1/notifications?limit=51')
      .set('Cookie', account.cookie)
      .expect(422);
    await server()
      .get('/api/v1/notifications?limit=abc')
      .set('Cookie', account.cookie)
      .expect(422);

    const badCursor = await server()
      .get('/api/v1/notifications?cursor=not-a-cursor')
      .set('Cookie', account.cookie)
      .expect(422);
    expect((badCursor.body as ApiErrorBody).details).toContain('cursor:invalid');
  });

  it('响应与数据库行不包含正文、昵称、城市、寄件人 ID、email 或会话字段', async () => {
    const sender = await register('隐私寄件');
    const receiver = await register('隐私收件', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);

    const sent = await sendPostcard(sender, receiver);
    await deliver(sent.postcardId);
    await sync();

    const response = await server()
      .get('/api/v1/notifications')
      .set('Cookie', receiver.cookie)
      .expect(200);
    const serialized = JSON.stringify(response.body);
    for (const forbidden of [
      BODY,
      'body',
      'senderId',
      'sender',
      'nickname',
      'city',
      'email',
      'password',
      'session',
      'token',
      sender.id,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }

    const row = await prisma.notification.findFirstOrThrow();
    const rowKeys = Object.keys(row).sort();
    expect(rowKeys).toEqual([
      'createdAt',
      'deliverAfter',
      'dismissedAt',
      'eventKey',
      'id',
      'kind',
      'targetId',
      'targetType',
      'userId',
    ]);
  });

  it('管理台凭据访问 C 端通知接口一律 401；寄件人不获得收件人通知', async () => {
    // 管理员没有 C 端账号，不能寄信；寄信流程由普通用户完成
    const sender = await register('普通寄件人');
    const receiver = await register('普通收件人', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);

    const sent = await sendPostcard(sender, receiver);
    await deliver(sent.postcardId);
    await sync();

    const senderList = await list(sender);
    expect(senderList.items).toHaveLength(0);
    expect(senderList.unreadCount).toBe(0);

    const receiverTarget = (await list(receiver)).items[0];
    await server()
      .post(`/api/v1/notifications/${receiverTarget?.id}/dismiss`)
      .set('Cookie', sender.cookie)
      .expect(404);

    // 管理台凭据（admin_token）访问任何 C 端通知接口一律 401
    const { cookie: adminCookie } = await seedAdminSession(app);
    for (const call of [
      () => server().get('/api/v1/notifications').set('Cookie', adminCookie),
      () => server().get('/api/v1/notifications/unread-count').set('Cookie', adminCookie),
      () =>
        server()
          .post(`/api/v1/notifications/${receiverTarget?.id}/dismiss`)
          .set('Cookie', adminCookie),
    ]) {
      const response = await call().expect(401);
      expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    }
  });

  it('数据库拒绝重复 event key 与倒置的 dismissed_at', async () => {
    const account = await register('约束人');
    const eventKey = `postcard_delivered:${randomUUID()}`;
    const base = {
      userId: account.id,
      kind: 'POSTCARD_DELIVERED' as const,
      targetType: 'POSTCARD' as const,
      targetId: randomUUID(),
      eventKey,
    };
    await prisma.notification.create({ data: { id: randomUUID(), ...base } });

    await expect(
      prisma.notification.create({ data: { id: randomUUID(), ...base } }),
    ).rejects.toBeTruthy();

    await expect(
      prisma.notification.create({
        data: {
          id: randomUUID(),
          userId: account.id,
          kind: 'POSTCARD_DELIVERED',
          targetType: 'POSTCARD',
          targetId: randomUUID(),
          eventKey: `postcard_delivered:${randomUUID()}`,
          dismissedAt: new Date(Date.now() - 60_000),
        },
      }),
    ).rejects.toBeTruthy();
  });

  it('连续高频投递后立即同步与立即标记已处理无同毫秒时钟竞态', async () => {
    const sender = await register('高频寄件');
    const receiver = await register('高频收件', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);

    for (let i = 0; i < 10; i += 1) {
      const sent = await sendPostcard(sender, receiver);
      await deliver(sent.postcardId);
      const synced = await sync();
      expect(synced, `第 ${i + 1} 轮投递后立即同步不应漏检`).toBe(1);

      const created = await prisma.notification.findFirstOrThrow({
        where: { userId: receiver.id, targetId: sent.postcardId },
      });
      const dismissed = await server()
        .post(`/api/v1/notifications/${created.id}/dismiss`)
        .set('Cookie', receiver.cookie)
        .expect(200);
      expect((dismissed.body as { dismissedAt: string }).dismissedAt).toBeTruthy();
    }

    const summary = await list(receiver);
    expect(summary.items).toHaveLength(10);
    expect(summary.unreadCount).toBe(0);
  });

  it('当通知 createdAt 略超前当前时钟时 markDismissed 自动钳制并满足 CHECK 约束', async () => {
    const receiver = await register('时钟钳制收件');
    const ahead = new Date(Date.now() + 2000);
    const created = await prisma.notification.create({
      data: {
        userId: receiver.id,
        kind: 'POSTCARD_DELIVERED',
        targetType: 'POSTCARD',
        targetId: randomUUID(),
        eventKey: `postcard_delivered:${randomUUID()}`,
        createdAt: ahead,
      },
    });

    const dismissed = await server()
      .post(`/api/v1/notifications/${created.id}/dismiss`)
      .set('Cookie', receiver.cookie)
      .expect(200);
    const dismissedAt = new Date((dismissed.body as { dismissedAt: string }).dismissedAt);
    expect(dismissedAt.getTime()).toBeGreaterThanOrEqual(ahead.getTime());
  });
});

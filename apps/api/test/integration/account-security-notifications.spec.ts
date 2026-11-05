import type { INestApplication } from '@nestjs/common';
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

interface Account {
  id: string;
  email: string;
  password: string;
  cookie: string;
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
}

const PASSWORD = 'fictional-passphrase-1';
let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('NOTICE · 账号安全通知（真实 PostgreSQL）', () => {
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
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email, password: PASSWORD, nickname: `${prefix}旅人` }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      email,
      password: PASSWORD,
      cookie: sessionCookiePair(response),
    };
  }

  async function login(account: Account): Promise<string> {
    const response = await server()
      .post('/api/v1/auth/login')
      .send({ email: account.email, password: account.password })
      .expect(200);
    return sessionCookiePair(response);
  }

  async function listNotifications(account: Account): Promise<NotificationListBody> {
    const response = await server()
      .get('/api/v1/notifications?limit=20')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as NotificationListBody;
  }

  it('在别处登录后本人收到一条账号安全通知，其他人没有', async () => {
    const owner = await register('账号主人');
    const other = await register('无关路人');

    expect((await listNotifications(owner)).items).toHaveLength(0);

    const firstCookie = owner.cookie;
    const secondCookie = await login(owner);
    owner.cookie = secondCookie;

    const list = await listNotifications(owner);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      kind: 'ACCOUNT_SECURITY',
      target: { type: 'ACCOUNT', id: owner.id },
      dismissedAt: null,
    });
    expect(list.unreadCount).toBe(1);

    const row = await prisma.notification.findFirstOrThrow({ where: { userId: owner.id } });
    expect(row.eventKey.startsWith('account_security:session_replaced:')).toBe(true);

    expect(Math.abs(new Date(list.items[0]!.createdAt).getTime() - Date.now())).toBeLessThan(
      60 * 1000,
    );

    expect((await listNotifications(other)).items).toHaveLength(0);

    const denied = await server()
      .post(`/api/v1/notifications/${list.items[0]!.id}/dismiss`)
      .set('Cookie', other.cookie)
      .expect(404);
    expect((denied.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    // 旧会话确实被顶替
    await server().get('/api/v1/auth/me').set('Cookie', firstCookie).expect(401);
    await server().get('/api/v1/auth/me').set('Cookie', secondCookie).expect(200);
  });

  it('首次注册登录与主动退出后的再次登录都不产生账号安全通知', async () => {
    const owner = await register('安静登录');

    expect((await listNotifications(owner)).items).toHaveLength(0);

    await server().post('/api/v1/auth/logout').set('Cookie', owner.cookie).expect(204);
    owner.cookie = await login(owner);

    expect((await listNotifications(owner)).items).toHaveLength(0);
    expect(await prisma.notification.count({ where: { userId: owner.id } })).toBe(0);
  });

  it('每次被顶替各产生一条，事件键按新会话区分', async () => {
    const owner = await register('多次登录');

    owner.cookie = await login(owner);
    owner.cookie = await login(owner);

    const list = await listNotifications(owner);
    expect(list.items).toHaveLength(2);
    expect(list.items.every((item) => item.kind === 'ACCOUNT_SECURITY')).toBe(true);
    expect(list.unreadCount).toBe(2);

    const rows = await prisma.notification.findMany({
      where: { userId: owner.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(new Set(rows.map((row) => row.eventKey)).size).toBe(2);
  });

  it('已过期但未撤销的旧会话不触发账号安全通知', async () => {
    const owner = await register('过期会话');

    await prisma.session.updateMany({
      where: { userId: owner.id, revokedAt: null },
      data: { expiresAt: new Date(Date.now() - 60 * 1000) },
    });

    await login(owner);

    expect(await prisma.notification.count({ where: { userId: owner.id } })).toBe(0);
  });

  it('通知写入失败不影响登录，也不影响旧会话撤销', async () => {
    const owner = await register('失败隔离');

    await prisma.$executeRawUnsafe(
      'ALTER TABLE "notifications" ADD CONSTRAINT "notifications_account_security_block" CHECK (false) NOT VALID',
    );
    try {
      const newCookie = await login(owner);
      await server().get('/api/v1/auth/me').set('Cookie', newCookie).expect(200);
      await server().get('/api/v1/auth/me').set('Cookie', owner.cookie).expect(401);
      expect(await prisma.notification.count({ where: { userId: owner.id } })).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "notifications" DROP CONSTRAINT IF EXISTS "notifications_account_security_block"',
      );
    }
  });

  it('通知响应不含邮箱、会话值、IP、UA 或城市', async () => {
    const owner = await register('隐私检查');
    const secondCookie = await login(owner);
    owner.cookie = secondCookie;

    const response = await server()
      .get('/api/v1/notifications')
      .set('Cookie', owner.cookie)
      .expect(200);
    const text = JSON.stringify(response.body);
    const sessionToken = secondCookie.split('=').at(-1) ?? '';

    expect(text).toContain('ACCOUNT_SECURITY');
    expect(text).not.toContain(owner.email);
    expect(text).not.toContain('example.test');
    expect(sessionToken.length).toBeGreaterThan(0);
    expect(text).not.toContain(sessionToken);
    expect(text).not.toMatch(/"(ip|userAgent|device|city|email|session|token)"/i);
  });
});

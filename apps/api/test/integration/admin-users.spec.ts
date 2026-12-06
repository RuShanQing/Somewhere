import type { INestApplication } from '@nestjs/common';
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
  nickname: string;
  cookie: string;
}

interface AdminUserBody {
  id: string;
  nickname: string;
  createdAt: string;
}

interface AdminUserListBody {
  items: AdminUserBody[];
  nextCursor: string | null;
}

interface ApiErrorBody {
  code: string;
  message: string;
  details?: string[];
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('ROLE R2 · 后台前台用户脱敏检索（真实 PostgreSQL）', () => {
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

  async function register(prefix: string, nickname = `${prefix}旅人`): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(prefix), nickname }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      nickname,
      cookie: sessionCookiePair(response),
    };
  }

  async function listUsers(cookie: string, query = ''): Promise<AdminUserListBody> {
    const response = await server()
      .get(`/api/v1/admin/users${query}`)
      .set('Cookie', cookie)
      .expect(200);
    return response.body as AdminUserListBody;
  }

  it('匿名与 C 端凭据 401；两种管理员都可检索', async () => {
    const user = await register('普通用户');
    const superAdmin = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    const moderator = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });

    const anonymous = await server().get('/api/v1/admin/users');
    expect(anonymous.status).toBe(401);
    expect((anonymous.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    const withUserCookie = await server().get('/api/v1/admin/users').set('Cookie', user.cookie);
    expect(withUserCookie.status).toBe(401);
    expect((withUserCookie.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    for (const { cookie } of [superAdmin, moderator]) {
      const allowed = await server().get('/api/v1/admin/users').set('Cookie', cookie).expect(200);
      expect((allowed.body as AdminUserListBody).items.length).toBeGreaterThan(0);
    }
  });

  it('用户列表只返回最小字段且不含 email 与角色', async () => {
    const { cookie } = await seedAdminSession(app);
    await register('第一位');
    await register('第二位');

    const body = await listUsers(cookie, '?limit=50');
    expect(body.items).toHaveLength(2);
    const keys = Object.keys(body.items[0] ?? {}).sort();
    expect(keys).toEqual(['createdAt', 'id', 'nickname']);
    expect(JSON.stringify(body)).not.toContain('"email"');
    expect(JSON.stringify(body)).not.toContain('"role"');

    const tooLarge = await server()
      .get('/api/v1/admin/users?limit=51')
      .set('Cookie', cookie)
      .expect(422);
    expect((tooLarge.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
  });

  it('支持按 ID 精确查找、按昵称大小写不敏感包含匹配与留空浏览', async () => {
    const { cookie } = await seedAdminSession(app);
    const island = await register('岛屿', 'IslandWriter');
    await register('别处', '山里的邮差');

    const browsed = await listUsers(cookie, '?limit=50');
    expect(browsed.items).toHaveLength(2);

    const byId = await listUsers(cookie, `?query=${island.id}`);
    expect(byId.items).toHaveLength(1);
    expect(byId.items[0]).toMatchObject({ id: island.id, nickname: 'IslandWriter' });

    const byNickname = await listUsers(cookie, '?query=island');
    expect(byNickname.items.map((item) => item.id)).toEqual([island.id]);

    const noMatch = await listUsers(cookie, '?query=不存在的人');
    expect(noMatch.items).toHaveLength(0);

    const emptyQuery = await listUsers(cookie, '?query=');
    expect(emptyQuery.items).toHaveLength(2);

    const invalidCursor = await server()
      .get('/api/v1/admin/users?cursor=not-base64')
      .set('Cookie', cookie)
      .expect(422);
    expect((invalidCursor.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
  });

  it('用户列表按创建时间倒序游标分页且不重复', async () => {
    const { cookie } = await seedAdminSession(app);
    await register('第一位');
    await register('第二位');
    await register('第三位');

    const firstPage = await listUsers(cookie, '?limit=2');
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).toBeTruthy();

    const secondPage = await listUsers(
      cookie,
      `?limit=2&cursor=${encodeURIComponent(firstPage.nextCursor ?? '')}`,
    );
    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.nextCursor).toBeNull();

    const ids = new Set([...firstPage.items, ...secondPage.items].map((item) => item.id));
    expect(ids.size).toBe(3);
  });
});
import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  promoteToRole,
  registerPayload,
  resetDatabase,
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
  role: string;
  createdAt: string;
}

interface AdminUserListBody {
  items: AdminUserBody[];
  nextCursor: string | null;
}

interface RoleChangeBody {
  id: string;
  actor: { id: string; nickname: string } | null;
  target: { id: string; nickname: string };
  fromRole: string;
  toRole: string;
  source: string;
  createdAt: string;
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

describe('ROLE R2 · 用户与角色管理（真实 PostgreSQL）', () => {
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

  async function registerAdmin(prefix: string): Promise<Account> {
    const account = await register(prefix);
    await promoteToRole(app, account.id, 'ADMIN');
    return account;
  }

  async function listUsers(
    admin: Account,
    query = '',
  ): Promise<AdminUserListBody> {
    const response = await server()
      .get(`/api/v1/admin/users${query}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    return response.body as AdminUserListBody;
  }

  function setRole(admin: Account, targetId: string, role: string) {
    return server()
      .patch(`/api/v1/admin/users/${targetId}/role`)
      .set('Cookie', admin.cookie)
      .send({ role });
  }

  it('匿名 401，USER 与 MODERATOR 访问三个后台接口均 403', async () => {
    const admin = await registerAdmin('管理员');
    const user = await register('普通用户');
    const moderator = await register('审核员');
    await promoteToRole(app, moderator.id, 'MODERATOR');
    const targetId = randomUUID();

    const calls = [
      (cookie?: string) => {
        const req = server().get('/api/v1/admin/users');
        return cookie ? req.set('Cookie', cookie) : req;
      },
      (cookie?: string) => {
        const req = server().patch(`/api/v1/admin/users/${targetId}/role`).send({ role: 'USER' });
        return cookie ? req.set('Cookie', cookie) : req;
      },
      (cookie?: string) => {
        const req = server().get('/api/v1/admin/role-changes');
        return cookie ? req.set('Cookie', cookie) : req;
      },
    ];

    for (const call of calls) {
      const anonymous = await call();
      expect(anonymous.status).toBe(401);
      expect((anonymous.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

      for (const account of [user, moderator]) {
        const response = await call(account.cookie);
        expect(response.status).toBe(403);
        expect((response.body as ApiErrorBody).code).toBe('FORBIDDEN');
      }
    }

    const allowed = await server()
      .get('/api/v1/admin/users')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect((allowed.body as AdminUserListBody).items.length).toBeGreaterThan(0);
  });

  it('用户列表只返回最小字段且不含 email', async () => {
    const admin = await registerAdmin('管理员');
    await register('第一位');
    await register('第二位');

    const body = await listUsers(admin, '?limit=50');
    expect(body.items).toHaveLength(3);
    const keys = Object.keys(body.items[0] ?? {}).sort();
    expect(keys).toEqual(['createdAt', 'id', 'nickname', 'role']);
    expect(JSON.stringify(body)).not.toContain('"email"');

    const tooLarge = await server()
      .get('/api/v1/admin/users?limit=51')
      .set('Cookie', admin.cookie)
      .expect(422);
    expect((tooLarge.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
  });

  it('支持按 ID 精确查找、按昵称大小写不敏感包含匹配与留空浏览', async () => {
    const admin = await registerAdmin('管理员');
    const island = await register('岛屿', 'IslandWriter');
    await register('别处', '山里的邮差');

    const browsed = await listUsers(admin, '?limit=50');
    expect(browsed.items).toHaveLength(3);

    const byId = await listUsers(admin, `?query=${island.id}`);
    expect(byId.items).toHaveLength(1);
    expect(byId.items[0]).toMatchObject({ id: island.id, nickname: 'IslandWriter', role: 'USER' });

    const byNickname = await listUsers(admin, '?query=island');
    expect(byNickname.items.map((item) => item.id)).toEqual([island.id]);

    const noMatch = await listUsers(admin, '?query=不存在的人');
    expect(noMatch.items).toHaveLength(0);

    const emptyQuery = await listUsers(admin, '?query=');
    expect(emptyQuery.items).toHaveLength(3);

    const invalidCursor = await server()
      .get('/api/v1/admin/users?cursor=not-base64')
      .set('Cookie', admin.cookie)
      .expect(422);
    expect((invalidCursor.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
  });

  it('提升为 MODERATOR：下一次请求生效并写 API 审计', async () => {
    const admin = await registerAdmin('管理员');
    const user = await register('被授权的人');

    const response = await setRole(admin, user.id, 'MODERATOR').expect(200);
    const body = response.body as AdminUserBody;
    expect(body).toMatchObject({ id: user.id, nickname: user.nickname, role: 'MODERATOR' });
    expect(Object.keys(body).sort()).toEqual(['createdAt', 'id', 'nickname', 'role']);

    const me = await server().get('/api/v1/auth/me').set('Cookie', user.cookie).expect(200);
    expect((me.body as { role: string }).role).toBe('MODERATOR');
    await server().get('/api/v1/moderation/queue').set('Cookie', user.cookie).expect(200);

    const audit = await prisma.roleChange.findMany();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: admin.id,
      targetUserId: user.id,
      fromRole: 'USER',
      toRole: 'MODERATOR',
      source: 'API',
    });

    const list = await server()
      .get('/api/v1/admin/role-changes')
      .set('Cookie', admin.cookie)
      .expect(200);
    const changes = (list.body as { items: RoleChangeBody[] }).items;
    expect(changes).toHaveLength(1);
    expect(changes[0]?.actor).toEqual({ id: admin.id, nickname: admin.nickname });
    expect(changes[0]?.target).toEqual({ id: user.id, nickname: user.nickname });
    expect(JSON.stringify(list.body)).not.toContain('"email"');
  });

  it('降级为 USER：下一次请求失去审核能力', async () => {
    const admin = await registerAdmin('管理员');
    const user = await register('被降级的人');
    await setRole(admin, user.id, 'MODERATOR').expect(200);
    await server().get('/api/v1/moderation/queue').set('Cookie', user.cookie).expect(200);

    await setRole(admin, user.id, 'USER').expect(200);

    await server().get('/api/v1/moderation/queue').set('Cookie', user.cookie).expect(403);
    const me = await server().get('/api/v1/auth/me').set('Cookie', user.cookie).expect(200);
    expect((me.body as { role: string }).role).toBe('USER');
    expect(await prisma.roleChange.count()).toBe(2);
  });

  it('允许把用户提升为 ADMIN；自改（含同角色）403 且不写审计', async () => {
    const admin = await registerAdmin('管理员');
    const user = await register('未来管理员');

    await setRole(admin, user.id, 'ADMIN').expect(200);
    expect(await prisma.roleChange.count()).toBe(1);

    const selfChange = await setRole(user, user.id, 'ADMIN').expect(403);
    expect((selfChange.body as ApiErrorBody).code).toBe('FORBIDDEN');
    expect(await prisma.roleChange.count()).toBe(1);

    const selfDemote = await setRole(user, user.id, 'USER').expect(403);
    expect((selfDemote.body as ApiErrorBody).code).toBe('FORBIDDEN');
    expect(await prisma.roleChange.count()).toBe(1);
  });

  it('非法角色 422、目标不存在 404、同角色幂等不写审计', async () => {
    const admin = await registerAdmin('管理员');
    const user = await register('普通用户');

    for (const role of ['GUEST', 'SUPERUSER', '', undefined]) {
      const response = await server()
        .patch(`/api/v1/admin/users/${user.id}/role`)
        .set('Cookie', admin.cookie)
        .send({ role })
        .expect(422);
      expect((response.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }

    const missing = await setRole(admin, randomUUID(), 'MODERATOR').expect(404);
    expect((missing.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    await server()
      .patch('/api/v1/admin/users/not-a-uuid/role')
      .set('Cookie', admin.cookie)
      .send({ role: 'MODERATOR' })
      .expect(404);

    const noop = await setRole(admin, user.id, 'USER').expect(200);
    expect((noop.body as AdminUserBody).role).toBe('USER');
    expect(await prisma.roleChange.count()).toBe(0);
  });

  it('两名管理员并发互相降级时只成功一个，始终保留至少一名 ADMIN', async () => {
    const first = await registerAdmin('管理员甲');
    const second = await registerAdmin('管理员乙');

    // 先用独立事务占住管理员行锁，确保两个请求都通过角色守卫、再同时排队，
    // 否则后到的请求会在守卫阶段因已被降级而返回 403，测不到最后管理员保护。
    let release!: () => void;
    let locked!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const lockAcquired = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holding = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT "id" FROM "users" WHERE "role" = 'ADMIN'::"UserRole" ORDER BY "id" FOR UPDATE`,
        );
        locked();
        await gate;
      },
      { timeout: 15_000 },
    );
    await lockAcquired;

    const racing = Promise.all([
      setRole(first, second.id, 'USER'),
      setRole(second, first.id, 'USER'),
    ]);
    await waitForUngrantedLocks(2);
    release();
    const [a, b] = await racing;
    await holding;

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);

    const conflict = [a, b].find((response) => response.status === 409);
    expect((conflict?.body as ApiErrorBody).code).toBe('ROLE_CHANGE_CONFLICT');

    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
    expect(await prisma.roleChange.count()).toBe(1);
  });

  async function waitForUngrantedLocks(expected: number): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const rows = await prisma.$queryRaw<Array<{ count: bigint }>>(
        Prisma.sql`SELECT count(*)::bigint AS count FROM pg_locks WHERE NOT granted`,
      );
      if (Number(rows[0]?.count ?? 0) >= expected) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('并发请求没有进入锁等待');
  }

  it('审计列表按游标分页且不重复', async () => {
    const admin = await registerAdmin('管理员');
    const user = await register('被反复调整的人');

    await setRole(admin, user.id, 'MODERATOR').expect(200);
    await setRole(admin, user.id, 'ADMIN').expect(200);
    await setRole(admin, user.id, 'MODERATOR').expect(200);

    const firstPage = await server()
      .get('/api/v1/admin/role-changes?limit=2')
      .set('Cookie', admin.cookie)
      .expect(200);
    const firstBody = firstPage.body as { items: RoleChangeBody[]; nextCursor: string | null };
    expect(firstBody.items).toHaveLength(2);
    expect(firstBody.nextCursor).toBeTruthy();

    const secondPage = await server()
      .get(
        `/api/v1/admin/role-changes?limit=2&cursor=${encodeURIComponent(firstBody.nextCursor ?? '')}`,
      )
      .set('Cookie', admin.cookie)
      .expect(200);
    const secondBody = secondPage.body as { items: RoleChangeBody[]; nextCursor: string | null };
    expect(secondBody.items).toHaveLength(1);
    expect(secondBody.nextCursor).toBeNull();

    const ids = new Set([...firstBody.items, ...secondBody.items].map((item) => item.id));
    expect(ids.size).toBe(3);
    for (const item of [...firstBody.items, ...secondBody.items]) {
      expect(item.source).toBe('API');
      expect(item.actor?.id).toBe(admin.id);
      expect(item.target.id).toBe(user.id);
    }
  });

  it('列出用户时能看到刚刚变更的角色', async () => {
    const admin = await registerAdmin('管理员');
    const user = await register('角色同步的人');
    await setRole(admin, user.id, 'MODERATOR').expect(200);

    const body = await listUsers(admin, `?query=${user.id}`);
    expect(body.items[0]?.role).toBe('MODERATOR');
  });

  it('ADMIN 仍不能读取他人的个人记忆', async () => {
    const owner = await register('记忆主人');
    const admin = await registerAdmin('管理员');

    await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', owner.cookie)
      .send({ title: '只给一个人看', body: '这段记忆不属于后台职责。' })
      .expect(201);

    const list = await server()
      .get('/api/v1/memories/personal')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect((list.body as { items: unknown[] }).items).toHaveLength(0);
  });
});

import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  createAdmin,
  loginAsAdmin,
  resetDatabase,
  seedAdminSession,
  startTestApp,
} from './helpers';

interface ApiErrorBody {
  code: string;
  message: string;
  details?: string[];
}

interface AdminAccountBody {
  id: string;
  displayName: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

describe('ADMIN-ACCOUNTS · 管理员账号池维护（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  function patchAccount(cookie: string, id: string, body: Record<string, unknown>) {
    return server().patch(`/api/v1/admin/accounts/${id}`).set('Cookie', cookie).send(body);
  }

  it('CONTENT_MODERATOR 访问账号池三个接口均 403', async () => {
    const { admin, cookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });

    const list = await server().get('/api/v1/admin/accounts').set('Cookie', cookie).expect(403);
    expect((list.body as ApiErrorBody).code).toBe('FORBIDDEN');

    const create = await server()
      .post('/api/v1/admin/accounts')
      .set('Cookie', cookie)
      .send({
        email: 'new.admin@example.test',
        password: 'fictional-admin-passphrase',
        displayName: '新管理员',
      })
      .expect(403);
    expect((create.body as ApiErrorBody).code).toBe('FORBIDDEN');

    const patch = await patchAccount(cookie, admin.id, { isActive: false }).expect(403);
    expect((patch.body as ApiErrorBody).code).toBe('FORBIDDEN');
    expect(await prisma.adminAccountAuditLog.count()).toBe(0);
  });

  it('创建管理员：201、白名单字段、密码 Argon2id、CREATE 审计同事务（source=API）', async () => {
    const { admin, cookie } = await seedAdminSession(app);
    const created = await server()
      .post('/api/v1/admin/accounts')
      .set('Cookie', cookie)
      .send({
        email: '  New.Admin@Example.Test ',
        password: 'fictional-admin-passphrase',
        displayName: '新管理员',
        role: 'CONTENT_MODERATOR',
      })
      .expect(201);

    const body = created.body as AdminAccountBody;
    expect(Object.keys(body).sort()).toEqual(['createdAt', 'displayName', 'id', 'isActive', 'role']);
    expect(body).toMatchObject({ displayName: '新管理员', role: 'CONTENT_MODERATOR', isActive: true });
    expect(created.text).not.toContain('new.admin@example.test');

    const row = await prisma.admin.findUniqueOrThrow({ where: { id: body.id } });
    expect(row.emailNormalized).toBe('new.admin@example.test');
    expect(row.passwordHash.startsWith('$argon2id$')).toBe(true);

    const audit = await prisma.adminAccountAuditLog.findMany({ where: { targetAdminId: body.id } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorAdminId: admin.id,
      action: 'CREATE',
      toRole: 'CONTENT_MODERATOR',
      toActive: true,
      source: 'API',
    });

    // 新账号可立即登录
    await loginAsAdmin(app, {
      email: 'new.admin@example.test',
      password: 'fictional-admin-passphrase',
    });
  });

  it('重复邮箱 409 且不泄露邮箱；非法输入 422', async () => {
    const { cookie } = await seedAdminSession(app);
    const existing = await createAdmin(app);

    const duplicate = await server()
      .post('/api/v1/admin/accounts')
      .set('Cookie', cookie)
      .send({
        email: existing.email,
        password: 'fictional-admin-passphrase',
        displayName: '重复邮箱',
      })
      .expect(409);
    expect((duplicate.body as ApiErrorBody).code).toBe('REGISTRATION_CONFLICT');
    expect(duplicate.text).not.toContain(existing.email);

    for (const body of [
      { email: 'not-an-email', password: 'fictional-admin-passphrase', displayName: 'x' },
      { email: 'a@example.test', password: 'short', displayName: 'x' },
      { email: 'a@example.test', password: 'fictional-admin-passphrase', displayName: '' },
      { email: 'a@example.test', password: 'fictional-admin-passphrase', displayName: 'x', role: 'ADMIN' },
    ]) {
      const response = await server()
        .post('/api/v1/admin/accounts')
        .set('Cookie', cookie)
        .send(body)
        .expect(422);
      expect((response.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }
  });

  it('列表返回全部管理员且不含 email / passwordHash', async () => {
    const { admin, cookie } = await seedAdminSession(app);
    const second = await createAdmin(app, { role: 'CONTENT_MODERATOR' });

    const list = await server().get('/api/v1/admin/accounts').set('Cookie', cookie).expect(200);
    const items = (list.body as { items: AdminAccountBody[] }).items;
    expect(items).toHaveLength(2);
    expect(new Set(items.map((item) => item.id))).toEqual(new Set([admin.id, second.id]));
    expect(list.text).not.toContain('"email"');
    expect(list.text).not.toContain('passwordHash');
    expect(list.text).not.toContain(second.email);
  });

  it('角色与启停变更分别写 ROLE_CHANGE / STATUS_CHANGE 审计；幂等不新增审计', async () => {
    const { admin, cookie } = await seedAdminSession(app);
    const target = await createAdmin(app, { role: 'CONTENT_MODERATOR' });

    const promoted = await patchAccount(cookie, target.id, { role: 'SUPER_ADMIN' }).expect(200);
    expect((promoted.body as AdminAccountBody).role).toBe('SUPER_ADMIN');

    const noop = await patchAccount(cookie, target.id, { role: 'SUPER_ADMIN' }).expect(200);
    expect((noop.body as AdminAccountBody).role).toBe('SUPER_ADMIN');
    expect(await prisma.adminAccountAuditLog.count({ where: { targetAdminId: target.id } })).toBe(1);

    const deactivated = await patchAccount(cookie, target.id, { isActive: false }).expect(200);
    expect((deactivated.body as AdminAccountBody).isActive).toBe(false);

    const audit = await prisma.adminAccountAuditLog.findMany({
      where: { targetAdminId: target.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({
      actorAdminId: admin.id,
      action: 'ROLE_CHANGE',
      fromRole: 'CONTENT_MODERATOR',
      toRole: 'SUPER_ADMIN',
      source: 'API',
    });
    expect(audit[1]).toMatchObject({
      action: 'STATUS_CHANGE',
      fromActive: true,
      toActive: false,
      source: 'API',
    });
  });

  it('不能停用或降级自己：403 且不写审计；同状态自提交是幂等 200', async () => {
    const { admin, cookie } = await seedAdminSession(app);
    await createAdmin(app); // 保证不是最后一名 SUPER_ADMIN，隔离 SELF 规则

    const selfDemote = await patchAccount(cookie, admin.id, { role: 'CONTENT_MODERATOR' }).expect(403);
    expect((selfDemote.body as ApiErrorBody).code).toBe('FORBIDDEN');
    const selfDeactivate = await patchAccount(cookie, admin.id, { isActive: false }).expect(403);
    expect((selfDeactivate.body as ApiErrorBody).code).toBe('FORBIDDEN');
    expect(await prisma.adminAccountAuditLog.count()).toBe(0);

    const selfNoop = await patchAccount(cookie, admin.id, { role: 'SUPER_ADMIN', isActive: true }).expect(200);
    expect((selfNoop.body as AdminAccountBody).id).toBe(admin.id);
    expect(await prisma.adminAccountAuditLog.count()).toBe(0);
  });

  it('两名 SUPER_ADMIN 并发互相降级只成功一个，始终保留至少一名启用 SUPER_ADMIN', async () => {
    const first = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    const second = await seedAdminSession(app, { role: 'SUPER_ADMIN' });

    // 先用独立事务占住活跃 SUPER_ADMIN 行锁，让两个请求都通过守卫后同时排队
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
          Prisma.sql`SELECT "id" FROM "admins" WHERE "role" = 'SUPER_ADMIN'::"AdminRole" AND "is_active" = true ORDER BY "id" FOR UPDATE`,
        );
        locked();
        await gate;
      },
      { timeout: 15_000 },
    );
    await lockAcquired;

    const racing = Promise.all([
      patchAccount(first.cookie, second.admin.id, { role: 'CONTENT_MODERATOR' }),
      patchAccount(second.cookie, first.admin.id, { role: 'CONTENT_MODERATOR' }),
    ]);
    await waitForUngrantedLocks(2);
    release();
    const [a, b] = await racing;
    await holding;

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const conflict = [a, b].find((response) => response.status === 409);
    expect((conflict?.body as ApiErrorBody).code).toBe('ROLE_CHANGE_CONFLICT');

    expect(await prisma.admin.count({ where: { role: 'SUPER_ADMIN', isActive: true } })).toBe(1);
    expect(await prisma.adminAccountAuditLog.count({ where: { action: 'ROLE_CHANGE' } })).toBe(1);
  });

  it('目标不存在 404、非法 UUID 404、非法角色 422', async () => {
    const { cookie } = await seedAdminSession(app);

    const missing = await patchAccount(cookie, randomUUID(), { role: 'CONTENT_MODERATOR' }).expect(404);
    expect((missing.body as ApiErrorBody).code).toBe('NOT_FOUND');

    await patchAccount(cookie, 'not-a-uuid', { role: 'CONTENT_MODERATOR' }).expect(404);

    const target = await createAdmin(app, { role: 'CONTENT_MODERATOR' });
    const invalid = await patchAccount(cookie, target.id, { role: 'ADMIN' }).expect(422);
    expect((invalid.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    const invalidActive = await patchAccount(cookie, target.id, { isActive: 'yes' }).expect(422);
    expect((invalidActive.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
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
});
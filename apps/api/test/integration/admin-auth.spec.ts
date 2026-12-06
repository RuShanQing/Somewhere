import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  ADMIN_COOKIE_NAME,
  closeTestApp,
  createAdmin,
  findAdminCookie,
  findSessionCookie,
  isClearingCookie,
  loginAsAdmin,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface ApiErrorBody {
  code: string;
  message: string;
}

interface AdminSessionBody {
  id: string;
  displayName: string;
  role: string;
}

describe('ADMIN-AUTH · 管理台独立认证域（真实 PostgreSQL）', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  it('登录成功：只下发 admin_token（HttpOnly+Lax），响应不含 email，不触碰 C 端会话', async () => {
    const registration = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload())
      .expect(201);
    const userCookie = sessionCookiePair(registration);

    const admin = await createAdmin(app, { displayName: '值班管理员', role: 'SUPER_ADMIN' });
    const login = await server()
      .post('/api/v1/admin/auth/login')
      .send({ email: `  ${admin.email.toUpperCase()} `, password: admin.password })
      .expect(200);

    const body = login.body as AdminSessionBody;
    expect(body).toEqual({ id: admin.id, displayName: '值班管理员', role: 'SUPER_ADMIN' });
    expect(login.text).not.toContain(admin.email);

    const setCookie = findAdminCookie(login);
    expect(setCookie).toBeDefined();
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(findSessionCookie(login)).toBeUndefined();

    // 管理员登录不吊销 C 端会话
    await server().get('/api/v1/auth/me').set('Cookie', userCookie).expect(200);
    const prisma = app.get(PrismaService);
    expect(await prisma.session.count({ where: { revokedAt: null } })).toBe(1);
  });

  it('错误密码、不存在账号与停用账号返回完全一致的 401，不下发 Cookie', async () => {
    const admin = await createAdmin(app);
    const inactive = await createAdmin(app, { isActive: false });

    const responses = await Promise.all([
      server()
        .post('/api/v1/admin/auth/login')
        .send({ email: admin.email, password: 'wrong-fictional-passphrase' }),
      server()
        .post('/api/v1/admin/auth/login')
        .send({ email: 'nobody@example.test', password: 'wrong-fictional-passphrase' }),
      server()
        .post('/api/v1/admin/auth/login')
        .send({ email: inactive.email, password: inactive.password }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(401);
      const body = response.body as ApiErrorBody;
      expect(body.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(body.message).toBe((responses[0]!.body as ApiErrorBody).message);
      expect(findAdminCookie(response)).toBeUndefined();
    }
  });

  it('C 端注册邮箱不能登录管理台；管理员邮箱不能登录 C 端', async () => {
    await server().post('/api/v1/auth/register').send(registerPayload()).expect(201);
    const admin = await createAdmin(app);

    const userOnAdmin = await server()
      .post('/api/v1/admin/auth/login')
      .send({ email: 'traveler@example.test', password: 'fictional-passphrase-1' })
      .expect(401);
    expect((userOnAdmin.body as ApiErrorBody).code).toBe('AUTH_INVALID_CREDENTIALS');

    const adminOnUser = await server()
      .post('/api/v1/auth/login')
      .send({ email: admin.email, password: admin.password })
      .expect(401);
    expect((adminOnUser.body as ApiErrorBody).code).toBe('AUTH_INVALID_CREDENTIALS');
  });

  it('/admin/auth/me 是唯一返回管理员本人 email 的接口', async () => {
    const { admin, cookie } = await seedAdminSession(app);
    const me = await server().get('/api/v1/admin/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body).toEqual({
      id: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      role: admin.role,
    });
  });

  it('退出清理 admin_token Cookie，C 端会话不受影响（管理台 JWT 无状态，吊销靠停用回查）', async () => {
    const registration = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload())
      .expect(201);
    const userCookie = sessionCookiePair(registration);
    const { cookie } = await seedAdminSession(app);

    const logout = await server()
      .post('/api/v1/admin/auth/logout')
      .set('Cookie', cookie)
      .expect(204);
    expect(isClearingCookie(findAdminCookie(logout))).toBe(true);

    await server().get('/api/v1/auth/me').set('Cookie', userCookie).expect(200);
  });

  it('跨域凭据互斥：admin_token 访问 C 端 401；user_token 值放进 admin_token 也 401', async () => {
    const registration = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload())
      .expect(201);
    const userCookie = sessionCookiePair(registration);
    const userToken = userCookie.split('=')[1] ?? '';
    const { cookie } = await seedAdminSession(app);

    for (const call of [
      () => server().get('/api/v1/auth/me').set('Cookie', cookie),
      () => server().get('/api/v1/postcards/inbox').set('Cookie', cookie),
      () => server().get('/api/v1/admin/auth/me').set('Cookie', userCookie),
      () => server().get('/api/v1/admin/accounts').set('Cookie', userCookie),
      () => server().get('/api/v1/admin/auth/me').set('Cookie', `${ADMIN_COOKIE_NAME}=${userToken}`),
    ]) {
      const response = await call();
      expect(response.status).toBe(401);
      expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    }
  });

  it('停用后已签发的管理台 JWT 在下一个请求即失效', async () => {
    const { admin, cookie } = await seedAdminSession(app);
    await server().get('/api/v1/admin/auth/me').set('Cookie', cookie).expect(200);

    const prisma = app.get(PrismaService);
    await prisma.admin.update({ where: { id: admin.id }, data: { isActive: false } });

    const me = await server().get('/api/v1/admin/auth/me').set('Cookie', cookie).expect(401);
    expect((me.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
  });

  it('管理台重复登录不互相吊销（无状态 JWT），两个 Cookie 都可用', async () => {
    const admin = await createAdmin(app);
    const first = await loginAsAdmin(app, admin);
    const second = await loginAsAdmin(app, admin);
    expect(first).not.toBe(second);
    await server().get('/api/v1/admin/auth/me').set('Cookie', first).expect(200);
    await server().get('/api/v1/admin/auth/me').set('Cookie', second).expect(200);
  });
});
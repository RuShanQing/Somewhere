import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { closeTestApp, startTestApp } from './helpers';

/**
 * ROLES-P0-02 · 四重物理隔离核心边界（RED 起点）。
 * 管理台认证与账号池端点必须存在并按独立认证域鉴权，而不是旧单表角色路由。
 */
describe('ROLES-P0-02 双认证域与管理员账号池', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it('POST /admin/auth/login 路由存在：错误凭据返回 401 而不是 404', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/admin/auth/login')
      .send({ email: 'nobody@example.test', password: 'fictional-passphrase-1' });
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('AUTH_INVALID_CREDENTIALS');
  });

  it('GET /admin/accounts 匿名访问返回 401 而不是 404', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/admin/accounts');
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('AUTH_REQUIRED');
  });

  it('GET /admin/auth/me 匿名访问返回 401 而不是 404', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/admin/auth/me');
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('AUTH_REQUIRED');
  });

  it('旧角色互转端点 PATCH /admin/users/:id/role 已移除（404）', async () => {
    const response = await request(app.getHttpServer())
      .patch('/api/v1/admin/users/0b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f/role')
      .send({ role: 'ADMIN' });
    expect(response.status).toBe(404);
  });
});
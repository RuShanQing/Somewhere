import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/app-config';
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
  cookie: string;
}

describe('MEM2-06 · 媒体前置策略没有开启真实上传（真实 HTTP 黑盒）', () => {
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

  async function register(): Promise<Account> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: `media.${randomUUID()}@example.test`, nickname: '媒体就绪' }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  it('AC-06 公开 HTTP 上不存在媒体上传或票据端点，会话也不能凭空造出接口', async () => {
    const account = await register();
    const paths = [
      '/api/v1/media/uploads',
      '/api/v1/memories/notebooks/media/tickets',
      '/api/v1/memories/personal/media',
    ];
    for (const path of paths) {
      const response = await server().get(path).set('Cookie', account.cookie);
      expect(response.status).toBe(404);
      expect(JSON.stringify(response.body)).not.toContain('objectKey');
    }
  });

  it('AC-03 既有书房对象级 ACL 没有因媒体策略放宽', async () => {
    const owner = await register();
    const partner = await register();
    const stranger = await register();
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const spaceId = (created.body as { id: string }).id;

    const denied = await server()
      .get(`/api/v1/memories/notebooks/spaces/${spaceId}`)
      .set('Cookie', stranger.cookie);
    expect(denied.status).toBe(404);
  });

  it('AC-05 真实测试进程里未批准配置保持 OPEN，不写死数值', () => {
    const config = loadConfig();
    expect(config.mediaRetentionDays).toBeNull();
    expect(config.mediaTicketTtlSeconds).toBeNull();
  });
});

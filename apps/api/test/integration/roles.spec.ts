import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
  cookie: string;
}

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

interface ApiErrorBody {
  code: string;
  message: string;
  details?: string[];
}

const VALID_BODY = '港口的风把晾衣绳吹得作响，我在这里写下这段城市日常。';
let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('ROLE · 前后台隔离与后台权限（真实 PostgreSQL）', () => {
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
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: `${prefix}旅人` }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      nickname: `${prefix}旅人`,
      cookie: sessionCookiePair(response),
    };
  }

  async function city(): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const first = (response.body as CityBody[])[0];
    if (!first) {
      throw new Error('城市目录为空');
    }
    return first;
  }

  async function setCity(account: Account, cityId: string): Promise<void> {
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({ cityId, receptionMode: 'OPEN' })
      .expect(200);
  }

  async function createPendingStory(author: Account, cityId: string): Promise<string> {
    const created = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({
        cityId,
        title: '潮汐表上的空白',
        body: VALID_BODY,
        topicTags: ['城市日常'],
      })
      .expect(201);
    const id = (created.body as { id: string }).id;
    await server().post(`/api/v1/stories/${id}/submit`).set('Cookie', author.cookie).expect(200);
    return id;
  }

  async function decideStory(
    adminCookie: string,
    storyId: string,
    action: 'APPROVE' | 'REJECT' | 'REMOVE',
  ): Promise<void> {
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', adminCookie)
      .send({ action })
      .expect(200);
  }

  async function makePublicStory(author: Account, adminCookie: string, cityId: string): Promise<string> {
    const id = await createPendingStory(author, cityId);
    await decideStory(adminCookie, id, 'APPROVE');
    return id;
  }

  async function report(reporter: Account, storyId: string): Promise<string> {
    const response = await server()
      .post('/api/v1/safety/reports')
      .set('Cookie', reporter.cookie)
      .send({ targetType: 'STORY', targetId: storyId, reason: 'HARASSMENT' })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  it('管理员角色枚举只有 SUPER_ADMIN 与 CONTENT_MODERATOR；users 表不再有 role 列', async () => {
    const rows = await prisma.$queryRaw<Array<{ label: string }>>(
      Prisma.sql`SELECT unnest(enum_range(NULL::"AdminRole"))::text AS label`,
    );
    expect(rows.map((row) => row.label).sort()).toEqual(['CONTENT_MODERATOR', 'SUPER_ADMIN']);

    const userColumns = await prisma.$queryRaw<Array<{ column_name: string }>>(
      Prisma.sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'users'`,
    );
    expect(userColumns.map((row) => row.column_name)).not.toContain('role');
  });

  it('注册仍不可自选角色，任何 role 字段都会被拒绝', async () => {
    for (const role of ['ADMIN', 'SUPER_ADMIN', 'MODERATOR']) {
      const response = await server()
        .post('/api/v1/auth/register')
        .send({
          ...registerPayload({ email: uniqueEmail('role-mass'), nickname: '提权尝试' }),
          role,
        })
        .expect(422);
      expect((response.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }
  });

  it('匿名的审核与举报接口仍全部 401', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    const calls = [
      () => server().get('/api/v1/moderation/queue'),
      () => server().post(`/api/v1/moderation/stories/${id}/decision`).send({ action: 'APPROVE' }),
      () => server().get('/api/v1/moderation/reports'),
      () => server().post(`/api/v1/moderation/reports/${id}/decision`).send({ action: 'DISMISS' }),
    ];
    for (const call of calls) {
      const response = await call();
      expect(response.status).toBe(401);
      expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    }
  });

  it('C 端凭据访问后台接口一律 401（不再是 403）', async () => {
    const user = await register('普通用户');
    const id = '00000000-0000-4000-8000-000000000000';
    const calls = [
      () => server().get('/api/v1/moderation/queue').set('Cookie', user.cookie),
      () =>
        server()
          .post(`/api/v1/moderation/stories/${id}/decision`)
          .set('Cookie', user.cookie)
          .send({ action: 'APPROVE' }),
      () => server().get('/api/v1/moderation/reports').set('Cookie', user.cookie),
      () =>
        server()
          .post(`/api/v1/moderation/reports/${id}/decision`)
          .set('Cookie', user.cookie)
          .send({ action: 'DISMISS' }),
      () => server().get('/api/v1/admin/users').set('Cookie', user.cookie),
      () => server().get('/api/v1/admin/accounts').set('Cookie', user.cookie),
    ];
    for (const call of calls) {
      const response = await call();
      expect(response.status).toBe(401);
      expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    }
  });

  it('两种管理员都可读审核与举报队列', async () => {
    const superAdmin = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    const moderator = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });

    for (const { cookie } of [superAdmin, moderator]) {
      const queue = await server().get('/api/v1/moderation/queue').set('Cookie', cookie).expect(200);
      expect(queue.body).toHaveProperty('items');
      const reports = await server()
        .get('/api/v1/moderation/reports')
        .set('Cookie', cookie)
        .expect(200);
      expect(reports.body).toHaveProperty('items');
    }
  });

  it('管理员通过故事并写入审计（moderator 为 admins 池 ID），公开入口随即可见', async () => {
    const author = await register('故事作者');
    const { admin, cookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await server().get(`/api/v1/stories/${storyId}`).expect(404);

    await decideStory(cookie, storyId, 'APPROVE');

    await server().get(`/api/v1/stories/${storyId}`).expect(200);
    const actions = await prisma.storyReviewAction.findMany({ where: { storyId } });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.action).toBe('APPROVE');
    expect(actions[0]?.moderatorId).toBe(admin.id);
  });

  it('故事作者无法用自己的 C 端凭据自审：401 且不写审计', async () => {
    const author = await register('自审的人');
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    const response = await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', author.cookie)
      .send({ action: 'APPROVE' })
      .expect(401);
    expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    expect(await prisma.storyReviewAction.count({ where: { storyId } })).toBe(0);
    await server().get(`/api/v1/stories/${storyId}`).expect(404);
  });

  it('管理员处理举报：DISMISS 保留故事，REMOVE_STORY 下架并写 ADMIN 来源审计', async () => {
    const author = await register('被举报作者');
    const reporter = await register('举报人');
    const { admin, cookie } = await seedAdminSession(app);
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await makePublicStory(author, cookie, cityBody.id);
    const firstReport = await report(reporter, storyId);
    await server()
      .post(`/api/v1/moderation/reports/${firstReport}/decision`)
      .set('Cookie', cookie)
      .send({ action: 'DISMISS' })
      .expect(200);
    await server().get(`/api/v1/stories/${storyId}`).expect(200);

    const secondReport = await report(reporter, storyId);
    await server()
      .post(`/api/v1/moderation/reports/${secondReport}/decision`)
      .set('Cookie', cookie)
      .send({ action: 'REMOVE_STORY' })
      .expect(200);

    await server().get(`/api/v1/stories/${storyId}`).expect(404);
    const storyRow = await prisma.story.findUniqueOrThrow({ where: { id: storyId } });
    expect(storyRow.removedBy).toBe('ADMIN');
    const removed = await prisma.storyReviewAction.findMany({
      where: { storyId, action: 'REMOVE' },
    });
    expect(removed).toHaveLength(1);
    expect(removed[0]?.moderatorId).toBe(admin.id);

    const reportRow = await prisma.report.findUniqueOrThrow({ where: { id: secondReport } });
    expect(reportRow.status).toBe('ACTIONED');
    expect(reportRow.resolvedById).toBe(admin.id);
  });

  it('举报目标作者无法用自己的 C 端凭据处理举报：401，举报保持 OPEN', async () => {
    const author = await register('被举报作者');
    const reporter = await register('举报人');
    const { cookie } = await seedAdminSession(app);
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await makePublicStory(author, cookie, cityBody.id);
    const reportId = await report(reporter, storyId);

    const response = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', author.cookie)
      .send({ action: 'DISMISS' })
      .expect(401);
    expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    const row = await prisma.report.findUniqueOrThrow({ where: { id: reportId } });
    expect(row.status).toBe('OPEN');
    await server().get(`/api/v1/stories/${storyId}`).expect(200);
  });

  it('管理台凭据不获得任何 C 端私人内容能力（一律 401）', async () => {
    const owner = await register('记忆主人');
    const { cookie } = await seedAdminSession(app);

    const created = await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', owner.cookie)
      .send({ title: '只给一个人看', body: '这段记忆不属于后台职责。' })
      .expect(201);
    const memoryId = (created.body as { id: string }).id;

    for (const call of [
      () => server().get('/api/v1/memories/personal').set('Cookie', cookie),
      () =>
        server()
          .patch(`/api/v1/memories/personal/${memoryId}`)
          .set('Cookie', cookie)
          .send({ title: '试图修改' }),
      () => server().delete(`/api/v1/memories/personal/${memoryId}`).set('Cookie', cookie),
      () => server().get('/api/v1/auth/me').set('Cookie', cookie),
    ]) {
      const response = await call();
      expect(response.status).toBe(401);
      expect((response.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    }
  });

  it('角色变更与停用在下一个请求立即生效，无需重新登录', async () => {
    const superA = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    const superB = await seedAdminSession(app, { role: 'SUPER_ADMIN' });

    await server().get('/api/v1/admin/accounts').set('Cookie', superB.cookie).expect(200);
    await server()
      .patch(`/api/v1/admin/accounts/${superB.admin.id}`)
      .set('Cookie', superA.cookie)
      .send({ role: 'CONTENT_MODERATOR' })
      .expect(200);

    // 降级立即生效：账号池 403，但审核队列仍可访问
    const accounts = await server()
      .get('/api/v1/admin/accounts')
      .set('Cookie', superB.cookie)
      .expect(403);
    expect((accounts.body as ApiErrorBody).code).toBe('FORBIDDEN');
    await server().get('/api/v1/moderation/queue').set('Cookie', superB.cookie).expect(200);

    await server()
      .patch(`/api/v1/admin/accounts/${superB.admin.id}`)
      .set('Cookie', superA.cookie)
      .send({ isActive: false })
      .expect(200);
    const deactivated = await server()
      .get('/api/v1/moderation/queue')
      .set('Cookie', superB.cookie)
      .expect(401);
    expect((deactivated.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
  });
});
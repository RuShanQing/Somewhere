import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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

describe('ROLE · MODERATOR 最小切片（真实 PostgreSQL）', () => {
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
    reviewer: Account,
    storyId: string,
    action: 'APPROVE' | 'REJECT' | 'REMOVE',
  ): Promise<void> {
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', reviewer.cookie)
      .send({ action })
      .expect(200);
  }

  async function makePublicStory(author: Account, reviewer: Account, cityId: string): Promise<string> {
    const id = await createPendingStory(author, cityId);
    await decideStory(reviewer, id, 'APPROVE');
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

  it('数据库角色枚举与代码常量一致，且不包含 GUEST', async () => {
    const rows = await prisma.$queryRaw<Array<{ label: string }>>(
      Prisma.sql`SELECT unnest(enum_range(NULL::"UserRole"))::text AS label`,
    );
    const labels = rows.map((row) => row.label).sort();
    expect(labels).toEqual(['ADMIN', 'MODERATOR', 'USER']);
    expect(labels).not.toContain('GUEST');
  });

  it('注册仍不可自选角色，MODERATOR 也会被拒绝', async () => {
    for (const role of ['ADMIN', 'MODERATOR']) {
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

  it('USER 访问 4 个后台接口均为 403', async () => {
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
    ];
    for (const call of calls) {
      const response = await call();
      expect(response.status).toBe(403);
      expect((response.body as ApiErrorBody).code).toBe('FORBIDDEN');
    }
  });

  it('MODERATOR 可读审核与举报队列，ADMIN 仍可读', async () => {
    const moderator = await register('审核员');
    const admin = await register('管理员');
    await promoteToRole(app, moderator.id, 'MODERATOR');
    await promoteToRole(app, admin.id, 'ADMIN');

    for (const account of [moderator, admin]) {
      const queue = await server()
        .get('/api/v1/moderation/queue')
        .set('Cookie', account.cookie)
        .expect(200);
      expect(queue.body).toHaveProperty('items');

      const reports = await server()
        .get('/api/v1/moderation/reports')
        .set('Cookie', account.cookie)
        .expect(200);
      expect(reports.body).toHaveProperty('items');
    }
  });

  it('MODERATOR 可通过故事并写入审计，公开入口随即可见', async () => {
    const author = await register('故事作者');
    const moderator = await register('审核员');
    const cityBody = await city();
    await setCity(author, cityBody.id);
    await promoteToRole(app, moderator.id, 'MODERATOR');

    const storyId = await createPendingStory(author, cityBody.id);
    await server().get(`/api/v1/stories/${storyId}`).expect(404);

    await decideStory(moderator, storyId, 'APPROVE');

    await server().get(`/api/v1/stories/${storyId}`).expect(200);
    const actions = await prisma.storyReviewAction.findMany({ where: { storyId } });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.action).toBe('APPROVE');
    expect(actions[0]?.moderatorId).toBe(moderator.id);
  });

  it('MODERATOR 审核自己的故事 403 且不写审计', async () => {
    const moderator = await register('自审的人');
    const cityBody = await city();
    await setCity(moderator, cityBody.id);
    await promoteToRole(app, moderator.id, 'MODERATOR');

    const storyId = await createPendingStory(moderator, cityBody.id);
    const response = await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'APPROVE' })
      .expect(403);
    expect((response.body as ApiErrorBody).code).toBe('FORBIDDEN');

    expect(await prisma.storyReviewAction.count({ where: { storyId } })).toBe(0);
    await server().get(`/api/v1/stories/${storyId}`).expect(404);
  });

  it('MODERATOR 处理举报：DISMISS 保留故事，REMOVE_STORY 下架并写审计', async () => {
    const author = await register('被举报作者');
    const reporter = await register('举报人');
    const moderator = await register('审核员');
    const cityBody = await city();
    await setCity(author, cityBody.id);
    await promoteToRole(app, moderator.id, 'MODERATOR');

    const storyId = await makePublicStory(author, moderator, cityBody.id);
    const firstReport = await report(reporter, storyId);
    await server()
      .post(`/api/v1/moderation/reports/${firstReport}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'DISMISS' })
      .expect(200);
    await server().get(`/api/v1/stories/${storyId}`).expect(200);

    const secondReport = await report(reporter, storyId);
    await server()
      .post(`/api/v1/moderation/reports/${secondReport}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'REMOVE_STORY' })
      .expect(200);

    await server().get(`/api/v1/stories/${storyId}`).expect(404);
    const removed = await prisma.storyReviewAction.findMany({
      where: { storyId, action: 'REMOVE' },
    });
    expect(removed).toHaveLength(1);
    expect(removed[0]?.moderatorId).toBe(moderator.id);

    const reportRow = await prisma.report.findUniqueOrThrow({ where: { id: secondReport } });
    expect(reportRow.status).toBe('ACTIONED');
    expect(reportRow.resolvedById).toBe(moderator.id);
  });

  it('MODERATOR 不能处理针对自己故事的举报', async () => {
    const moderator = await register('自举报的人');
    const admin = await register('管理员');
    const reporter = await register('举报人');
    const cityBody = await city();
    await setCity(moderator, cityBody.id);
    await promoteToRole(app, moderator.id, 'MODERATOR');
    await promoteToRole(app, admin.id, 'ADMIN');

    const storyId = await makePublicStory(moderator, admin, cityBody.id);
    const reportId = await report(reporter, storyId);

    const response = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'DISMISS' })
      .expect(403);
    expect((response.body as ApiErrorBody).code).toBe('FORBIDDEN');

    const row = await prisma.report.findUniqueOrThrow({ where: { id: reportId } });
    expect(row.status).toBe('OPEN');
    await server().get(`/api/v1/stories/${storyId}`).expect(200);
  });

  it('MODERATOR 不获得他人私人内容的读取权', async () => {
    const owner = await register('记忆主人');
    const moderator = await register('审核员');
    await promoteToRole(app, moderator.id, 'MODERATOR');

    const created = await server()
      .post('/api/v1/memories/personal')
      .set('Cookie', owner.cookie)
      .send({ title: '只给一个人看', body: '这段记忆不属于审核职责。' })
      .expect(201);
    const memoryId = (created.body as { id: string }).id;

    const moderatorList = await server()
      .get('/api/v1/memories/personal')
      .set('Cookie', moderator.cookie)
      .expect(200);
    expect((moderatorList.body as { items: unknown[] }).items).toHaveLength(0);

    await server()
      .patch(`/api/v1/memories/personal/${memoryId}`)
      .set('Cookie', moderator.cookie)
      .send({ title: '试图修改' })
      .expect(404);
    await server()
      .delete(`/api/v1/memories/personal/${memoryId}`)
      .set('Cookie', moderator.cookie)
      .expect(404);
  });

  it('角色变更在下一次请求立即生效，无需重新登录', async () => {
    const account = await register('新审核员');
    const before = await server()
      .get('/api/v1/auth/me')
      .set('Cookie', account.cookie)
      .expect(200);
    expect((before.body as { role: string }).role).toBe('USER');
    await server().get('/api/v1/moderation/queue').set('Cookie', account.cookie).expect(403);

    await promoteToRole(app, account.id, 'MODERATOR');

    const after = await server()
      .get('/api/v1/auth/me')
      .set('Cookie', account.cookie)
      .expect(200);
    expect((after.body as { role: string }).role).toBe('MODERATOR');
    await server().get('/api/v1/moderation/queue').set('Cookie', account.cookie).expect(200);
  });
});

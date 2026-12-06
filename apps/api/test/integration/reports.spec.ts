import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

interface Account {
  id: string;
  nickname: string;
  email: string;
  cookie: string;
}

interface ApiErrorBody {
  code: string;
  message: string;
  requestId: string;
  details?: string[];
}

interface StoryBody {
  id: string;
  title: string;
  reviewStatus: string;
  publishedAt: string | null;
}

interface ReportBody {
  id: string;
  status: string;
  reason: string;
  details: string | null;
  createdAt: string;
  reporter: { id: string; nickname: string };
  target: {
    type: string;
    story: {
      id: string;
      title: string;
      body: string;
      topicTags: string[];
    } | null;
  };
}

interface ReportDecisionBody {
  id: string;
  status: string;
  resolvedAt: string;
}

const VALID_BODY = '雨落在旧书店的玻璃上，店里的人都没有说话，只有翻页的声音。';

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('SAFETY · 公开故事举报、队列与裁决（真实 PostgreSQL）', () => {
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

  /** 裁决员是独立 admins 账号（无 C 端身份），只持有 admin_token。 */
  async function makeAdmin(): Promise<Account> {
    const { admin, cookie } = await seedAdminSession(app);
    return { id: admin.id, nickname: admin.displayName, email: admin.email, cookie };
  }

  async function cityAt(index: number): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as CityBody[])[index];
    if (!city) {
      throw new Error(`城市目录不足 ${index + 1} 条`);
    }
    return city;
  }

  async function createStory(
    author: Account,
    input: { cityId: string; title?: string; body?: string; topicTags?: string[] },
  ): Promise<StoryBody> {
    const response = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({
        cityId: input.cityId,
        title: input.title ?? `雨夜书店 ${Date.now()}`,
        body: input.body ?? VALID_BODY,
        topicTags: input.topicTags ?? ['城市日常'],
      })
      .expect(201);
    return response.body as StoryBody;
  }

  async function submitStory(author: Account, id: string): Promise<void> {
    await server()
      .post(`/api/v1/stories/${id}/submit`)
      .set('Cookie', author.cookie)
      .expect(200);
  }

  async function decideStory(
    admin: Account,
    id: string,
    action: 'APPROVE' | 'REMOVE',
  ): Promise<void> {
    await server()
      .post(`/api/v1/moderation/stories/${id}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action, ...(action === 'REMOVE' ? { reasonCode: 'HARASSMENT' } : {}) })
      .expect(200);
  }

  async function publishStory(author: Account, reviewer: Account): Promise<string> {
    const city = await cityAt(0);
    const story = await createStory(author, { cityId: city.id });
    await submitStory(author, story.id);
    await decideStory(reviewer, story.id, 'APPROVE');
    return story.id;
  }

  function report(
    account: Account,
    targetId: string,
    input: { reason?: string; details?: string; targetType?: string } = {},
  ) {
    return server()
      .post('/api/v1/safety/reports')
      .set('Cookie', account.cookie)
      .send({
        targetType: input.targetType ?? 'STORY',
        targetId,
        reason: input.reason ?? 'HARASSMENT',
        ...(input.details === undefined ? {} : { details: input.details }),
      });
  }

  async function queue(
    admin: Account,
    query = '',
  ): Promise<{ items: ReportBody[]; limit: number; offset: number }> {
    const response = await server()
      .get(`/api/v1/moderation/reports${query}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    return response.body as { items: ReportBody[]; limit: number; offset: number };
  }

  async function decideReport(
    admin: Account,
    id: string,
    action: 'DISMISS' | 'REMOVE_STORY',
  ): Promise<ReportDecisionBody> {
    const response = await server()
      .post(`/api/v1/moderation/reports/${id}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action })
      .expect(200);
    return response.body as ReportDecisionBody;
  }

  it('AC-01 匿名 401；举报公开故事 201；故事仍然公开；响应无隐私字段', async () => {
    const author = await register('举报作者');
    const reporter = await register('举报人');
    const admin = await makeAdmin();
    const storyId = await publishStory(author, admin);

    await server()
      .post('/api/v1/safety/reports')
      .send({ targetType: 'STORY', targetId: storyId, reason: 'HARASSMENT' })
      .expect(401);

    const response = await report(reporter, storyId, {
      reason: 'HARASSMENT',
      details: '  这段故事包含针对他人的攻击  ',
    }).expect(201);
    const body = response.body as { id: string; status: string; createdAt: string };
    expect(body.status).toBe('OPEN');
    expect(Object.keys(body).sort()).toEqual(['createdAt', 'id', 'status']);
    expect(JSON.stringify(body)).not.toMatch(/"email"|authorId|centroidLat|password|session/i);

    const row = await prisma.report.findUniqueOrThrow({ where: { id: body.id } });
    expect(row.reporterId).toBe(reporter.id);
    expect(row.targetType).toBe('STORY');
    expect(row.targetId).toBe(storyId);
    expect(row.details).toBe('这段故事包含针对他人的攻击');
    expect(row.openKey).not.toBeNull();

    await server().get(`/api/v1/stories/${storyId}`).expect(200);
    const publicList = await server().get('/api/v1/stories').expect(200);
    expect(
      (publicList.body as { items: Array<{ id: string }> }).items.some(
        (item) => item.id === storyId,
      ),
    ).toBe(true);
  });

  it('AC-01 自举报 422；未公开故事 404；非法目标/原因/说明 422', async () => {
    const author = await register('自举报作者');
    const admin = await makeAdmin();
    const storyId = await publishStory(author, admin);

    const city = await cityAt(0);
    const draft = await createStory(author, { cityId: city.id, title: '尚未公开的草稿' });

    const self = await report(author, storyId).expect(422);
    expect((self.body as ApiErrorBody).details).toContain('targetId:self');

    await report(author, draft.id).expect(404);

    const invalidTarget = await report(author, storyId, { targetType: 'USER' }).expect(422);
    expect((invalidTarget.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');

    await report(author, storyId, { reason: 'NOT_A_REASON' }).expect(422);
    await report(author, storyId, { details: 'a'.repeat(501) }).expect(422);
    await report(author, storyId, { details: '   ' }).expect(422);
  });

  it('AC-01 同一举报人重复 OPEN 409；驳回后可再次举报；不同举报人可分别举报', async () => {
    const author = await register('重复举报作者');
    const reporter = await register('重复举报人');
    const secondReporter = await register('第二举报人');
    const admin = await makeAdmin();
    const storyId = await publishStory(author, admin);

    const first = await report(reporter, storyId).expect(201);
    const firstId = (first.body as { id: string }).id;
    const duplicate = await report(reporter, storyId).expect(409);
    expect((duplicate.body as ApiErrorBody).code).toBe('REPORT_ALREADY_OPEN');

    await report(secondReporter, storyId).expect(201);

    await decideReport(admin, firstId, 'DISMISS');
    await report(reporter, storyId).expect(201);
  });

  it('AC-01 每账号 24 小时最多 5 次举报，第 6 次 429', async () => {
    const author = await register('限额作者');
    const reporter = await register('限额举报人');
    const admin = await makeAdmin();
    const storyId = await publishStory(author, admin);

    for (let index = 0; index < 5; index += 1) {
      await prisma.report.create({
        data: {
          reporterId: reporter.id,
          targetType: 'STORY',
          targetId: randomUUID(),
          reason: 'OTHER',
          status: 'OPEN',
          openKey: `${reporter.id}:STORY:${randomUUID()}`,
        },
      });
    }

    const limited = await report(reporter, storyId).expect(429);
    expect((limited.body as ApiErrorBody).code).toBe('RATE_LIMITED');
  });

  it('AC-03 匿名与 C 端凭据均 401；管理员队列只返回公开内容与最小字段', async () => {
    const author = await register('队列作者');
    const reporter = await register('队列举报人');
    const normal = await register('队列普通用户');
    const admin = await makeAdmin();
    const storyId = await publishStory(author, admin);

    await server().post('/api/v1/safety/reports').send({}).expect(401);
    await server().get('/api/v1/moderation/reports').expect(401);
    const deniedQueue = await server()
      .get('/api/v1/moderation/reports')
      .set('Cookie', normal.cookie)
      .expect(401);
    expect((deniedQueue.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    const deniedDecision = await server()
      .post(`/api/v1/moderation/reports/${randomUUID()}/decision`)
      .set('Cookie', normal.cookie)
      .send({ action: 'DISMISS' })
      .expect(401);
    expect((deniedDecision.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    await report(reporter, storyId, {
      reason: 'PRIVACY',
      details: '疑似包含精确位置',
    }).expect(201);

    const result = await queue(admin);
    expect(result.items).toHaveLength(1);
    const item = result.items[0]!;
    expect(item.status).toBe('OPEN');
    expect(item.reason).toBe('PRIVACY');
    expect(item.details).toBe('疑似包含精确位置');
    expect(item.reporter).toEqual({ id: reporter.id, nickname: reporter.nickname });
    expect(item.target.type).toBe('STORY');
    expect(item.target.story?.id).toBe(storyId);
    expect(item.target.story?.body).toContain('旧书店');
    expect(item.target.story?.topicTags).toContain('城市日常');

    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(/"email"|authorId|centroidLat|centroidLon|password|session/i);
  });

  it('AC-03 队列支持 OPEN/ALL 与分页；故事撤回后 story=null', async () => {
    const author = await register('撤回作者');
    const reporter = await register('撤回举报人');
    const admin = await makeAdmin();
    const storyId = await publishStory(author, admin);
    const reportResponse = await report(reporter, storyId).expect(201);
    const reportId = (reportResponse.body as { id: string }).id;

    await server()
      .post(`/api/v1/stories/${storyId}/withdraw`)
      .set('Cookie', author.cookie)
      .expect(200);

    const openQueue = await queue(admin, '?status=OPEN');
    expect(openQueue.items[0]?.target.story).toBeNull();

    await decideReport(admin, reportId, 'DISMISS');
    expect((await queue(admin, '?status=OPEN')).items).toHaveLength(0);
    const all = await queue(admin, '?status=ALL&limit=1&offset=0');
    expect(all.items).toHaveLength(1);
    expect(all.items[0]?.status).toBe('DISMISSED');

    await server()
      .get('/api/v1/moderation/reports?status=NOT_A_STATUS')
      .set('Cookie', admin.cookie)
      .expect(422);
  });

  it('AC-04 驳回举报不改变故事；下架后故事站与地图同时消失并写审计', async () => {
    const author = await register('裁决作者');
    const reporter = await register('裁决举报人');
    const admin = await makeAdmin();
    const storyId = await publishStory(author, admin);

    const dismissed = await report(reporter, storyId).expect(201);
    const dismissedBody = await decideReport(
      admin,
      (dismissed.body as { id: string }).id,
      'DISMISS',
    );
    expect(dismissedBody.status).toBe('DISMISSED');
    await server().get(`/api/v1/stories/${storyId}`).expect(200);

    const removedReport = await report(reporter, storyId).expect(201);
    const removedBody = await decideReport(
      admin,
      (removedReport.body as { id: string }).id,
      'REMOVE_STORY',
    );
    expect(removedBody.status).toBe('ACTIONED');

    await server().get(`/api/v1/stories/${storyId}`).expect(404);
    const publicList = await server().get('/api/v1/stories').expect(200);
    expect(
      (publicList.body as { items: Array<{ id: string }> }).items.some(
        (item) => item.id === storyId,
      ),
    ).toBe(false);

    const city = await cityAt(0);
    const discovery = await server().get('/api/v1/discovery/cities').expect(200);
    expect(
      (discovery.body as { items: Array<{ city: { id: string } }> }).items.some(
        (item) => item.city.id === city.id,
      ),
    ).toBe(false);

    const actions = await prisma.storyReviewAction.count({
      where: { storyId, action: 'REMOVE' },
    });
    expect(actions).toBe(1);

    const duplicate = await server()
      .post(`/api/v1/moderation/reports/${(removedReport.body as { id: string }).id}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action: 'DISMISS' })
      .expect(409);
    expect((duplicate.body as ApiErrorBody).code).toBe('REPORT_STATE_CONFLICT');
  });

  it('AC-04 故事作者的 C 端凭据无裁决权（401）；独立管理员可处理举报', async () => {
    const author = await register('故事作者');
    const reviewerAdmin = await makeAdmin();
    const reporter = await register('冲突举报人');
    const storyId = await publishStory(author, reviewerAdmin);

    const created = await report(reporter, storyId).expect(201);
    const reportId = (created.body as { id: string }).id;

    // 管理员没有 C 端账号，不可能举报自己的故事；
    // 保留回归意图：故事作者本人的 user_token 访问裁决接口一律 401。
    const selfDismiss = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', author.cookie)
      .send({ action: 'DISMISS' })
      .expect(401);
    expect((selfDismiss.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    const selfRemove = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', author.cookie)
      .send({ action: 'REMOVE_STORY' })
      .expect(401);
    expect((selfRemove.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    await decideReport(reviewerAdmin, reportId, 'DISMISS');
  });

  it('AC-04 故事已不可见时只允许驳回；REMOVE_STORY 返回 409', async () => {
    const author = await register('不可见作者');
    const reporter = await register('不可见举报人');
    const admin = await makeAdmin();
    const storyId = await publishStory(author, admin);

    const created = await report(reporter, storyId).expect(201);
    const reportId = (created.body as { id: string }).id;
    await decideStory(admin, storyId, 'REMOVE');

    const removal = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action: 'REMOVE_STORY' })
      .expect(409);
    expect((removal.body as ApiErrorBody).code).toBe('STORY_STATE_CONFLICT');

    await decideReport(admin, reportId, 'DISMISS');
  });

  it('AC-05 数据库拒绝空白说明、重复 open key 与非法状态组合', async () => {
    const reporter = await register('约束举报人');

    await expect(
      prisma.$executeRawUnsafe(
        'INSERT INTO "reports" ("id", "reporter_id", "target_type", "target_id", "reason", "details", "open_key") VALUES ($1::uuid, $2::uuid, \'STORY\', $3::uuid, \'OTHER\', \'   \', $4)',
        randomUUID(),
        reporter.id,
        randomUUID(),
        `${reporter.id}:STORY:${randomUUID()}`,
      ),
    ).rejects.toThrow();

    const targetId = randomUUID();
    const openKey = `${reporter.id}:STORY:${targetId}`;
    await prisma.report.create({
      data: {
        reporterId: reporter.id,
        targetType: 'STORY',
        targetId,
        reason: 'OTHER',
        status: 'OPEN',
        openKey,
      },
    });

    await expect(
      prisma.report.create({
        data: {
          reporterId: reporter.id,
          targetType: 'STORY',
          targetId,
          reason: 'OTHER',
          status: 'OPEN',
          openKey,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.$executeRawUnsafe(
        'INSERT INTO "reports" ("id", "reporter_id", "target_type", "target_id", "reason", "status", "open_key") VALUES ($1::uuid, $2::uuid, \'STORY\', $3::uuid, \'OTHER\', \'DISMISSED\', NULL)',
        randomUUID(),
        reporter.id,
        randomUUID(),
      ),
    ).rejects.toThrow();
  });
});

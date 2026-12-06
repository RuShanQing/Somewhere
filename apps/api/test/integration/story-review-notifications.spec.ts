import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NotificationService } from '../../src/modules/notification/notification.service';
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

const STORY_TITLE = '潮汐表上的空白';
const STORY_BODY = '港口的风把晾衣绳吹得作响，我在这里写下这段城市日常。';
let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('NOTICE · 审核结论通知（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notifications: NotificationService;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationService);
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
    const nickname = `${prefix}旅人`;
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

  /** 审核员是独立 admins 账号（无 C 端身份），只持有 admin_token。 */
  async function makeModerator(): Promise<Account> {
    const { admin, cookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    return { id: admin.id, nickname: admin.displayName, cookie };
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
        title: STORY_TITLE,
        body: STORY_BODY,
        topicTags: ['城市日常'],
      })
      .expect(201);
    const id = (created.body as { id: string }).id;
    await server().post(`/api/v1/stories/${id}/submit`).set('Cookie', author.cookie).expect(200);
    return id;
  }

  async function decideStory(
    moderator: Account,
    storyId: string,
    action: 'APPROVE' | 'REJECT' | 'REMOVE',
  ): Promise<void> {
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', moderator.cookie)
      .send(action === 'APPROVE' ? { action } : { action, reasonCode: 'OTHER' })
      .expect(200);
  }

  async function listNotifications(account: Account): Promise<NotificationListBody> {
    const response = await server()
      .get('/api/v1/notifications?limit=20')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as NotificationListBody;
  }

  async function reviewAction(storyId: string) {
    return prisma.storyReviewAction.findFirstOrThrow({
      where: { storyId },
      orderBy: { createdAt: 'desc' },
    });
  }

  it('APPROVE 后作者立即收到一条通知，审核员与第三人没有', async () => {
    const author = await register('故事作者');
    const moderator = await makeModerator();
    const other = await register('路人');
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await decideStory(moderator, storyId, 'APPROVE');

    const list = await listNotifications(author);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      kind: 'STORY_REVIEW_DECIDED',
      target: { type: 'STORY', id: storyId },
      dismissedAt: null,
    });
    expect(list.unreadCount).toBe(1);

    const action = await reviewAction(storyId);
    expect(list.items[0]?.createdAt).toBe(action.createdAt.toISOString());

    // 审核员没有 C 端账号，通知接口只认 user_token，admin_token 一律 401
    const moderatorDenied = await server()
      .get('/api/v1/notifications')
      .set('Cookie', moderator.cookie)
      .expect(401);
    expect((moderatorDenied.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    expect((await listNotifications(other)).items).toHaveLength(0);
  });

  it('REJECT 也通知，且不泄露标题、正文、原因或审核员', async () => {
    const author = await register('被驳回作者');
    const moderator = await makeModerator();
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await decideStory(moderator, storyId, 'REJECT');

    const response = await server()
      .get('/api/v1/notifications')
      .set('Cookie', author.cookie)
      .expect(200);
    const text = JSON.stringify(response.body);
    expect((response.body as NotificationListBody).items).toHaveLength(1);
    expect(text).not.toContain(STORY_TITLE);
    expect(text).not.toContain(STORY_BODY);
    expect(text).not.toContain('OTHER');
    expect(text).not.toContain(moderator.id);
    expect(text).not.toContain('email');
  });

  it('举报触发的 REMOVE 同样生成审核结论通知', async () => {
    const author = await register('被举报作者');
    const moderator = await makeModerator();
    const reporter = await register('举报人');
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await decideStory(moderator, storyId, 'APPROVE');
    expect((await listNotifications(author)).items).toHaveLength(1);

    const report = await server()
      .post('/api/v1/safety/reports')
      .set('Cookie', reporter.cookie)
      .send({ targetType: 'STORY', targetId: storyId, reason: 'HARASSMENT' })
      .expect(201);
    const reportId = (report.body as { id: string }).id;

    await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'REMOVE_STORY' })
      .expect(200);

    const list = await listNotifications(author);
    expect(list.items).toHaveLength(2);
    expect(list.items.every((item) => item.kind === 'STORY_REVIEW_DECIDED')).toBe(true);
    expect(list.items[0]?.target.id).toBe(storyId);
    expect(list.unreadCount).toBe(2);
  });

  it('作者本人撤回不产生通知', async () => {
    const author = await register('撤回作者');
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await server().post(`/api/v1/stories/${storyId}/withdraw`).set('Cookie', author.cookie).expect(200);

    expect((await listNotifications(author)).items).toHaveLength(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('通知丢失后可在 7 天内由同步补齐，重复同步不重复', async () => {
    const author = await register('补发作者');
    const moderator = await makeModerator();
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await decideStory(moderator, storyId, 'APPROVE');
    await prisma.notification.deleteMany({ where: { userId: author.id } });

    const now = new Date();
    expect(await notifications.syncStoryReviewDecisions(now)).toBe(1);
    expect(await notifications.syncStoryReviewDecisions(now)).toBe(0);
    expect(await prisma.notification.count({ where: { userId: author.id } })).toBe(1);
  });

  it('超过 7 天的审核动作不再补发', async () => {
    const author = await register('过期作者');
    const moderator = await makeModerator();
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await decideStory(moderator, storyId, 'APPROVE');
    await prisma.notification.deleteMany({ where: { userId: author.id } });

    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await prisma.storyReviewAction.updateMany({ where: { storyId }, data: { createdAt: old } });

    expect(await notifications.syncStoryReviewDecisions(new Date())).toBe(0);
    expect(await prisma.notification.count({ where: { userId: author.id } })).toBe(0);
  });

  it('他人不能读取或标记作者的通知', async () => {
    const author = await register('通知作者');
    const moderator = await makeModerator();
    const other = await register('其他人');
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await decideStory(moderator, storyId, 'APPROVE');

    const list = await listNotifications(author);
    const notificationId = list.items[0]?.id;
    expect(notificationId).toBeTruthy();

    expect((await listNotifications(other)).items).toHaveLength(0);
    const response = await server()
      .post(`/api/v1/notifications/${notificationId}/dismiss`)
      .set('Cookie', other.cookie)
      .expect(404);
    expect((response.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    const stillUnread = await listNotifications(author);
    expect(stillUnread.unreadCount).toBe(1);
  });

  it('通知写入失败不影响审核结果', async () => {
    const author = await register('失败隔离作者');
    const moderator = await makeModerator();
    const cityBody = await city();
    await setCity(author, cityBody.id);

    const storyId = await createPendingStory(author, cityBody.id);
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "notifications" ADD CONSTRAINT "notifications_test_block" CHECK (false) NOT VALID',
    );
    try {
      await decideStory(moderator, storyId, 'APPROVE');
      const story = await prisma.story.findUniqueOrThrow({ where: { id: storyId } });
      expect(story.reviewStatus).toBe('APPROVED');
      expect(await prisma.storyReviewAction.count({ where: { storyId } })).toBe(1);
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "notifications" DROP CONSTRAINT IF EXISTS "notifications_test_block"',
      );
    }
  });
});

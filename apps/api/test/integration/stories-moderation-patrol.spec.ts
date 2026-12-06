import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestApp, ensureCitiesSeeded, resetDatabase, startTestApp } from './helpers';
import {
  createStoryFixtures,
  type ApiErrorBody,
  type OwnStoryBody,
  type PublishedPatrolBody,
} from './story-fixtures';

describe('STORY-PATROL · A-02 已发布巡检、原因码回显与严格日期校验（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let f: ReturnType<typeof createStoryFixtures>;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    f = createStoryFixtures(app);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  it('A-02 已发布巡检：鉴权隔离、城市/时间筛选、分页与 privacyFlags 脱敏', async () => {
    const author = await f.register('巡检作者');
    const admin = await f.makeAdmin();
    const cityA = await f.cityAt(9);
    const cityB = await f.cityAt(10);
    const older = await f.publish(author, admin, { cityId: cityA.id, title: '较早公开的故事' });
    const newer = await f.publish(author, admin, { cityId: cityB.id, title: '较新公开的故事' });
    const draft = await f.createStory(author, { cityId: cityA.id, title: '巡检不可见草稿' });
    await f.prisma.story.update({ where: { id: older.id }, data: { publishedAt: new Date('2026-12-01T00:00:00.000Z') } });
    await f.prisma.story.update({ where: { id: newer.id }, data: { publishedAt: new Date('2026-12-05T00:00:00.000Z') } });
    // 混入非字符串/重复项：输出必须脱敏为去重字符串数组
    await f.prisma.$executeRaw`
      UPDATE stories SET privacy_flags = ${JSON.stringify(['CONTACT_INFO', 42, null, 'CONTACT_INFO', { raw: '原文' }])}::jsonb
      WHERE id = ${older.id}::uuid`;

    await f.server().get('/api/v1/moderation/stories/published').expect(401);
    await f.server().get('/api/v1/moderation/stories/published').set('Cookie', author.cookie).expect(401);

    const response = await f.server()
      .get('/api/v1/moderation/stories/published')
      .set('Cookie', admin.cookie)
      .expect(200);
    const body = response.body as PublishedPatrolBody;
    expect(body.items.map((item) => item.id)).toEqual([newer.id, older.id]);
    expect(body.items.map((item) => item.id)).not.toContain(draft.id);
    expect(body.items.find((item) => item.id === older.id)?.privacyFlags).toEqual(['CONTACT_INFO']);
    expect(body.items.find((item) => item.id === newer.id)?.privacyFlags).toEqual([]);
    expect(response.text).not.toContain(author.email);
    expect(response.text).not.toContain(author.id);
    expect(response.text).not.toContain('原文');

    const byCity = await f.server()
      .get(`/api/v1/moderation/stories/published?cityId=${cityA.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect((byCity.body as PublishedPatrolBody).items.map((item) => item.id)).toEqual([older.id]);

    const byRange = await f.server()
      .get('/api/v1/moderation/stories/published?publishedFrom=2026-12-02T00:00:00.000Z&publishedTo=2026-12-06T00:00:00.000Z')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect((byRange.body as PublishedPatrolBody).items.map((item) => item.id)).toEqual([newer.id]);

    const inverted = await f.server()
      .get('/api/v1/moderation/stories/published?publishedFrom=2026-12-06T00:00:00.000Z&publishedTo=2026-12-01T00:00:00.000Z')
      .set('Cookie', admin.cookie)
      .expect(422);
    expect((inverted.body as ApiErrorBody).details).toContain('publishedFrom:afterPublishedTo');
    await f.server().get('/api/v1/moderation/stories/published?limit=0').set('Cookie', admin.cookie).expect(422);
    await f.server().get('/api/v1/moderation/stories/published?limit=51').set('Cookie', admin.cookie).expect(422);

    const page1 = await f.server()
      .get('/api/v1/moderation/stories/published?limit=1')
      .set('Cookie', admin.cookie)
      .expect(200);
    const page1Body = page1.body as PublishedPatrolBody;
    expect(page1Body.items.map((item) => item.id)).toEqual([newer.id]);
    expect(page1Body.nextCursor).toBeTruthy();
    const page2 = await f.server()
      .get(`/api/v1/moderation/stories/published?limit=1&cursor=${encodeURIComponent(page1Body.nextCursor!)}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect((page2.body as PublishedPatrolBody).items.map((item) => item.id)).toEqual([older.id]);

    // 待审队列同样返回脱敏 privacyFlags
    const pendingStory = await f.createStory(author, { cityId: cityA.id, title: '带标签待审' });
    await f.submitStory(author, pendingStory.id);
    await f.prisma.$executeRaw`
      UPDATE stories SET privacy_flags = ${JSON.stringify(['PRIVACY', 'PRIVACY', 7])}::jsonb
      WHERE id = ${pendingStory.id}::uuid`;
    const queue = await f.server().get('/api/v1/moderation/queue').set('Cookie', admin.cookie).expect(200);
    const queueRow = (queue.body as { items: Array<{ id: string; privacyFlags: string[] }> }).items.find(
      (item) => item.id === pendingStory.id,
    );
    expect(queueRow?.privacyFlags).toEqual(['PRIVACY']);
  });

  it('A-02 巡检日期严格校验：basic 格式 / 周日期 / 非法日历日一律 422，不触发 500', async () => {
    const admin = await f.makeAdmin();
    for (const value of ['20261206', '2026-W50-1', '2026-02-30', 'not-a-date']) {
      const from = await f.server()
        .get(`/api/v1/moderation/stories/published?publishedFrom=${encodeURIComponent(value)}`)
        .set('Cookie', admin.cookie)
        .expect(422);
      expect((from.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
      const to = await f.server()
        .get(`/api/v1/moderation/stories/published?publishedTo=${encodeURIComponent(value)}`)
        .set('Cookie', admin.cookie)
        .expect(422);
      expect((to.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }
  });

  it('A-02 巡检下架后公开端与语义检索即刻不可见，向量同事务置空', async () => {
    const author = await f.register('巡检下架');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(11);
    const story = await f.publish(author, admin, { cityId: city.id, title: '巡检下架的雨夜' });
    expect(await f.hasVector(story.id)).toBe(true);

    await f.decide(admin, story.id, 'REMOVE', 'CONTACT_INFO');

    expect(await f.hasVector(story.id)).toBe(false);
    await f.server().get(`/api/v1/stories/${story.id}`).expect(404);
    expect((await f.listPublic('?q=雨夜书店读书')).items).toHaveLength(0);
    const patrol = await f.server()
      .get('/api/v1/moderation/stories/published')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect((patrol.body as PublishedPatrolBody).items.map((item) => item.id)).not.toContain(story.id);

    const mine = await f.server()
      .get(`/api/v1/stories/mine/${story.id}`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((mine.body as OwnStoryBody).lastDecisionReason).toBe('CONTACT_INFO');
  });

  it('U-08 lastDecisionReason 仅作者本人可见：驳回/管理员下架回显，撤回与公开端不回显', async () => {
    const author = await f.register('原因作者');
    const other = await f.register('原因旁观');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(8);

    const rejected = await f.createStory(author, { cityId: city.id, title: '被驳回的故事' });
    await f.submitStory(author, rejected.id);
    await f.decide(admin, rejected.id, 'REJECT', 'CONTACT_INFO');

    const mine = await f.server().get('/api/v1/stories/mine').set('Cookie', author.cookie).expect(200);
    const mineRow = (mine.body as OwnStoryBody[]).find((item) => item.id === rejected.id);
    expect(mineRow?.lastDecisionReason).toBe('CONTACT_INFO');
    const ownDetail = await f.server()
      .get(`/api/v1/stories/mine/${rejected.id}`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((ownDetail.body as OwnStoryBody).lastDecisionReason).toBe('CONTACT_INFO');
    await f.server().get(`/api/v1/stories/mine/${rejected.id}`).set('Cookie', other.cookie).expect(404);

    // 重提后回到 PENDING：原因码不再回显
    await f.submitStory(author, rejected.id);
    const resubmitted = await f.server()
      .get(`/api/v1/stories/mine/${rejected.id}`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((resubmitted.body as OwnStoryBody).lastDecisionReason).toBeNull();

    await f.decide(admin, rejected.id, 'APPROVE');
    await f.decide(admin, rejected.id, 'REMOVE', 'PRIVACY');
    const removedDetail = await f.server()
      .get(`/api/v1/stories/mine/${rejected.id}`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((removedDetail.body as OwnStoryBody).removedBy).toBe('ADMIN');
    expect((removedDetail.body as OwnStoryBody).lastDecisionReason).toBe('PRIVACY');
    expect(await f.hasVector(rejected.id)).toBe(false);

    const second = await f.register('原因作者二');
    const withdrawn = await f.publish(second, admin, { cityId: city.id, title: '自行撤回的故事' });
    await f.server().post(`/api/v1/stories/${withdrawn.id}/withdraw`).set('Cookie', second.cookie).expect(200);
    const withdrawnDetail = await f.server()
      .get(`/api/v1/stories/mine/${withdrawn.id}`)
      .set('Cookie', second.cookie)
      .expect(200);
    expect((withdrawnDetail.body as OwnStoryBody).lastDecisionReason).toBeNull();

    await f.publish(author, admin, { cityId: city.id, title: '公开故事' });
    const publicResponse = await f.server().get('/api/v1/stories').expect(200);
    expect(publicResponse.text).not.toContain('lastDecisionReason');
    expect(publicResponse.text).not.toContain('reasonCode');
  });
});
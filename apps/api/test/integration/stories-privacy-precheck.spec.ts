import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmbeddingService } from '../../src/modules/embedding/embedding.service';
import { closeTestApp, ensureCitiesSeeded, resetDatabase, startTestApp } from './helpers';
import { createStoryFixtures, type ApiErrorBody } from './story-fixtures';

interface PrivacyCheckBody {
  hasRisk: boolean;
  privacyFlags: string[];
  findings: Array<{
    category: string;
    flag: string;
    field: string;
    start: number;
    end: number;
    suggestion: string;
  }>;
}

describe('STORY-PRECHECK · U-09/A-02 投稿前本地隐私风险预检与分诊快照（真实 PostgreSQL）', () => {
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

  it('鉴权、作者越权隔离与状态冲突边界：匿名/管理员 401，非本人/非 UUID 404，PENDING 409', async () => {
    const author = await f.register('预检作者');
    const other = await f.register('预检旁人');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(0);
    const draft = await f.createStory(author, { cityId: city.id, title: '边界校验故事' });

    await f.server().post(`/api/v1/stories/${draft.id}/privacy-check`).expect(401);
    await f
      .server()
      .post(`/api/v1/stories/${draft.id}/privacy-check`)
      .set('Cookie', admin.cookie)
      .expect(401);
    await f
      .server()
      .post(`/api/v1/stories/${draft.id}/privacy-check`)
      .set('Cookie', other.cookie)
      .expect(404);
    await f
      .server()
      .post('/api/v1/stories/not-a-uuid/privacy-check')
      .set('Cookie', author.cookie)
      .expect(404);

    await f.submitStory(author, draft.id);
    const conflict = await f
      .server()
      .post(`/api/v1/stories/${draft.id}/privacy-check`)
      .set('Cookie', author.cookie)
      .expect(409);
    expect((conflict.body as ApiErrorBody).code).toBe('STORY_STATE_CONFLICT');

    // APPROVED 与 REMOVED 同样返回 409
    await f.decide(admin, draft.id, 'APPROVE');
    await f
      .server()
      .post(`/api/v1/stories/${draft.id}/privacy-check`)
      .set('Cookie', author.cookie)
      .expect(409);

    await f.server().post(`/api/v1/stories/${draft.id}/withdraw`).set('Cookie', author.cookie).expect(200);
    await f
      .server()
      .post(`/api/v1/stories/${draft.id}/privacy-check`)
      .set('Cookie', author.cookie)
      .expect(409);
  });

  it('POSTING_RESTRICTED 期间允许草稿预检（200），但提交审核仍被拦截（403 ACCOUNT_RESTRICTED）', async () => {
    const author = await f.register('受限预检');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(2);
    const draft = await f.createStory(author, {
      cityId: city.id,
      title: '受限期间草稿',
      body: '我在长乐路128号门前避雨，听到屋檐下水滴落在青石板上。',
    });

    await f
      .server()
      .post(`/api/v1/admin/users/${author.id}/restrictions`)
      .set('Cookie', admin.cookie)
      .send({ type: 'POSTING_RESTRICTED', reasonCode: 'SPAM' })
      .expect(201);

    const checkRes = await f
      .server()
      .post(`/api/v1/stories/${draft.id}/privacy-check`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((checkRes.body as PrivacyCheckBody).hasRisk).toBe(true);

    const submitRes = await f
      .server()
      .post(`/api/v1/stories/${draft.id}/submit`)
      .set('Cookie', author.cookie)
      .expect(403);
    expect((submitRes.body as ApiErrorBody).code).toBe('ACCOUNT_RESTRICTED');
  });

  it('U-09/A-02 预检零外网/Embedding 请求、绝不阻断提交，且 submit 快照在修改清除风险后可刷新清空', async () => {
    const author = await f.register('风险投稿');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(1);

    const secretPhone = '13912345678';
    const secretAddress = '建国西路18号';
    const draft = await f.createStory(author, {
      cityId: city.id,
      title: '街角旧书店',
      body: `我在${secretAddress}的小店等你来信，也可以联系 ${secretPhone} 聊聊那场大雨。`,
      topicTags: ['雨夜'],
    });

    const embeddingService = app.get(EmbeddingService);
    const embedSpy = vi.spyOn(embeddingService, 'embedPublicText');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    try {
      const checkRes = await f
        .server()
        .post(`/api/v1/stories/${draft.id}/privacy-check`)
        .set('Cookie', author.cookie)
        .expect(200);
      const checkBody = checkRes.body as PrivacyCheckBody;

      expect(checkBody.hasRisk).toBe(true);
      expect(checkBody.privacyFlags).toEqual(['PRIVACY', 'CONTACT_INFO']);
      expect(checkBody.findings.map((item) => item.category)).toEqual([
        'FINE_ADDRESS',
        'PHONE_MOBILE',
      ]);
      // 严格脱敏：响应报文绝对不回显原文敏感字符串
      expect(checkRes.text).not.toContain(secretPhone);
      expect(checkRes.text).not.toContain(secretAddress);
      // 严格零外网与 Embedding 调用
      expect(embedSpy).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();

      // 检测出风险不阻断提交；submit 同事务写入 Story.privacyFlags 供后台 A-02 展示
      await f.submitStory(author, draft.id);
      expect(embedSpy).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      embedSpy.mockRestore();
      fetchSpy.mockRestore();
    }

    const queue = await f.server().get('/api/v1/moderation/queue').set('Cookie', admin.cookie).expect(200);
    const queuedRow = (queue.body as { items: Array<{ id: string; privacyFlags: string[] }> }).items.find(
      (item) => item.id === draft.id,
    );
    expect(queuedRow?.privacyFlags).toEqual(['PRIVACY', 'CONTACT_INFO']);

    // 驳回后删除敏感信息并重提：privacyFlags 清空为 []
    await f.decide(admin, draft.id, 'REJECT', 'CONTACT_INFO');
    await f
      .server()
      .patch(`/api/v1/stories/${draft.id}`)
      .set('Cookie', author.cookie)
      .send({
        body: '2026年5月18号我在北京旧书店门口避雨，只听到街对面的雨声和翻页声。',
      })
      .expect(200);

    const recheck = await f
      .server()
      .post(`/api/v1/stories/${draft.id}/privacy-check`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect(recheck.body).toEqual({
      hasRisk: false,
      privacyFlags: [],
      findings: [],
    });

    await f.submitStory(author, draft.id);
    const queueAfter = await f
      .server()
      .get('/api/v1/moderation/queue')
      .set('Cookie', admin.cookie)
      .expect(200);
    const updatedRow = (queueAfter.body as { items: Array<{ id: string; privacyFlags: string[] }> }).items.find(
      (item) => item.id === draft.id,
    );
    expect(updatedRow?.privacyFlags).toEqual([]);
  });
});

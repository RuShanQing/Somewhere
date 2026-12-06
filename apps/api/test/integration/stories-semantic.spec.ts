import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmbeddingService } from '../../src/modules/embedding/embedding.service';
import { ProfileService } from '../../src/modules/profile/profile.service';
import { closeTestApp, ensureCitiesSeeded, resetDatabase, startTestApp } from './helpers';
import {
  CODE_BODY,
  RAIN_BODY,
  createStoryFixtures,
  type ApiErrorBody,
} from './story-fixtures';

describe('STORY-SEMANTIC · U-08 语义检索、两段式分页与防幽灵召回（真实 PostgreSQL）', () => {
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

  it('U-08 通过即发布并生成向量；q 语义排序召回且严格叠加公开条件', async () => {
    const author = await f.register('语义');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(0);

    const rain = await f.publish(author, admin, { cityId: city.id, title: '雨夜书店', topicTags: ['雨天', '阅读'] });
    const code = await f.publish(author, admin, { cityId: city.id, title: '编程周末', body: CODE_BODY, topicTags: ['编程'] });
    expect(await f.hasVector(rain.id)).toBe(true);
    expect(await f.hasVector(code.id)).toBe(true);

    // 未公开样本：草稿 / 待审 / 驳回（第 3 次起换作者避开提交配额）
    const hiddenAuthor = await f.register('语义隐藏');
    const draft = await f.createStory(author, { cityId: city.id, title: '雨夜草稿' });
    const pending = await f.createStory(hiddenAuthor, { cityId: city.id, title: '雨夜待审' });
    await f.submitStory(hiddenAuthor, pending.id);
    const rejected = await f.createStory(hiddenAuthor, { cityId: city.id, title: '雨夜驳回' });
    await f.submitStory(hiddenAuthor, rejected.id);
    await f.decide(admin, rejected.id, 'REJECT', 'OTHER');

    const response = await f.server().get('/api/v1/stories?q=雨夜在书店安静读书').expect(200);
    const body = response.body as { items: Array<{ id: string }> };
    expect(body.items.map((item) => item.id)).toEqual([rain.id, code.id]);
    for (const hidden of [draft.id, pending.id, rejected.id]) {
      expect(body.items.map((item) => item.id)).not.toContain(hidden);
    }
    expect(response.text).not.toMatch(/score|distance|similarity/i);
    expect(response.text).not.toContain(author.email);
    expect(response.text).not.toContain(author.id);

    const otherCity = await f.cityAt(1);
    expect((await f.listPublic(`?q=雨夜在书店安静读书&cityId=${otherCity.id}`)).items).toHaveLength(0);
    const topicFiltered = await f.listPublic('?q=雨夜在书店安静读书&topic=编程');
    expect(topicFiltered.items.map((item) => item.id)).toEqual([code.id]);
  });

  it('U-08 语义 keyset 分页不重复；非法与模式不匹配游标一律 422', async () => {
    const author = await f.register('分页');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(2);
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const story = await f.publish(author, admin, {
        cityId: city.id,
        title: `雨夜片段 ${index + 1}`,
        body: `${RAIN_BODY}第${index + 1}段记录。`,
      });
      ids.push(story.id);
    }

    const page1 = await f.listPublic('?q=雨夜书店&limit=2');
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).toBeTruthy();
    const page2 = await f.listPublic(`?q=雨夜书店&limit=2&cursor=${encodeURIComponent(page1.nextCursor!)}`);
    expect(page2.items).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();
    const all = [...page1.items, ...page2.items].map((item) => item.id);
    expect(new Set(all).size).toBe(3);
    expect([...all].sort()).toEqual([...ids].sort());

    for (const cursor of ['not-a-cursor', Buffer.from(`${new Date().toISOString()}|${ids[0]}`).toString('base64url')]) {
      const bad = await f.server().get(`/api/v1/stories?q=雨夜书店&cursor=${encodeURIComponent(cursor)}`).expect(422);
      expect((bad.body as ApiErrorBody).details).toContain('cursor:invalid');
    }
    const mismatched = await f.server()
      .get(`/api/v1/stories?cursor=${encodeURIComponent(page1.nextCursor!)}`)
      .expect(422);
    expect((mismatched.body as ApiErrorBody).details).toContain('cursor:invalid');
    const nonCanonical = Buffer.from(`ranked|0.50|${ids[0]}`).toString('base64url');
    await f.server().get(`/api/v1/stories?q=雨夜书店&cursor=${nonCanonical}`).expect(422);
    const badTail = Buffer.from(`ranked-tail|2026-12-06|${ids[0]}`).toString('base64url');
    await f.server().get(`/api/v1/stories?q=雨夜书店&cursor=${badTail}`).expect(422);

    await f.server().get(`/api/v1/stories?q=${'长'.repeat(201)}`).expect(422);
    await f.server().get('/api/v1/stories?similarTo=not-a-uuid').expect(422);
  });

  it('U-08 向量引擎失败时 q 降级 ILIKE 关键词检索（时间序游标）', async () => {
    const author = await f.register('降级');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(3);
    const lighthouse = await f.publish(author, admin, {
      cityId: city.id,
      title: '灯塔故事',
      body: '傍晚的港口很安静，海风吹过灯塔和石阶，我把这一刻写了下来。',
      topicTags: ['海边'],
    });
    await f.publish(author, admin, { cityId: city.id, title: '编程周末', body: CODE_BODY, topicTags: ['编程'] });

    const spy = vi.spyOn(app.get(EmbeddingService), 'embedPublicText').mockRejectedValue(new Error('embedding down'));
    try {
      const body = await f.listPublic('?q=灯塔&limit=1');
      expect(body.items.map((item) => item.id)).toEqual([lighthouse.id]);
      expect(body.nextCursor).toBeNull();
      expect((await f.listPublic('?q=周末')).items).toHaveLength(1);
      const page1 = await f.listPublic('?q=写&limit=1');
      expect(page1.items).toHaveLength(1);
      expect(page1.nextCursor).toBeTruthy();
      const page2 = await f.listPublic(`?q=写&limit=1&cursor=${encodeURIComponent(page1.nextCursor!)}`);
      expect(page2.items).toHaveLength(1);
      expect(page2.items[0]!.id).not.toBe(page1.items[0]!.id);
    } finally {
      spy.mockRestore();
    }
  });

  it('U-08 similarTo：排除参照本身；未公开参照返回空；无向量降级标签重合', async () => {
    const author = await f.register('相似');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(4);
    const rain = await f.publish(author, admin, { cityId: city.id, title: '雨夜书店', topicTags: ['雨天', '阅读'] });
    const rainLike = await f.publish(author, admin, {
      cityId: city.id,
      title: '雨夜漫步',
      body: '阴雨天出门漫步，街巷里的光影都被写进了本子里。',
      topicTags: ['雨天'],
    });
    const code = await f.publish(author, admin, { cityId: city.id, title: '编程周末', body: CODE_BODY, topicTags: ['编程'] });

    expect((await f.listPublic(`?similarTo=${rain.id}`)).items.map((item) => item.id)).toEqual([rainLike.id, code.id]);

    const draft = await f.createStory(author, { cityId: city.id, title: '草稿参照' });
    expect((await f.listPublic(`?similarTo=${draft.id}`)).items).toEqual([]);
    expect((await f.listPublic('?similarTo=00000000-0000-4000-8000-000000000000')).items).toEqual([]);

    await f.clearVector(rain.id);
    expect((await f.listPublic(`?similarTo=${rain.id}`)).items.map((item) => item.id)).toEqual([rainLike.id]);

    const bareAuthor = await f.register('相似无标签');
    const bare = await f.publish(bareAuthor, admin, { cityId: city.id, title: '无标签故事', topicTags: [] });
    await f.clearVector(bare.id);
    expect((await f.listPublic(`?similarTo=${bare.id}`)).items).toEqual([]);
  });

  it('U-08 similarTo 无向量降级 + topic 过滤必须同时生效', async () => {
    const author = await f.register('相似筛选');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(4);
    const ref = await f.publish(author, admin, { cityId: city.id, title: '参照故事', topicTags: ['雨天', '阅读'] });
    const both = await f.publish(author, admin, { cityId: city.id, title: '双命中故事', topicTags: ['雨天', '阅读'] });
    await f.publish(author, admin, { cityId: city.id, title: '仅标签重合', topicTags: ['雨天', '写作'] });
    await f.clearVector(ref.id);

    const result = await f.listPublic(`?similarTo=${ref.id}&topic=阅读`);
    expect(result.items.map((item) => item.id)).toEqual([both.id]);
  });

  it('U-08 登录态名片向量个性化排序；匿名与无向量按时间；管理台身份不参与个性化', async () => {
    const author = await f.register('个性化作者');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(5);
    const rain = await f.publish(author, admin, { cityId: city.id, title: '雨夜书店', topicTags: ['雨天'] });
    const code = await f.publish(author, admin, { cityId: city.id, title: '编程周末', body: CODE_BODY, topicTags: ['编程'] });
    await f.prisma.story.update({ where: { id: rain.id }, data: { publishedAt: new Date(Date.now() - 60_000) } });

    expect((await f.listPublic('')).items.map((item) => item.id)).toEqual([code.id, rain.id]);

    const viewer = await f.register('个性化读者');
    await f.server()
      .patch('/api/v1/profile/me')
      .set('Cookie', viewer.cookie)
      .send({
        cityId: city.id,
        bio: '喜欢在雨天散步，看城市角落的光。',
        topicTags: ['写作'],
        encounterPreferences: { participate: true },
      })
      .expect(200);
    await app.get(ProfileService).waitForPendingEmbeddings();

    expect((await f.listPublic('', viewer.cookie)).items.map((item) => item.id)).toEqual([rain.id, code.id]);

    const plain = await f.register('无向量读者');
    expect((await f.listPublic('', plain.cookie)).items.map((item) => item.id)).toEqual([code.id, rain.id]);
    expect((await f.listPublic('', admin.cookie)).items.map((item) => item.id)).toEqual([code.id, rain.id]);
  });

  it('U-08 LOGIN_SUSPENDED 登录态被剥离为匿名：公开读按时间序放行', async () => {
    const author = await f.register('受限作者');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(5);
    const rain = await f.publish(author, admin, { cityId: city.id, title: '雨夜书店' });
    const code = await f.publish(author, admin, { cityId: city.id, title: '编程周末', body: CODE_BODY, topicTags: ['编程'] });
    await f.prisma.story.update({ where: { id: rain.id }, data: { publishedAt: new Date(Date.now() - 60_000) } });

    const viewer = await f.register('受限读者');
    await f.server()
      .patch('/api/v1/profile/me')
      .set('Cookie', viewer.cookie)
      .send({
        cityId: city.id,
        bio: '喜欢在雨天散步，看城市角落的光。',
        encounterPreferences: { participate: true },
      })
      .expect(200);
    await app.get(ProfileService).waitForPendingEmbeddings();
    expect((await f.listPublic('', viewer.cookie)).items[0]!.id).toBe(rain.id);

    await f.server()
      .post(`/api/v1/admin/users/${viewer.id}/restrictions`)
      .set('Cookie', admin.cookie)
      .send({ type: 'LOGIN_SUSPENDED', reasonCode: 'ILLEGAL' })
      .expect(201);

    const stripped = await f.listPublic('', viewer.cookie);
    expect(stripped.items.map((item) => item.id)).toEqual([code.id, rain.id]);
  });

  it('U-08 两段式分页：无向量公开故事在 Mode A/B/C 尾段补齐，城市过滤与地图入口同批', async () => {
    const author = await f.register('两段作者');
    const legacyAuthor = await f.register('两段旧稿');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(6);
    const rain = await f.publish(author, admin, { cityId: city.id, title: '雨夜书店' });
    const code = await f.publish(author, admin, { cityId: city.id, title: '编程周末', body: CODE_BODY, topicTags: ['编程'] });
    const legacyNew = await f.publish(legacyAuthor, admin, { cityId: city.id, title: '雨夜旧稿' });
    const legacyOld = await f.publish(legacyAuthor, admin, { cityId: city.id, title: '编程旧稿', body: CODE_BODY, topicTags: ['编程'] });
    await f.clearVector(legacyNew.id);
    await f.clearVector(legacyOld.id);
    await f.prisma.story.update({ where: { id: legacyNew.id }, data: { publishedAt: new Date('2026-12-05T00:00:00.000Z') } });
    await f.prisma.story.update({ where: { id: legacyOld.id }, data: { publishedAt: new Date('2026-12-04T00:00:00.000Z') } });

    const viewer = await f.register('两段读者');
    await f.server()
      .patch('/api/v1/profile/me')
      .set('Cookie', viewer.cookie)
      .send({ cityId: city.id, bio: '喜欢在雨天散步，看城市角落的光。', encounterPreferences: { participate: true } })
      .expect(200);
    await app.get(ProfileService).waitForPendingEmbeddings();

    // Mode C：向量段恰好占满一页 → ranked-tail 游标续读无向量尾段
    const page1 = await f.listPublic('?limit=2', viewer.cookie);
    expect(page1.items.map((item) => item.id)).toEqual([rain.id, code.id]);
    expect(Buffer.from(page1.nextCursor!, 'base64url').toString('utf8')).toMatch(/^ranked-tail\|/);
    const page2 = await f.listPublic(`?limit=2&cursor=${encodeURIComponent(page1.nextCursor!)}`, viewer.cookie);
    expect(page2.items.map((item) => item.id)).toEqual([legacyNew.id, legacyOld.id]);
    expect(page2.nextCursor).toBeNull();

    // 页内补齐：limit=3 时第一页即混排向量段与尾段
    const mixed = await f.listPublic('?limit=3', viewer.cookie);
    expect(mixed.items.map((item) => item.id)).toEqual([rain.id, code.id, legacyNew.id]);
    const mixedTail = await f.listPublic(`?limit=3&cursor=${encodeURIComponent(mixed.nextCursor!)}`, viewer.cookie);
    expect(mixedTail.items.map((item) => item.id)).toEqual([legacyOld.id]);

    // 城市过滤 parity：地图城市入口（同接口 + cityId）同样包含无向量故事
    const cityPage = await f.listPublic(`?cityId=${city.id}&limit=24`, viewer.cookie);
    expect(new Set(cityPage.items.map((item) => item.id))).toEqual(new Set([rain.id, code.id, legacyNew.id, legacyOld.id]));
    const otherCity = await f.cityAt(1);
    expect((await f.listPublic(`?cityId=${otherCity.id}`, viewer.cookie)).items).toHaveLength(0);

    // Mode A：尾段同样执行关键词 ILIKE（编程旧稿不含「雨夜」，不得进入尾段）
    const search = await f.listPublic('?q=雨夜&limit=24');
    expect(search.items.map((item) => item.id)).toContain(legacyNew.id);
    expect(search.items.map((item) => item.id)).not.toContain(legacyOld.id);

    // Mode B：参照有向量时，尾段补齐全部无向量公开故事（排除参照）
    const similar = await f.listPublic(`?similarTo=${rain.id}&limit=24`);
    expect(similar.items.map((item) => item.id)).toEqual([code.id, legacyNew.id, legacyOld.id]);
  });

  it('U-08 向量生成失败不阻塞发布；并发撤回丢弃过期向量写回', async () => {
    const author = await f.register('向量失败');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(7);
    const embeddings = app.get(EmbeddingService);

    const failSpy = vi.spyOn(embeddings, 'embedPublicText').mockRejectedValueOnce(new Error('embedding down'));
    const story = await f.publish(author, admin, { cityId: city.id, title: '向量失败仍发布' });
    failSpy.mockRestore();
    const published = await f.prisma.story.findUniqueOrThrow({ where: { id: story.id } });
    expect(published.publishedAt).toBeTruthy();
    expect(published.reviewStatus).toBe('APPROVED');
    expect(await f.hasVector(story.id)).toBe(false);
    expect((await f.listPublic('?q=雨夜')).items.map((item) => item.id)).toContain(story.id);

    // 并发竞态：APPROVE 事务已提交、向量仍在计算时作者撤回 → 写回必须被丢弃
    let releaseEmbed!: (vector: number[]) => void;
    let embedStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      embedStarted = resolve;
    });
    const staleSpy = vi.spyOn(embeddings, 'embedPublicText').mockImplementationOnce(async () => {
      embedStarted();
      return new Promise<number[]>((resolve) => {
        releaseEmbed = resolve;
      });
    });
    const draft = await f.createStory(author, { cityId: city.id, title: '竞态撤回故事' });
    await f.submitStory(author, draft.id);
    // supertest 惰性发请求：先挂 then 触发，再等待向量计算开始
    const decidePromise = f.server()
      .post(`/api/v1/moderation/stories/${draft.id}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action: 'APPROVE' })
      .then((res) => res);
    await started;
    await f.server().post(`/api/v1/stories/${draft.id}/withdraw`).set('Cookie', author.cookie).expect(200);
    releaseEmbed(await embeddings.embedPublicText('任意公开文本'));
    const decided = await decidePromise;
    expect(decided.status).toBe(200);
    staleSpy.mockRestore();
    expect(await f.hasVector(draft.id)).toBe(false);
    expect((await f.listPublic('?q=雨夜')).items.map((item) => item.id)).not.toContain(draft.id);
  });

  it('U-08 撤回同事务置空向量并作废 PENDING 邀请；语义检索立即不再召回', async () => {
    const author = await f.register('撤回作者');
    const reader = await f.register('撤回读者');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(8);
    await f.setProfile(author, city.id);
    await f.setProfile(reader, city.id);
    const story = await f.publish(author, admin, { cityId: city.id, title: '将被撤回的雨夜', acceptsPassageInvites: true });
    const invitation = await f.server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: '交换一个雨天', firstLetterBody: '托管在抽屉里的首封信。' })
      .expect(201);

    await f.server().post(`/api/v1/stories/${story.id}/withdraw`).set('Cookie', author.cookie).expect(200);

    expect(await f.hasVector(story.id)).toBe(false);
    const row = await f.prisma.passageInvitation.findUniqueOrThrow({ where: { id: (invitation.body as { id: string }).id } });
    expect(row.state).toBe('CANCELLED');
    expect(row.cancelReason).toBe('SOURCE_REMOVED');
    const drafts = await f.prisma.postcardDraft.findMany({ where: { ownerId: reader.id } });
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.escrowedInvitationId).toBeNull();
    expect((await f.listPublic('?q=雨夜书店读书')).items.map((item) => item.id)).not.toContain(story.id);
    await f.server().get(`/api/v1/stories/${story.id}`).expect(404);
  });

  it('U-08 inviteOptIn=false 只拦新邀请：向量与既有 PENDING 邀请不受影响', async () => {
    const author = await f.register('开关作者');
    const reader = await f.register('开关读者');
    const admin = await f.makeAdmin();
    const city = await f.cityAt(9);
    await f.setProfile(author, city.id);
    await f.setProfile(reader, city.id);
    const story = await f.publish(author, admin, { cityId: city.id, title: '开关故事', acceptsPassageInvites: true });
    const invitation = await f.server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: '开关前的邀请' })
      .expect(201);

    await f.server()
      .patch(`/api/v1/stories/${story.id}/invite-opt-in`)
      .set('Cookie', author.cookie)
      .send({ acceptsPassageInvites: false })
      .expect(200);

    expect(await f.hasVector(story.id)).toBe(true);
    const row = await f.prisma.passageInvitation.findUniqueOrThrow({ where: { id: (invitation.body as { id: string }).id } });
    expect(row.state).toBe('PENDING');

    const another = await f.register('开关新读者');
    await f.setProfile(another, city.id);
    const denied = await f.server()
      .post('/api/v1/invitations')
      .set('Cookie', another.cookie)
      .send({ storyId: story.id, topic: '开关后的新邀请' })
      .expect(403);
    expect((denied.body as ApiErrorBody).code).toBe('INVITATION_NOT_ALLOWED');

    await f.server()
      .post(`/api/v1/invitations/${(invitation.body as { id: string }).id}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);
  });
});
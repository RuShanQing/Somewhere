import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProfileService } from '../../src/modules/profile/profile.service';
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
  cookie: string;
}

interface ApiErrorBody {
  code: string;
  message: string;
  requestId: string;
  details?: string[];
}

interface OwnStoryBody {
  id: string;
  title: string;
  reviewStatus: string;
  publishedAt: string | null;
}

interface PublicStoryItem {
  id: string;
  title: string;
  city: CityBody;
  publishedAt: string;
}

interface PublicListBody {
  items: PublicStoryItem[];
  nextCursor: string | null;
}

interface CityMemoryItem {
  city: CityBody;
  publicStoryCount: number;
  latestPublishedAt: string;
}

interface CityMemoryBody {
  items: CityMemoryItem[];
}

const VALID_BODY = '雨落在旧书店的玻璃上，店里的人都没有说话，只有翻页的声音。';

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('MAP · 世界记忆地图城市聚合（真实 PostgreSQL）', () => {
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
    const nickname = `${prefix}作者`;
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email, nickname }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      nickname,
      cookie: sessionCookiePair(response),
    };
  }

  /** 审核员是独立 admins 账号（无 C 端身份），只持有 admin_token。 */
  async function makeAdmin(): Promise<Account> {
    const { admin, cookie } = await seedAdminSession(app);
    return { id: admin.id, nickname: admin.displayName, cookie };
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
    account: Account,
    input: { cityId: string; title?: string; topicTags?: string[] },
  ): Promise<OwnStoryBody> {
    const response = await server()
      .post('/api/v1/stories')
      .set('Cookie', account.cookie)
      .send({
        cityId: input.cityId,
        title: input.title ?? '雨夜书店',
        body: VALID_BODY,
        topicTags: input.topicTags ?? ['城市日常'],
      })
      .expect(201);
    return response.body as OwnStoryBody;
  }

  async function submitStory(account: Account, id: string): Promise<void> {
    await server().post(`/api/v1/stories/${id}/submit`).set('Cookie', account.cookie).expect(200);
  }

  async function decide(
    admin: Account,
    id: string,
    action: 'APPROVE' | 'REJECT' | 'REMOVE',
  ): Promise<OwnStoryBody> {
    const response = await server()
      .post(`/api/v1/moderation/stories/${id}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action })
      .expect(200);
    return response.body as OwnStoryBody;
  }

  /** 完整走一遍作者提交 + 管理员通过，返回发布结果。 */
  async function publishStory(
    author: Account,
    admin: Account,
    input: { cityId: string; title?: string; topicTags?: string[] },
  ): Promise<OwnStoryBody> {
    const draft = await createStory(author, input);
    await submitStory(author, draft.id);
    return decide(admin, draft.id, 'APPROVE');
  }

  async function discovery(query = ''): Promise<CityMemoryBody> {
    const response = await server().get(`/api/v1/discovery/cities${query}`).expect(200);
    return response.body as CityMemoryBody;
  }

  async function publicStories(query = ''): Promise<PublicListBody> {
    const response = await server().get(`/api/v1/stories${query}`).expect(200);
    return response.body as PublicListBody;
  }

  function cityIds(body: CityMemoryBody): string[] {
    return body.items.map((item) => item.city.id);
  }

  it('MAP AC-01 匿名可读；没有公开故事时返回空数组', async () => {
    const body = await discovery();
    expect(body.items).toEqual([]);
  });

  it('MAP AC-01 topic 去空格并通过 DTO 校验', async () => {
    const trimmed = await discovery('?topic=%20%20');
    expect(trimmed.items).toEqual([]);

    const tooLong = await server()
      .get(`/api/v1/discovery/cities?topic=${encodeURIComponent('x'.repeat(25))}`)
      .expect(422);
    expect((tooLong.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
  });

  it('MAP AC-02 草稿、待审核、驳回与撤回的故事不产生城市', async () => {
    const author = await register('草稿');
    const admin = await makeAdmin();
    const city = await cityAt(0);

    const draft = await createStory(author, { cityId: city.id });
    expect((await discovery()).items).toEqual([]);

    await submitStory(author, draft.id);
    expect((await discovery()).items).toEqual([]);

    const rejected = await createStory(author, { cityId: city.id, title: '被驳回的故事' });
    await submitStory(author, rejected.id);
    await decide(admin, rejected.id, 'REJECT');
    expect((await discovery()).items).toEqual([]);

    const approved = await publishStory(author, admin, { cityId: city.id, title: '被撤回的故事' });
    expect(cityIds(await discovery())).toEqual([city.id]);

    await server()
      .post(`/api/v1/stories/${approved.id}/withdraw`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((await discovery()).items).toEqual([]);
  });

  it('MAP AC-02 聚合计数与故事站城市筛选返回同一 Story ID 集合', async () => {
    const author = await register('同源');
    const admin = await makeAdmin();
    const cityA = await cityAt(0);
    const cityB = await cityAt(1);

    const first = await publishStory(author, admin, { cityId: cityA.id, title: '第一段' });
    const second = await publishStory(author, admin, { cityId: cityA.id, title: '第二段' });
    await publishStory(author, admin, { cityId: cityB.id, title: '另一座城' });

    const cityMemory = await discovery();
    const entry = cityMemory.items.find((item) => item.city.id === cityA.id);
    expect(entry?.publicStoryCount).toBe(2);
    expect(cityIds(cityMemory).sort()).toEqual([cityA.id, cityB.id].sort());

    const station = await publicStories(`?cityId=${cityA.id}`);
    expect(station.items.map((item) => item.id).sort()).toEqual([first.id, second.id].sort());
    expect(station.items).toHaveLength(entry?.publicStoryCount ?? -1);

    const stationAll = await publicStories();
    const stationCityIds = Array.from(new Set(stationAll.items.map((item) => item.city.id)));
    expect(stationCityIds.sort()).toEqual(cityIds(cityMemory).sort());
  });

  it('MAP AC-02 同城超过 50 篇仍立即发布并计入城市（ROLES-P0-08 取消候补）', async () => {
    const author = await register('超容量');
    const admin = await makeAdmin();
    const city = await cityAt(2);
    const now = new Date();

    await prisma.story.createMany({
      data: Array.from({ length: 50 }, (_, index) => ({
        authorId: author.id,
        cityId: city.id,
        title: `已公开故事 ${index + 1}`,
        body: VALID_BODY,
        topicTags: ['城市日常'],
        reviewStatus: 'APPROVED' as const,
        publicConsentAt: now,
        // 夹具故事放到 7 天配额窗口之外，避免占用当前作者的提交次数。
        submittedAt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
        reviewedAt: now,
        reviewedById: admin.id,
        publishedAt: now,
      })),
    });

    const extra = await publishStory(author, admin, { cityId: city.id, title: '第 51 段' });
    expect(extra.reviewStatus).toBe('APPROVED');
    expect(extra.publishedAt).toBeTruthy();

    const entry = (await discovery()).items.find((item) => item.city.id === city.id);
    expect(entry?.publicStoryCount).toBe(51);

    const station = await publicStories(`?cityId=${city.id}&limit=24`);
    expect(station.items.some((item) => item.id === extra.id)).toBe(true);
  });

  it('MAP AC-03 作者撤回后城市消失，重新公开后恢复', async () => {
    const author = await register('恢复');
    const admin = await makeAdmin();
    const city = await cityAt(3);

    const story = await publishStory(author, admin, { cityId: city.id });
    expect(cityIds(await discovery())).toEqual([city.id]);

    await server()
      .post(`/api/v1/stories/${story.id}/withdraw`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((await discovery()).items).toEqual([]);

    const again = await publishStory(author, admin, { cityId: city.id, title: '重新公开的片段' });
    expect(again.reviewStatus).toBe('APPROVED');
    expect(cityIds(await discovery())).toEqual([city.id]);
    expect((await discovery()).items[0]?.publicStoryCount).toBe(1);
  });

  it('MAP AC-03 管理员下架后城市消失', async () => {
    const author = await register('下架');
    const admin = await makeAdmin();
    const city = await cityAt(4);

    const story = await publishStory(author, admin, { cityId: city.id });
    expect(cityIds(await discovery())).toEqual([city.id]);

    await decide(admin, story.id, 'REMOVE');
    expect((await discovery()).items).toEqual([]);
  });

  it('MAP AC-03 撤回或下架单篇后城市计数实时扣减', async () => {
    const author = await register('扣减');
    const admin = await makeAdmin();
    const city = await cityAt(4);

    const first = await publishStory(author, admin, { cityId: city.id, title: '第一段' });
    const second = await publishStory(author, admin, { cityId: city.id, title: '第二段' });
    expect((await discovery()).items[0]?.publicStoryCount).toBe(2);

    await server()
      .post(`/api/v1/stories/${first.id}/withdraw`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect(cityIds(await discovery())).toEqual([city.id]);
    expect((await discovery()).items[0]?.publicStoryCount).toBe(1);

    await decide(admin, second.id, 'REMOVE');
    expect((await discovery()).items).toEqual([]);
  });

  it('MAP AC-04 聚合响应不含邮箱、作者 ID 与城市坐标', async () => {
    const author = await register('隐私');
    const admin = await makeAdmin();
    const city = await cityAt(5);
    await publishStory(author, admin, { cityId: city.id });

    const response = await server().get('/api/v1/discovery/cities').expect(200);
    const text = JSON.stringify(response.body);
    expect(text).not.toContain('@example.test');
    expect(text).not.toMatch(/centroidLat|centroidLon/);
    expect(text).not.toMatch(/authorId|author_id/);
    expect(Object.keys((response.body as CityMemoryBody).items[0] ?? {}).sort()).toEqual([
      'city',
      'latestPublishedAt',
      'publicStoryCount',
    ]);
    expect(Object.keys((response.body as CityMemoryBody).items[0]?.city ?? {}).sort()).toEqual([
      'countryCode',
      'id',
      'name',
    ]);
  });

  it('MAP-02 城市按最近发布时间倒序，不按故事数量排序', async () => {
    const author = await register('排序');
    const admin = await makeAdmin();
    const busyCity = await cityAt(6);
    const quietCity = await cityAt(7);

    await publishStory(author, admin, { cityId: busyCity.id, title: '繁忙城市第一段' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await publishStory(author, admin, { cityId: busyCity.id, title: '繁忙城市第二段' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await publishStory(author, admin, { cityId: quietCity.id, title: '安静城市唯一一段' });

    const body = await discovery();
    expect(cityIds(body)).toEqual([quietCity.id, busyCity.id]);
    expect(body.items[0]?.publicStoryCount).toBe(1);
    expect(body.items[1]?.publicStoryCount).toBe(2);
  });

  it('MAP AC-01 主题筛选与故事站主题筛选返回相同城市', async () => {
    const author = await register('主题');
    const admin = await makeAdmin();
    const rainyCity = await cityAt(8);
    const sunnyCity = await cityAt(9);

    await publishStory(author, admin, {
      cityId: rainyCity.id,
      title: '雨天的一段',
      topicTags: ['雨天'],
    });
    await publishStory(author, admin, {
      cityId: sunnyCity.id,
      title: '晴天的一段',
      topicTags: ['晴天'],
    });

    const rainy = await discovery('?topic=%E9%9B%A8%E5%A4%A9');
    expect(cityIds(rainy)).toEqual([rainyCity.id]);
    expect(rainy.items[0]?.publicStoryCount).toBe(1);

    const station = await publicStories(`?topic=${encodeURIComponent('雨天')}`);
    expect(Array.from(new Set(station.items.map((item) => item.city.id)))).toEqual([rainyCity.id]);

    expect((await discovery(`?topic=${encodeURIComponent('不存在')}`)).items).toEqual([]);
  });

  it('MAP-04 未知城市的故事列表为空而不是 404', async () => {
    const response = await server()
      .get('/api/v1/stories?cityId=00000000-0000-4000-8000-000000000000')
      .expect(200);
    expect((response.body as PublicListBody).items).toEqual([]);
    expect((response.body as PublicListBody).nextCursor).toBeNull();
  });

  it('MAP G-04 mood 过滤只返回拥有匹配公开故事的城市，大写与 kebab-case 等价', async () => {
    const author = await register('心境');
    const coAuthor = await register('心境二');
    const admin = await makeAdmin();
    const rainyCity = await cityAt(10);
    const solitudeCity = await cityAt(11);
    const breakfastCity = await cityAt(12);

    await publishStory(author, admin, {
      cityId: rainyCity.id,
      title: '雨天的一段',
      topicTags: ['雨天'],
    });
    await publishStory(author, admin, {
      cityId: rainyCity.id,
      title: '城市日常的一段',
      topicTags: ['城市日常'],
    });
    await publishStory(coAuthor, admin, {
      cityId: solitudeCity.id,
      title: '独处的一段',
      topicTags: ['独处'],
    });
    await publishStory(coAuthor, admin, {
      cityId: breakfastCity.id,
      title: '早餐的一段',
      topicTags: ['早餐'],
    });

    const seasons = await discovery('?mood=SEASONS_AND_WEATHER');
    expect(cityIds(seasons)).toEqual([rainyCity.id]);
    expect(seasons.items[0]?.publicStoryCount).toBe(1);
    expect(await discovery('?mood=seasons-and-weather')).toEqual(seasons);

    const solitude = await discovery('?mood=SOLITUDE_AND_ALONENESS');
    expect(cityIds(solitude)).toEqual([solitudeCity.id]);

    // 城市日常 同时属于 CITY_AND_DISTANCE 与 ORDINARY_DAYS，但不属于 SEASONS_AND_WEATHER。
    const ordinary = await discovery('?mood=ORDINARY_DAYS');
    expect(cityIds(ordinary).sort()).toEqual([rainyCity.id, breakfastCity.id].sort());
    for (const item of ordinary.items) {
      expect(item.publicStoryCount).toBe(1);
    }

    // 空白 mood 等价于不筛选。
    const unfiltered = await discovery('?mood=%20%20');
    expect(cityIds(unfiltered).sort()).toEqual(
      [rainyCity.id, solitudeCity.id, breakfastCity.id].sort(),
    );
  });

  it('MAP G-04 mood 过滤后 publicStoryCount 与故事站逐项一致（含 topic 交集）', async () => {
    const author = await register('计数一致');
    const coAuthor = await register('计数一致二');
    const admin = await makeAdmin();
    const cityA = await cityAt(13);
    const cityB = await cityAt(14);

    const rain = await publishStory(author, admin, {
      cityId: cityA.id,
      title: '雨天一段',
      topicTags: ['雨天'],
    });
    const snow = await publishStory(author, admin, {
      cityId: cityA.id,
      title: '雪天一段',
      topicTags: ['雪', '冬天'],
    });
    const daily = await publishStory(coAuthor, admin, {
      cityId: cityA.id,
      title: '日常一段',
      topicTags: ['城市日常'],
    });
    const quiet = await publishStory(coAuthor, admin, {
      cityId: cityB.id,
      title: '安静一段',
      topicTags: ['安静'],
    });

    const seasons = await discovery('?mood=SEASONS_AND_WEATHER');
    expect(cityIds(seasons)).toEqual([cityA.id]);
    expect(seasons.items[0]?.publicStoryCount).toBe(2);

    const station = await publicStories(`?cityId=${cityA.id}&mood=SEASONS_AND_WEATHER&limit=24`);
    expect(station.items.map((item) => item.id).sort()).toEqual([rain.id, snow.id].sort());
    expect(station.items).toHaveLength(seasons.items[0]?.publicStoryCount ?? -1);
    expect(station.items.some((item) => item.id === daily.id)).toBe(false);

    // topic 与 mood 必须同时生效：交集为空时城市消失。
    expect((await discovery('?topic=%E5%9F%8E%E5%B8%82%E6%97%A5%E5%B8%B8&mood=SEASONS_AND_WEATHER')).items).toEqual([]);
    expect(
      (await publicStories(`?topic=${encodeURIComponent('城市日常')}&mood=SEASONS_AND_WEATHER`)).items,
    ).toEqual([]);

    const rainyIntersect = await discovery(
      `?topic=${encodeURIComponent('雨天')}&mood=seasons-and-weather`,
    );
    expect(cityIds(rainyIntersect)).toEqual([cityA.id]);
    expect(rainyIntersect.items[0]?.publicStoryCount).toBe(1);
    const rainyStation = await publicStories(
      `?cityId=${cityA.id}&topic=${encodeURIComponent('雨天')}&mood=seasons-and-weather&limit=24`,
    );
    expect(rainyStation.items.map((item) => item.id)).toEqual([rain.id]);

    const solitude = await discovery('?mood=solitude-and-aloneness');
    expect(cityIds(solitude)).toEqual([cityB.id]);
    const solitudeStation = await publicStories(
      `?cityId=${cityB.id}&mood=solitude-and-aloneness&limit=24`,
    );
    expect(solitudeStation.items.map((item) => item.id)).toEqual([quiet.id]);
    expect(solitudeStation.items).toHaveLength(solitude.items[0]?.publicStoryCount ?? -1);
  });

  it('MAP G-04 非法 mood 在地图与故事站都返回 422 mood:invalid', async () => {
    for (const path of ['/api/v1/discovery/cities', '/api/v1/stories']) {
      const invalid = await server().get(`${path}?mood=NOT_A_MOOD`).expect(422);
      const body = invalid.body as ApiErrorBody;
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(body.details).toEqual(['mood:invalid']);

      const mixedCase = await server().get(`${path}?mood=Seasons-And-Weather`).expect(422);
      expect((mixedCase.body as ApiErrorBody).details).toEqual(['mood:invalid']);

      const tooLong = await server()
        .get(`${path}?mood=${'x'.repeat(41)}`)
        .expect(422);
      expect((tooLong.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }
  });

  it('MAP G-01 mood 过滤与已下架/未过审故事完全隔离，撤回/下架实时扣减', async () => {
    const author = await register('心境隔离');
    const admin = await makeAdmin();
    const city = await cityAt(15);

    // 草稿与待审核的匹配故事绝不进入 mood 过滤结果。
    const draft = await createStory(author, { cityId: city.id, topicTags: ['雨天'] });
    expect((await discovery('?mood=SEASONS_AND_WEATHER')).items).toEqual([]);
    await submitStory(author, draft.id);
    expect((await discovery('?mood=SEASONS_AND_WEATHER')).items).toEqual([]);
    expect((await publicStories('?mood=SEASONS_AND_WEATHER')).items).toEqual([]);

    const first = await publishStory(author, admin, {
      cityId: city.id,
      title: '公开雨天一段',
      topicTags: ['雨天'],
    });
    const second = await publishStory(author, admin, {
      cityId: city.id,
      title: '公开雪天一段',
      topicTags: ['雪'],
    });
    expect((await discovery('?mood=SEASONS_AND_WEATHER')).items[0]?.publicStoryCount).toBe(2);

    await server()
      .post(`/api/v1/stories/${first.id}/withdraw`)
      .set('Cookie', author.cookie)
      .expect(200);
    const afterWithdraw = await discovery('?mood=SEASONS_AND_WEATHER');
    expect(cityIds(afterWithdraw)).toEqual([city.id]);
    expect(afterWithdraw.items[0]?.publicStoryCount).toBe(1);
    const stationAfterWithdraw = await publicStories(
      `?cityId=${city.id}&mood=SEASONS_AND_WEATHER&limit=24`,
    );
    expect(stationAfterWithdraw.items.map((item) => item.id)).toEqual([second.id]);

    await decide(admin, second.id, 'REMOVE');
    expect((await discovery('?mood=SEASONS_AND_WEATHER')).items).toEqual([]);
    expect((await publicStories('?mood=SEASONS_AND_WEATHER')).items).toEqual([]);
    // 未过滤入口同样为空：隔离来自共用公开谓词，而非 mood 特判。
    expect((await discovery()).items).toEqual([]);
  });

  it('MAP G-04 登录态个性化（Mode C 向量段 + 无向量尾段）及 Mode A/B 的 mood 过滤一致', async () => {
    const author = await register('语义心境甲');
    const coAuthor = await register('语义心境乙');
    const admin = await makeAdmin();
    const city = await cityAt(16);

    const rain = await publishStory(author, admin, {
      cityId: city.id,
      title: '语义雨天片段',
      topicTags: ['雨天'],
    });
    const snow = await publishStory(author, admin, {
      cityId: city.id,
      title: '语义雪天片段',
      topicTags: ['雪'],
    });
    const daily = await publishStory(coAuthor, admin, {
      cityId: city.id,
      title: '语义日常片段',
      topicTags: ['城市日常'],
    });

    // 确保 rain 保留 story_embedding，snow 清空为 NULL 以同时覆盖 listPublicByVector 与 listPublicTail。
    const rainVec = await prisma.$queryRaw<Array<{ has: boolean }>>`
      SELECT "story_embedding" IS NOT NULL AS "has" FROM "stories" WHERE "id" = ${rain.id}::uuid`;
    expect(rainVec[0]?.has).toBe(true);
    await prisma.$executeRaw`UPDATE "stories" SET "story_embedding" = NULL WHERE "id" = ${snow.id}::uuid`;

    const viewer = await register('登录读者');
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', viewer.cookie)
      .send({
        cityId: city.id,
        bio: '喜欢在雨天散步，看城市角落的光。',
        encounterPreferences: { participate: true },
      })
      .expect(200);
    await app.get(ProfileService).waitForPendingEmbeddings();

    const cityMemory = await discovery('?mood=SEASONS_AND_WEATHER');
    expect(cityMemory.items.find((item) => item.city.id === city.id)?.publicStoryCount).toBe(2);

    // Mode C：登录用户带 profile_embedding 访问同城 mood 筛选
    const personalized = await server()
      .get(`/api/v1/stories?cityId=${city.id}&mood=SEASONS_AND_WEATHER&limit=24`)
      .set('Cookie', viewer.cookie)
      .expect(200);
    const personalizedIds = (personalized.body as PublicListBody).items.map((item) => item.id);
    expect(personalizedIds).toEqual([rain.id, snow.id]);
    expect(personalizedIds).not.toContain(daily.id);

    // Mode A：q + mood 过滤同时命中向量段与尾段（三篇正文均含「旧书店」，daily 因不符合心境被排除）
    const search = await publicStories(
      `?q=${encodeURIComponent('旧书店')}&mood=SEASONS_AND_WEATHER&limit=24`,
    );
    expect(search.items.map((item) => item.id).sort()).toEqual([rain.id, snow.id].sort());
    expect(search.items.some((item) => item.id === daily.id)).toBe(false);

    // Mode B：similarTo + mood 过滤（排除参照本身，尾段匹配仍保留）
    const similar = await publicStories(
      `?similarTo=${rain.id}&mood=SEASONS_AND_WEATHER&limit=24`,
    );
    expect(similar.items.map((item) => item.id)).toEqual([snow.id]);
  });

  it('MAP G-04 超长 topic（>24 字符）在地图与故事站统一返回 422', async () => {
    const tooLongTopic = encodeURIComponent('x'.repeat(25));
    for (const path of ['/api/v1/discovery/cities', '/api/v1/stories']) {
      const response = await server().get(`${path}?topic=${tooLongTopic}`).expect(422);
      expect((response.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }
  });
});

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { ProfileService } from '../../src/modules/profile/profile.service';
import { ProfileRepository } from '../../src/modules/profile/repositories/profile.repository';
import { EmbeddingService } from '../../src/modules/embedding/embedding.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface ApiErrorBody {
  code: string;
  details?: string[];
}

interface EncounterCard {
  userId: string;
  nickname: string;
  avatar: unknown;
  city: { id: string } | null;
  languages: string[];
  topicTags: string[];
}

interface DailyBody {
  active: boolean;
  reason: string | null;
  cards: EncounterCard[];
  nextCursor: string | null;
}

let sequence = 0;
function email(prefix: string): string {
  sequence += 1;
  return `enc-sem.${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('ENCOUNTER-SEMANTIC · U-07 配额/分页/pgvector 语义与隐私边界（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let cityA: string;
  let cityB: string;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    const cities = (await request(app.getHttpServer()).get('/api/v1/cities').expect(200)).body as Array<{ id: string }>;
    cityA = cities[0]!.id;
    cityB = cities[1]!.id;
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function registerUser(prefix: string): Promise<{ cookie: string; userId: string }> {
    const res = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: email(prefix) }))
      .expect(201);
    const cookie = sessionCookiePair(res);
    const me = await server().get('/api/v1/profile/me').set('Cookie', cookie).expect(200);
    return { cookie, userId: (me.body as { userId: string }).userId };
  }

  function patch(cookie: string, body: object) {
    return server().patch('/api/v1/profile/me').set('Cookie', cookie).send(body);
  }

  async function participating(
    prefix: string,
    cityId: string,
    extra: Record<string, unknown> = {},
  ): Promise<{ cookie: string; userId: string }> {
    const user = await registerUser(prefix);
    await patch(user.cookie, {
      cityId,
      languages: ['zh'],
      topicTags: ['写作'],
      encounterPreferences: { participate: true },
      ...extra,
    }).expect(200);
    return user;
  }

  async function daily(cookie: string): Promise<DailyBody> {
    const res = await server().get('/api/v1/encounters/daily').set('Cookie', cookie).expect(200);
    return res.body as DailyBody;
  }

  async function readVectorState(userId: string): Promise<{ hasVector: boolean; hash: string | null }> {
    const prisma = app.get(PrismaService);
    const rows = await prisma.$queryRaw<Array<{ hasVector: boolean; hash: string | null }>>`
      SELECT profile_embedding IS NOT NULL AS "hasVector", embedding_text_hash AS "hash"
      FROM profiles WHERE user_id = ${userId}::uuid`;
    return rows[0]!;
  }

  it('U-07 偏好每日配额：超限 429、空变更不耗配额、跨天重置', async () => {
    const prisma = app.get(PrismaService);
    const { cookie, userId } = await registerUser('quota');

    // 5 次实际修改（默认配额 5）
    for (let i = 0; i < 5; i += 1) {
      await patch(cookie, { encounterPreferences: { participate: i % 2 === 0 } }).expect(200);
    }
    const limited = await patch(cookie, { encounterPreferences: { participate: false } }).expect(429);
    expect((limited.body as ApiErrorBody).code).toBe('RATE_LIMITED');

    // 与现值相同的空变更不消耗配额、不拒绝
    await patch(cookie, { encounterPreferences: { participate: true } }).expect(200);
    await patch(cookie, { encounterPreferences: {} }).expect(200);
    await patch(cookie, { encounterPreferences: { participate: false } }).expect(429);

    // 配额按用户隔离
    const other = await registerUser('quota-other');
    await patch(other.cookie, { encounterPreferences: { participate: true } }).expect(200);

    // 跨 UTC 自然日重置
    const yesterdayKey = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await prisma.encounterPreference.update({
      where: { userId },
      data: { dailyChangeDate: new Date(`${yesterdayKey}T00:00:00.000Z`) },
    });
    await patch(cookie, { encounterPreferences: { participate: false } }).expect(200);
    let row = await prisma.encounterPreference.findUniqueOrThrow({ where: { userId } });
    expect(row.dailyChangeCount).toBe(1);

    // 集合相同（仅顺序不同）视为空变更
    await patch(cookie, { encounterPreferences: { excludedTopicTags: ['动漫', '魔术'] } }).expect(200);
    await patch(cookie, { encounterPreferences: { excludedTopicTags: ['魔术', '动漫'] } }).expect(200);
    row = await prisma.encounterPreference.findUniqueOrThrow({ where: { userId } });
    expect(row.dailyChangeCount).toBe(2);
  });
  it('U-07 并发偏好修改：users 行锁串行化，成功数恰好等于配额', async () => {
    const prisma = app.get(PrismaService);
    const { cookie, userId } = await registerUser('quota-race');
    const distinctTags = [['动漫'], ['魔术'], ['科幻'], ['幻想'], ['新闻'], ['法律'], ['美容'], ['化妆']];

    const responses = await Promise.all(
      distinctTags.map((tags) => patch(cookie, { encounterPreferences: { excludedTopicTags: tags } })),
    );
    const ok = responses.filter((res) => res.status === 200);
    const limited = responses.filter((res) => res.status === 429);
    expect(ok).toHaveLength(5);
    expect(limited).toHaveLength(3);
    for (const res of limited) {
      expect((res.body as ApiErrorBody).code).toBe('RATE_LIMITED');
    }
    const row = await prisma.encounterPreference.findUniqueOrThrow({ where: { userId } });
    expect(row.dailyChangeCount).toBe(5);
  });

  it('U-07 当日快照 cursor/limit 分页：突破 3 张、第 3 页邀请、非法 cursor/limit 422', async () => {
    const viewer = await participating('pg-v', cityA);
    const others: Array<{ cookie: string; userId: string }> = [];
    for (let i = 0; i < 5; i += 1) {
      others.push(await participating(`pg-c${i}`, cityB));
    }

    const page1 = (
      await server().get('/api/v1/encounters/daily?limit=2').set('Cookie', viewer.cookie).expect(200)
    ).body as DailyBody;
    expect(page1.cards).toHaveLength(2);
    expect(page1.nextCursor).toBeTruthy();

    const pages: DailyBody[] = [page1];
    for (let i = 0; i < 2; i += 1) {
      const prev = pages[pages.length - 1]!;
      pages.push((
        await server()
          .get(`/api/v1/encounters/daily?limit=2&cursor=${encodeURIComponent(prev.nextCursor!)}`)
          .set('Cookie', viewer.cookie)
          .expect(200)
      ).body as DailyBody);
    }
    const page2 = pages[1]!;
    const page3 = pages[2]!;
    expect(page2.cards).toHaveLength(2);
    expect(page2.nextCursor).toBeTruthy();
    expect(page3.cards).toHaveLength(1);
    expect(page3.nextCursor).toBeNull();

    const all = [...page1.cards, ...page2.cards, ...page3.cards].map((c) => c.userId);
    expect(new Set(all).size).toBe(5);
    expect(new Set(all)).toEqual(new Set(others.map((o) => o.userId)));
    // 分页卡白名单零泄漏
    for (const card of [...page1.cards, ...page2.cards, ...page3.cards]) {
      expect(Object.keys(card).sort()).toEqual(['avatar', 'city', 'languages', 'nickname', 'topicTags', 'userId']);
    }

    // 第 3 页（分页加载的卡片）也能正常发起共途邀请
    const lastId = page3.cards[0]!.userId;
    await server()
      .post('/api/v1/encounters/invitations')
      .set('Cookie', viewer.cookie)
      .send({ counterpartId: lastId, topic: '分页邀请' })
      .expect(201);

    // 非法 cursor / limit → 422
    const bad = await server()
      .get('/api/v1/encounters/daily?cursor=not-a-cursor')
      .set('Cookie', viewer.cookie)
      .expect(422);
    expect((bad.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    await server().get('/api/v1/encounters/daily?limit=0').set('Cookie', viewer.cookie).expect(422);
    await server().get('/api/v1/encounters/daily?limit=51').set('Cookie', viewer.cookie).expect(422);
    await server().get('/api/v1/encounters/daily?limit=abc').set('Cookie', viewer.cookie).expect(422);

    // 跨天游标 → 422
    const staleCursor = Buffer.from(`2020-01-01|0|${others[0]!.userId}`, 'utf8').toString('base64url');
    await server()
      .get(`/api/v1/encounters/daily?cursor=${staleCursor}`)
      .set('Cookie', viewer.cookie)
      .expect(422);

    // 前导零 rank / 大写 UUID / 尾部垃圾 → 422（规范往返校验）
    const todayKey = new Date().toISOString().slice(0, 10);
    const id = others[0]!.userId;
    for (const payload of [
      `${todayKey}|00|${id}`,
      `${todayKey}|0|${id.toUpperCase()}`,
      `${todayKey}|0|${id}|extra`,
    ]) {
      const cursor = Buffer.from(payload, 'utf8').toString('base64url');
      await server()
        .get(`/api/v1/encounters/daily?cursor=${cursor}`)
        .set('Cookie', viewer.cookie)
        .expect(422);
    }
  });
  it('U-07 并发首次生成当日快照：行锁幂等，排序一致且无重复落库', async () => {
    const prisma = app.get(PrismaService);
    const viewer = await participating('snap-v', cityA);
    const others: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      others.push((await participating(`snap-c${i}`, cityB)).userId);
    }

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        server().get('/api/v1/encounters/daily').set('Cookie', viewer.cookie).expect(200),
      ),
    );
    const orders = responses.map((res) => (res.body as DailyBody).cards.map((c) => c.userId));
    for (const order of orders) {
      expect(order).toEqual(orders[0]);
      expect(new Set(order)).toEqual(new Set(others));
    }
    const shownOn = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    const count = await prisma.encounterView.count({ where: { viewerId: viewer.userId, shownOn } });
    expect(count).toBe(4);
  });

  it('U-07 真实 pgvector 语义排序：bio 语义相近靠前，无向量降级 Jaccard', async () => {
    const prisma = app.get(PrismaService);
    const profiles = app.get(ProfileService);
    const viewer = await participating('sem-v', cityA, {
      bio: '喜欢在雨天散步，看城市角落的光。',
      topicTags: ['写作', '大自然'],
    });
    const semanticNear = await participating('sem-near', cityB, {
      bio: '阴雨天出门漫步，记录街巷里的光影。',
      topicTags: ['写作'],
    });
    const tagNear = await participating('sem-tag', cityB, {
      bio: '最近沉迷编程和棋盘游戏，周末都在写代码。',
      topicTags: ['写作', '大自然'],
    });
    await profiles.waitForPendingEmbeddings();

    // 真实 <=> 余弦：语义相近者 [0,1] 且显著高于语义远者
    const sims = await prisma.$queryRaw<Array<{ near: number; far: number }>>`
      SELECT
        (SELECT 1 - (a.profile_embedding <=> v.profile_embedding)
         FROM profiles a, profiles v
         WHERE a.user_id = ${semanticNear.userId}::uuid AND v.user_id = ${viewer.userId}::uuid) AS near,
        (SELECT 1 - (a.profile_embedding <=> v.profile_embedding)
         FROM profiles a, profiles v
         WHERE a.user_id = ${tagNear.userId}::uuid AND v.user_id = ${viewer.userId}::uuid) AS far`;
    expect(sims[0]!.near).toBeGreaterThan(sims[0]!.far);
    expect(sims[0]!.near).toBeLessThanOrEqual(1);
    expect(sims[0]!.far).toBeGreaterThanOrEqual(0);

    // topicTags 重合更低但 bio 语义相近者排第一（余弦替代 Jaccard）
    const res = await daily(viewer.cookie);
    expect(res.cards.map((c) => c.userId)).toEqual([semanticNear.userId, tagNear.userId]);
    expect(JSON.stringify(res)).not.toMatch(/similarity|score|lastActiveAt|replyRate/i);

    // 无向量降级 Jaccard：清空两个候选向量后，标签全重合者靠前
    await prisma.$executeRaw`
      UPDATE profiles SET profile_embedding = NULL
      WHERE user_id IN (${semanticNear.userId}::uuid, ${tagNear.userId}::uuid)`;
    const viewer2 = await participating('sem-v2', cityA, {
      bio: '喜欢在雨天散步，看城市角落的光。',
      topicTags: ['写作', '大自然'],
    });
    await profiles.waitForPendingEmbeddings();
    const res2 = await daily(viewer2.cookie);
    const ids2 = res2.cards.map((c) => c.userId);
    expect(ids2).toContain(tagNear.userId);
    expect(ids2).toContain(semanticNear.userId);
    expect(ids2.indexOf(tagNear.userId)).toBeLessThan(ids2.indexOf(semanticNear.userId));
  });
  it('U-07 方案 A：topicTags 零重合但 bio 语义相近可召回并排第一；排除标签仍硬过滤', async () => {
    const profiles = app.get(ProfileService);
    const viewer = await participating('zo-v', cityA, {
      bio: '喜欢在雨天散步，看城市角落的光。',
      topicTags: ['写作', '大自然'],
    });
    const zeroOverlap = await participating('zo-sem', cityB, {
      bio: '阴雨天出门漫步，记录街巷里的光影。',
      topicTags: ['编程'],
    });
    const fullOverlap = await participating('zo-tag', cityB, {
      bio: '最近沉迷编程和棋盘游戏，周末都在写代码。',
      topicTags: ['写作', '大自然'],
    });
    await profiles.waitForPendingEmbeddings();

    const res = await daily(viewer.cookie);
    const ids = res.cards.map((c) => c.userId);
    expect(ids).toContain(zeroOverlap.userId);
    expect(ids).toContain(fullOverlap.userId);
    expect(ids[0]).toBe(zeroOverlap.userId);

    // excludedTopicTags 双向硬过滤保留：排除「编程」后零重合候选被过滤
    const viewer2 = await participating('zo-v2', cityA, {
      bio: '喜欢在雨天散步，看城市角落的光。',
      topicTags: ['写作', '大自然'],
      encounterPreferences: { participate: true, excludedTopicTags: ['编程'] },
    });
    await profiles.waitForPendingEmbeddings();
    const res2 = await daily(viewer2.cookie);
    expect(res2.cards.map((c) => c.userId)).not.toContain(zeroOverlap.userId);
    expect(res2.cards.map((c) => c.userId)).toContain(fullOverlap.userId);
  });

  it('U-07 异步向量刷新：hash 去重、变更重算、空文本清 NULL', async () => {
    const profiles = app.get(ProfileService);
    const embeddings = app.get(EmbeddingService);
    const spy = vi.spyOn(embeddings, 'embedPublicProfile');
    const { cookie, userId } = await registerUser('emb');
    await patch(cookie, { encounterPreferences: { participate: true } }).expect(200);

    await patch(cookie, { bio: '喜欢雨天的慢信' }).expect(200);
    await profiles.waitForPendingEmbeddings();
    const first = await readVectorState(userId);
    expect(first.hasVector).toBe(true);
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
    const callsAfterFirst = spy.mock.calls.length;
    expect(callsAfterFirst).toBeGreaterThan(0);

    // 相同 bio 重复保存 → hash 未变，跳过向量计算
    await patch(cookie, { bio: '喜欢雨天的慢信' }).expect(200);
    await profiles.waitForPendingEmbeddings();
    expect(spy.mock.calls.length).toBe(callsAfterFirst);
    expect((await readVectorState(userId)).hash).toBe(first.hash);

    // bio 变更 → 重算且 hash 变化
    await patch(cookie, { bio: '喜欢晴天的海' }).expect(200);
    await profiles.waitForPendingEmbeddings();
    expect(spy.mock.calls.length).toBe(callsAfterFirst + 1);
    const second = await readVectorState(userId);
    expect(second.hasVector).toBe(true);
    expect(second.hash).not.toBe(first.hash);

    // 清空 bio → 向量与哈希置 NULL
    await patch(cookie, { bio: null }).expect(200);
    await profiles.waitForPendingEmbeddings();
    const cleared = await readVectorState(userId);
    expect(cleared.hasVector).toBe(false);
    expect(cleared.hash).toBeNull();

    // 仅 topicTags/languages 也触发刷新（公开匹配文本非空）
    await patch(cookie, { topicTags: ['写作'], languages: ['zh'] }).expect(200);
    await profiles.waitForPendingEmbeddings();
    const tagsOnly = await readVectorState(userId);
    expect(tagsOnly.hasVector).toBe(true);
    expect(tagsOnly.hash).toMatch(/^[0-9a-f]{64}$/);

    spy.mockRestore();
  });

  it('U-07 乱序写回防护：字段一致性条件丢弃过期异步任务', async () => {
    const profiles = app.get(ProfileService);
    const repository = app.get(ProfileRepository);
    const embeddings = app.get(EmbeddingService);
    const user = await participating('stale-wb', cityA, { bio: '当前简介' });
    await profiles.waitForPendingEmbeddings();
    const before = await readVectorState(user.userId);
    expect(before.hasVector).toBe(true);

    const staleLiteral = embeddings.formatVectorLiteral(await embeddings.embedPublicText('过期任务的向量'));
    const staleHash = 'f'.repeat(64);
    const currentFields = { bio: '当前简介', topicTags: ['写作'], languages: ['zh'] };
    const staleFields = { bio: '过期简介', topicTags: ['写作'], languages: ['zh'] };

    // 过期 expected（bio 已不一致）→ 写回被丢弃
    await repository.updateEmbedding(user.userId, staleLiteral, staleHash, staleFields);
    expect((await readVectorState(user.userId)).hash).toBe(before.hash);
    // 过期 expected 的清空同样被丢弃
    await repository.updateEmbedding(user.userId, null, null, staleFields);
    expect((await readVectorState(user.userId)).hasVector).toBe(true);

    // 字段一致的写回正常生效
    await repository.updateEmbedding(user.userId, staleLiteral, staleHash, currentFields);
    const after = await readVectorState(user.userId);
    expect(after.hash).toBe(staleHash);
    expect(after.hasVector).toBe(true);
  });

  it('U-07 零向量 NaN 防护：非拉丁脚本恒单位向量；注入零向量不被余弦召回', async () => {
    const prisma = app.get(PrismaService);
    const profiles = app.get(ProfileService);
    const repository = app.get(ProfileRepository);

    // 假名/谚文/西里尔/阿文/emoji 名片：向量非空且自距离为 0（非 NaN）
    const scripts = ['かなのみテスト', '한국어 테스트', 'Привет мир', 'مرحبا بالعالم', '🌧️🚶✨'];
    const scriptUsers: Array<{ userId: string }> = [];
    for (let i = 0; i < scripts.length; i += 1) {
      scriptUsers.push(await participating(`script-${i}`, cityB, { bio: scripts[i] }));
    }
    await profiles.waitForPendingEmbeddings();
    for (const user of scriptUsers) {
      const rows = await prisma.$queryRaw<Array<{ ok: boolean }>>`
        SELECT profile_embedding IS NOT NULL
          AND (profile_embedding <=> profile_embedding) = 0 AS "ok"
        FROM profiles WHERE user_id = ${user.userId}::uuid`;
      expect(rows[0]!.ok).toBe(true);
    }

    // 注入全零向量：余弦查询必须排除（NaN 距离不得被 LEAST 抬升为满分）
    const viewer = await participating('nan-v', cityA, {
      bio: '喜欢在雨天散步，看城市角落的光。',
      topicTags: ['写作', '大自然'],
    });
    const zeroUser = await participating('nan-zero', cityB, { topicTags: ['写作', '大自然'] });
    await profiles.waitForPendingEmbeddings();
    const zeroLiteral = `[${new Array(1536).fill(0).join(',')}]`;
    await prisma.$executeRaw`
      UPDATE profiles SET profile_embedding = ${zeroLiteral}::vector WHERE user_id = ${zeroUser.userId}::uuid`;
    const sims = await repository.findProfileCosineSimilarities(viewer.userId, [zeroUser.userId]);
    expect(sims.has(zeroUser.userId)).toBe(false);

    // 推荐不崩溃：零向量候选降级 Jaccard 仍可召回
    const res = await daily(viewer.cookie);
    expect(res.active).toBe(true);
    expect(res.cards.map((c) => c.userId)).toContain(zeroUser.userId);
  });

  it('U-07 participate 隐私门控：关闭参与绝不向量化，开启补算、关闭清 NULL', async () => {
    const profiles = app.get(ProfileService);
    const embeddings = app.get(EmbeddingService);
    const spy = vi.spyOn(embeddings, 'embedPublicProfile');
    const { cookie, userId } = await registerUser('privacy');

    // 未参与：改 bio 不触发任何 EmbeddingService 计算
    await patch(cookie, { bio: '未参与时的简介' }).expect(200);
    await profiles.waitForPendingEmbeddings();
    expect(spy).not.toHaveBeenCalled();
    const initial = await readVectorState(userId);
    expect(initial.hasVector).toBe(false);
    expect(initial.hash).toBeNull();

    // 开启参与（本请求未改 bio）→ 按当前名片字段补算
    await patch(cookie, { encounterPreferences: { participate: true } }).expect(200);
    await profiles.waitForPendingEmbeddings();
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await readVectorState(userId)).hasVector).toBe(true);

    // 关闭参与 → 不调用 EmbeddingService，异步清 NULL
    spy.mockClear();
    await patch(cookie, { encounterPreferences: { participate: false } }).expect(200);
    await profiles.waitForPendingEmbeddings();
    expect(spy).not.toHaveBeenCalled();
    const cleared = await readVectorState(userId);
    expect(cleared.hasVector).toBe(false);
    expect(cleared.hash).toBeNull();

    // 关闭期间再改 bio → 仍不向量化
    await patch(cookie, { bio: '关闭参与后改简介' }).expect(200);
    await profiles.waitForPendingEmbeddings();
    expect(spy).not.toHaveBeenCalled();
    expect((await readVectorState(userId)).hasVector).toBe(false);

    spy.mockRestore();
  });
});
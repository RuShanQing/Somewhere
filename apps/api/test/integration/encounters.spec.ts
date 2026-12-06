import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { PostcardReader } from '../../src/modules/postcard/postcard-reader.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  seedPassage,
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
  gender?: unknown;
  ageBand?: unknown;
  receptionMode?: unknown;
  email?: unknown;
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
  return `enc.${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('ENCOUNTER · 相遇推荐与偏好（真实 PostgreSQL）', () => {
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

  it('AC-11 偏好保存/读取；词表/范围/上限非法 422', async () => {
    const { cookie } = await registerUser('prefs');
    const saved = await patch(cookie, {
      languages: ['zh', 'en'],
      topicTags: ['写作', '编程'],
      gender: 'FEMALE',
      ageBand: 'AGE_25_34',
      encounterPreferences: {
        participate: true,
        genderRange: ['MALE'],
        ageBandRange: ['AGE_25_34', 'AGE_35_44'],
        excludedCityIds: [cityB],
      },
    }).expect(200);
    const body = saved.body as {
      languages: string[];
      topicTags: string[];
      gender: string;
      ageBand: string;
      encounterPreferences: { participate: boolean; genderRange: string[]; excludedCityIds: string[] };
    };
    expect(body.languages).toEqual(['zh', 'en']);
    expect(body.gender).toBe('FEMALE');
    expect(body.encounterPreferences.participate).toBe(true);
    expect(body.encounterPreferences.genderRange).toEqual(['MALE']);
    expect(body.encounterPreferences.excludedCityIds).toEqual([cityB]);

    expect((await patch(cookie, { languages: ['xx'] })).status).toBe(422);
    expect((await patch(cookie, { topicTags: ['不存在'] })).status).toBe(422);
    // 词表已从文学心境词换成通用兴趣词，旧词与未知词一样被拒绝
    expect((await patch(cookie, { topicTags: ['城市日常'] })).status).toBe(422);
    expect((await patch(cookie, { gender: 'ALIEN' })).status).toBe(422);
    expect((await patch(cookie, { encounterPreferences: { genderRange: ['ALIEN'] } })).status).toBe(422);
    expect((await patch(cookie, { languages: ['zh', 'en', 'ja', 'ko', 'es', 'fr'] })).status).toBe(422);
    expect((await patch(cookie, { encounterPreferences: { excludedCityIds: ['not-uuid'] } })).status).toBe(422);
  });

  it('AC-13/14 休眠原因与双向开关；偏好保留', async () => {
    const { cookie } = await registerUser('dormant');
    // 未参与
    let body = await daily(cookie);
    expect(body.active).toBe(false);
    expect(body.reason).toBe('NOT_PARTICIPATING');

    // 参与但无城市
    await patch(cookie, { encounterPreferences: { participate: true } }).expect(200);
    body = await daily(cookie);
    expect(body.reason).toBe('NO_CITY');

    // 有城市但 RESTING
    await patch(cookie, { cityId: cityA, receptionMode: 'RESTING' }).expect(200);
    body = await daily(cookie);
    expect(body.reason).toBe('NOT_OPEN');

    // 恢复 OPEN → 活跃
    await patch(cookie, { receptionMode: 'OPEN' }).expect(200);
    body = await daily(cookie);
    expect(body.active).toBe(true);

    // 关闭参与 → 休眠且偏好保留
    await patch(cookie, { encounterPreferences: { participate: false } }).expect(200);
    body = await daily(cookie);
    expect(body.reason).toBe('NOT_PARTICIPATING');
    const me = await server().get('/api/v1/profile/me').set('Cookie', cookie).expect(200);
    expect((me.body as { city: { id: string } }).city.id).toBe(cityA);
  });

  it('AC-15/16/18 推荐互相可见、当日快照确定性、突破 3 张、字段白名单', async () => {
    const viewer = await participating('viewer', cityA);
    await participating('c1', cityB);
    await participating('c2', cityB);
    await participating('c3', cityB);
    await participating('c4', cityB); // U-07：不再硬截断 3 张

    const first = await daily(viewer.cookie);
    expect(first.active).toBe(true);
    expect(first.cards).toHaveLength(4);
    expect(first.nextCursor).toBeNull();
    const ids = first.cards.map((c) => c.userId);
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain(viewer.userId);

    // 当日刷新不变
    const second = await daily(viewer.cookie);
    expect(second.cards.map((c) => c.userId)).toEqual(ids);

    // 字段白名单：无 gender/ageBand/receptionMode/email
    for (const card of first.cards) {
      expect(Object.keys(card).sort()).toEqual(['avatar', 'city', 'languages', 'nickname', 'topicTags', 'userId']);
      expect(card.gender).toBeUndefined();
      expect(card.ageBand).toBeUndefined();
      expect(card.email).toBeUndefined();
    }
  });

  it('AC-13 双向：仅两个参与用户时互相可见', async () => {
    const a = await participating('bi-a', cityA);
    const b = await participating('bi-b', cityB);
    expect((await daily(a.cookie)).cards.map((c) => c.userId)).toEqual([b.userId]);
    expect((await daily(b.cookie)).cards.map((c) => c.userId)).toEqual([a.userId]);
  });

  it('AC-15 语言/性别/年龄/排除地区硬过滤；话题零重合不再硬过滤（方案 A）', async () => {
    const viewer = await participating('v', cityA, {
      languages: ['zh'],
      topicTags: ['写作'],
      encounterPreferences: { participate: true, genderRange: ['FEMALE'], ageBandRange: ['AGE_25_34'] },
    });
    const base = { topicTags: ['写作'] };
    // 匹配：女，25–34，zh，写作
    const match = await participating('match', cityB, { ...base, gender: 'FEMALE', ageBand: 'AGE_25_34' });
    // 语言不符
    const lang = await participating('lang', cityB, { ...base, gender: 'FEMALE', ageBand: 'AGE_25_34', languages: ['en'] });
    // 性别不符
    const gender = await participating('gender', cityB, { ...base, gender: 'MALE', ageBand: 'AGE_25_34' });
    // 性别未填（不穿透范围）
    const nogender = await participating('nogender', cityB, { ...base, ageBand: 'AGE_25_34' });
    // 年龄不符
    const age = await participating('age', cityB, { ...base, gender: 'FEMALE', ageBand: 'AGE_35_44' });
    // 话题零重合：U-07 方案 A 不再硬过滤，可被召回（语义排序见 encounters-semantic.spec.ts）
    const topicZero = await participating('topic', cityB, { gender: 'FEMALE', ageBand: 'AGE_25_34', topicTags: ['编程'] });

    const body = await daily(viewer.cookie);
    const ids = body.cards.map((c) => c.userId);
    expect(ids).toContain(match.userId);
    expect(ids).toContain(topicZero.userId);
    expect(ids[0]).toBe(match.userId);
    for (const filtered of [lang, gender, nogender, age]) {
      expect(ids).not.toContain(filtered.userId);
    }

    // 排除地区单向：viewer2 排除 cityB → 看不到 match
    const viewer2 = await participating('v2', cityA, {
      languages: ['zh'],
      topicTags: ['写作'],
      encounterPreferences: { participate: true, excludedCityIds: [cityB] },
    });
    const body2 = await daily(viewer2.cookie);
    expect(body2.cards.map((c) => c.userId)).not.toContain(match.userId);
  });

  it('AC-15/23 封锁双向排除，解除后恢复', async () => {
    const viewer = await participating('bv', cityA);
    const other = await participating('bo', cityB);
    expect((await daily(viewer.cookie)).cards.map((c) => c.userId)).toContain(other.userId);

    await server().post('/api/v1/safety/blocks').set('Cookie', viewer.cookie).send({ userId: other.userId }).expect(200);
    expect((await daily(viewer.cookie)).cards.map((c) => c.userId)).not.toContain(other.userId);
    // 对方也看不到 viewer
    expect((await daily(other.cookie)).cards.map((c) => c.userId)).not.toContain(viewer.userId);

    await server().delete(`/api/v1/safety/blocks/${other.userId}`).set('Cookie', viewer.cookie).expect(204);
    // 解除后当日已选记录可能已移除 other；用新 viewer 验证恢复
    const viewer2 = await participating('bv2', cityA);
    expect((await daily(viewer2.cookie)).cards.map((c) => c.userId)).toContain(other.userId);
  });

  it('AC-15 未归档共途排除', async () => {
    const viewer = await participating('pv', cityA);
    const other = await participating('po', cityB);
    await seedPassage(app, {
      topic: '已有共途',
      participants: [{ userId: viewer.userId }, { userId: other.userId }],
    });
    expect((await daily(viewer.cookie)).cards.map((c) => c.userId)).not.toContain(other.userId);
  });

  it('AC-19/20/21 相遇邀请：防枚举、资格、限额共享、接受创建共途', async () => {
    const viewer = await participating('iv', cityA);
    const other = await participating('io', cityB);
    const t1 = await participating('t1', cityB);
    const t2 = await participating('t2', cityB);
    const dailyBody = await daily(viewer.cookie);
    expect(dailyBody.cards).toHaveLength(3);
    expect(dailyBody.cards.map((c) => c.userId)).toContain(other.userId);

    // 非当日推荐卡 → 404
    const stranger = await registerUser('stranger');
    const notRecommended = await server()
      .post('/api/v1/encounters/invitations')
      .set('Cookie', viewer.cookie)
      .send({ counterpartId: stranger.userId, topic: '你好' })
      .expect(404);
    expect((notRecommended.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    // 主题非法 → 422
    await server().post('/api/v1/encounters/invitations').set('Cookie', viewer.cookie)
      .send({ counterpartId: other.userId, topic: '   ' }).expect(422);

    // 正常邀请 → 201（viewer 第 1 次）
    const created = await server().post('/api/v1/encounters/invitations').set('Cookie', viewer.cookie)
      .send({ counterpartId: other.userId, topic: '交换一个雨天' }).expect(201);
    const invitationId = (created.body as { id: string }).id;

    // 邀请后 other 从 viewer 当日推荐移除（PENDING 排除）
    expect((await daily(viewer.cookie)).cards.map((c) => c.userId)).not.toContain(other.userId);

    // 接受 → 创建共途
    const accepted = await server().post(`/api/v1/invitations/${invitationId}/accept`).set('Cookie', other.cookie).expect(200);
    expect((accepted.body as { progressStatus: string }).progressStatus).toBe('ACTIVE');

    // 每日限额共享：t1 为第 2 次（201），t2 为第 3 次（429）；t1/t2 仍在当日已选记录中
    await server().post('/api/v1/encounters/invitations').set('Cookie', viewer.cookie).send({ counterpartId: t1.userId, topic: '一' }).expect(201);
    const limited = await server().post('/api/v1/encounters/invitations').set('Cookie', viewer.cookie).send({ counterpartId: t2.userId, topic: '二' }).expect(429);
    expect((limited.body as ApiErrorBody).code).toBe('RATE_LIMITED');
  });

  it('AC-17 拒绝后双向永久排除', async () => {
    const viewer = await participating('dv', cityA);
    const other = await participating('do', cityB);
    const created = await server().post('/api/v1/encounters/invitations').set('Cookie', viewer.cookie)
      .send({ counterpartId: other.userId, topic: '你好' }).expect(201);
    const invitationId = (created.body as { id: string }).id;
    await server().post(`/api/v1/invitations/${invitationId}/decline`).set('Cookie', other.cookie).expect(200);

    // viewer 当日推荐移除 other（拒绝排除）
    expect((await daily(viewer.cookie)).cards.map((c) => c.userId)).not.toContain(other.userId);
    // other 也看不到 viewer（双向）
    expect((await daily(other.cookie)).cards.map((c) => c.userId)).not.toContain(viewer.userId);
  });

  it('AC-12 推荐卡与公开故事不含 gender/ageBand', async () => {
    const viewer = await participating('gv', cityA, { gender: 'MALE', ageBand: 'AGE_25_34' });
    await participating('go', cityB, { gender: 'FEMALE', ageBand: 'AGE_35_44' });
    const body = await daily(viewer.cookie);
    for (const card of body.cards) {
      expect(card).not.toHaveProperty('gender');
      expect(card).not.toHaveProperty('ageBand');
    }
  });

  it('AC-24 邀请来源一致性约束：相遇邀请 source=ENCOUNTER 且无故事/续程', async () => {
    const viewer = await participating('sv', cityA);
    const other = await participating('so', cityB);
    await daily(viewer.cookie);
    const created = await server().post('/api/v1/encounters/invitations').set('Cookie', viewer.cookie)
      .send({ counterpartId: other.userId, topic: '来源验证' }).expect(201);
    const invitationId = (created.body as { id: string }).id;

    const list = await server().get('/api/v1/invitations').set('Cookie', other.cookie).expect(200);
    const incoming = (list.body as { incoming: Array<{ id: string; source: string; kind: string; story: unknown; previousPassage: unknown }> }).incoming;
    const invitation = incoming.find((item) => item.id === invitationId)!;
    expect(invitation.source).toBe('ENCOUNTER');
    expect(invitation.kind).toBe('ONE_OFF');
    expect(invitation.story).toBeNull();
    expect(invitation.previousPassage).toBeNull();
  });

  it('PASS3-01 相遇邀请支持选择 ONGOING，拒绝 SEASONAL，接受后按所选类型建程', async () => {
    const viewer = await participating('kv', cityA);
    const other = await participating('ko', cityB);
    await daily(viewer.cookie);

    await server()
      .post('/api/v1/encounters/invitations')
      .set('Cookie', viewer.cookie)
      .send({ counterpartId: other.userId, topic: '非法类型', kind: 'SEASONAL' })
      .expect(422);

    const created = await server()
      .post('/api/v1/encounters/invitations')
      .set('Cookie', viewer.cookie)
      .send({ counterpartId: other.userId, topic: '持续相遇', kind: 'ONGOING' })
      .expect(201);
    const invitationId = (created.body as { id: string }).id;

    const list = await server().get('/api/v1/invitations').set('Cookie', other.cookie).expect(200);
    const incoming = (list.body as { incoming: Array<{ id: string; kind: string }> }).incoming;
    expect(incoming.find((item) => item.id === invitationId)?.kind).toBe('ONGOING');

    const accepted = await server()
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set('Cookie', other.cookie)
      .expect(200);
    expect((accepted.body as { kind: string }).kind).toBe('ONGOING');
  });

  it('OL-01 会话鉴权按 >=15 分钟节流异步更新 last_active_at 且永不对外暴露', async () => {
    const prisma = app.get(PrismaService);
    const user = await registerUser('activity');

    const initial = await prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(initial.lastActiveAt).toBeInstanceOf(Date);

    // 5 分钟前：在 15 分钟节流窗内，鉴权不应改写 last_active_at
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    await prisma.user.update({ where: { id: user.userId }, data: { lastActiveAt: fiveMinAgo } });
    const me1 = await server().get('/api/v1/profile/me').set('Cookie', user.cookie).expect(200);
    expect(me1.body).not.toHaveProperty('lastActiveAt');
    expect(me1.body).not.toHaveProperty('last_active_at');
    await new Promise((r) => setTimeout(r, 80));
    const afterFresh = await prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(afterFresh.lastActiveAt?.getTime()).toBe(fiveMinAgo.getTime());

    // 20 分钟前：超出 15 分钟节流窗，鉴权应异步更新 last_active_at
    const twentyMinAgo = new Date(Date.now() - 20 * 60 * 1000);
    await prisma.user.update({ where: { id: user.userId }, data: { lastActiveAt: twentyMinAgo } });
    await server().get('/api/v1/profile/me').set('Cookie', user.cookie).expect(200);

    let updated: Date | null = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const row = await prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
      if (row.lastActiveAt && row.lastActiveAt.getTime() > twentyMinAgo.getTime()) {
        updated = row.lastActiveAt;
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(updated).not.toBeNull();
    expect((updated as Date).getTime()).toBeGreaterThan(Date.now() - 60 * 1000);

    // last_active_at 为 NULL 时同样补写
    await prisma.user.update({ where: { id: user.userId }, data: { lastActiveAt: null } });
    const authMe = await server().get('/api/v1/auth/me').set('Cookie', user.cookie).expect(200);
    expect(authMe.body).not.toHaveProperty('lastActiveAt');

    let refilled: Date | null = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const row = await prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
      if (row.lastActiveAt !== null) {
        refilled = row.lastActiveAt;
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(refilled).not.toBeNull();
  });

  it('OL-01 14 天活跃硬过滤与双向排除标签过滤', async () => {
    const prisma = app.get(PrismaService);
    const dayMs = 24 * 60 * 60 * 1000;

    const viewer = await participating('ol-filter-v', cityA, {
      topicTags: ['写作', '诗'],
      encounterPreferences: { participate: true, excludedTopicTags: ['动漫'] },
    });

    const activeOk = await participating('ol-active-ok', cityB, {
      topicTags: ['写作', '设计'],
    });
    await prisma.user.update({
      where: { id: activeOk.userId },
      data: { lastActiveAt: new Date(Date.now() - 13 * dayMs) },
    });

    const inactiveOld = await participating('ol-inactive-old', cityB, {
      topicTags: ['写作', '诗'],
    });
    await prisma.user.update({
      where: { id: inactiveOld.userId },
      data: { lastActiveAt: new Date(Date.now() - 15 * dayMs) },
    });

    const inactiveNull = await participating('ol-inactive-null', cityB, {
      topicTags: ['写作', '诗'],
    });
    await prisma.user.update({
      where: { id: inactiveNull.userId },
      data: { lastActiveAt: null },
    });

    await participating('ol-excluded-by-viewer', cityB, {
      topicTags: ['写作', '动漫'],
    });

    await participating('ol-excludes-viewer', cityB, {
      topicTags: ['写作'],
      encounterPreferences: { participate: true, excludedTopicTags: ['诗'] },
    });

    const res = await daily(viewer.cookie);
    expect(res.cards.map((c) => c.userId)).toEqual([activeOk.userId]);
  });

  it('OL-01 两阶段软排序与 PostcardReader.listReplyHealthMetrics 匿名统计（不读正文、不泄分）', async () => {
    const prisma = app.get(PrismaService);
    const dayMs = 24 * 60 * 60 * 1000;
    const now = new Date();

    const viewer = await participating('ol-rank-v', cityA, {
      topicTags: ['写作', '编程', '设计', '哲学'],
    });
    const senderHelper = await registerUser('ol-rank-helper');

    const bestInterest = await participating('ol-best', cityB, {
      topicTags: ['写作', '编程', '设计', '哲学'],
    });
    const healthyResponder = await participating('ol-healthy', cityB, {
      topicTags: ['写作', '编程', '设计'],
    });
    const freshNewcomer = await participating('ol-newcomer', cityB, {
      topicTags: ['写作', '编程', '设计'],
    });
    const silentVeteran = await participating('ol-silent', cityB, {
      topicTags: ['写作', '编程', '设计'],
    });
    const lowOverlapStale = await participating('ol-stale', cityB, {
      topicTags: ['写作', '气候', '魔术', '化妆', '美容'],
    });
    await prisma.user.update({
      where: { id: lowOverlapStale.userId },
      data: { lastActiveAt: new Date(now.getTime() - 13 * dayMs) },
    });

    // healthyResponder 收到 4 封已送达明信片并全部回复（3 封直接回信 + 1 封同共途往来）
    for (let i = 0; i < 3; i += 1) {
      const receivedId = randomUUID();
      await prisma.postcard.create({
        data: {
          id: receivedId,
          senderId: senderHelper.userId,
          receiverId: healthyResponder.userId,
          body: 'SECRET_RECEIVED_BODY_SHOULD_NEVER_LEAK',
          status: 'DELIVERED',
          originCityId: cityA,
          destinationCityId: cityB,
          sentAt: new Date(now.getTime() - 3 * dayMs),
          deliverAt: new Date(now.getTime() - 2 * dayMs),
          deliveredAt: new Date(now.getTime() - 2 * dayMs),
        },
      });
      await prisma.postcard.create({
        data: {
          id: randomUUID(),
          senderId: healthyResponder.userId,
          receiverId: senderHelper.userId,
          replyToPostcardId: receivedId,
          body: 'SECRET_REPLY_BODY',
          status: 'IN_TRANSIT',
          originCityId: cityB,
          destinationCityId: cityA,
          sentAt: new Date(now.getTime() - dayMs),
          deliverAt: new Date(now.getTime() + dayMs),
        },
      });
    }
    const helperPassage = await seedPassage(app, {
      topic: '同程互寄验证',
      participants: [{ userId: senderHelper.userId }, { userId: healthyResponder.userId }],
    });
    await prisma.postcard.create({
      data: {
        id: randomUUID(),
        senderId: senderHelper.userId,
        receiverId: healthyResponder.userId,
        passageId: helperPassage.id,
        body: 'PASSAGE_INBOUND_BODY',
        status: 'DELIVERED',
        originCityId: cityA,
        destinationCityId: cityB,
        sentAt: new Date(now.getTime() - 3 * dayMs),
        deliverAt: new Date(now.getTime() - 2 * dayMs),
        deliveredAt: new Date(now.getTime() - 2 * dayMs),
      },
    });
    await prisma.postcard.create({
      data: {
        id: randomUUID(),
        senderId: healthyResponder.userId,
        receiverId: senderHelper.userId,
        passageId: helperPassage.id,
        body: 'PASSAGE_RECIPROCAL_BODY',
        status: 'DELIVERED',
        originCityId: cityB,
        destinationCityId: cityA,
        sentAt: new Date(now.getTime() - dayMs),
        deliverAt: new Date(now.getTime() - 1000),
        deliveredAt: new Date(now.getTime() - 1000),
      },
    });
    // 追加 1 封 IN_TRANSIT 与 1 封 RESTRICTED 收件，不应计入 healthyResponder 分母
    await prisma.postcard.create({
      data: {
        id: randomUUID(),
        senderId: senderHelper.userId,
        receiverId: healthyResponder.userId,
        body: 'IN_TRANSIT_IGNORED',
        status: 'IN_TRANSIT',
        originCityId: cityA,
        destinationCityId: cityB,
        sentAt: now,
        deliverAt: new Date(now.getTime() + dayMs),
      },
    });
    await prisma.postcard.create({
      data: {
        id: randomUUID(),
        senderId: senderHelper.userId,
        receiverId: healthyResponder.userId,
        body: 'RESTRICTED_IGNORED',
        status: 'RESTRICTED',
        originCityId: cityA,
        destinationCityId: cityB,
        sentAt: new Date(now.getTime() - 2 * dayMs),
        deliverAt: new Date(now.getTime() - dayMs),
      },
    });

    // silentVeteran 收到 6 封已送达明信片，0 封有效回复（1 封 RESTRICTED 回复不算有效回复）
    for (let i = 0; i < 6; i += 1) {
      const receivedId = randomUUID();
      await prisma.postcard.create({
        data: {
          id: receivedId,
          senderId: senderHelper.userId,
          receiverId: silentVeteran.userId,
          body: 'SILENT_INBOUND',
          status: 'DELIVERED',
          originCityId: cityA,
          destinationCityId: cityB,
          sentAt: new Date(now.getTime() - 3 * dayMs),
          deliverAt: new Date(now.getTime() - 2 * dayMs),
          deliveredAt: new Date(now.getTime() - 2 * dayMs),
        },
      });
      if (i === 0) {
        await prisma.postcard.create({
          data: {
            id: randomUUID(),
            senderId: silentVeteran.userId,
            receiverId: senderHelper.userId,
            replyToPostcardId: receivedId,
            body: 'RESTRICTED_REPLY_IGNORED',
            status: 'RESTRICTED',
            originCityId: cityB,
            destinationCityId: cityA,
            sentAt: new Date(now.getTime() - dayMs),
            deliverAt: new Date(now.getTime() - 1000),
          },
        });
      }
    }

    // 验证 PostcardReader.listReplyHealthMetrics 只返匿名比率，不含任何正文或标识
    const reader = app.get(PostcardReader);
    const metrics = await reader.listReplyHealthMetrics([
      healthyResponder.userId,
      freshNewcomer.userId,
      silentVeteran.userId,
    ]);
    const healthyMetric = metrics.get(healthyResponder.userId)!;
    const newcomerMetric = metrics.get(freshNewcomer.userId)!;
    const silentMetric = metrics.get(silentVeteran.userId)!;
    expect(Object.keys(healthyMetric).sort()).toEqual(['receivedCount', 'repliedCount', 'replyRate']);
    expect(healthyMetric).toEqual({ receivedCount: 4, repliedCount: 4, replyRate: 1 });
    expect(newcomerMetric).toEqual({ receivedCount: 0, repliedCount: 0, replyRate: null });
    expect(silentMetric).toEqual({ receivedCount: 6, repliedCount: 0, replyRate: 0 });
    expect(JSON.stringify(Array.from(metrics.entries()))).not.toContain('SECRET_');

    // 验证 GET /encounters/daily 经 Stage 2 软排序全量返回（U-07 不再截断 3 张），
    // 最优 3 人（保护新号）排前，长期不回与低重合旧号沉底
    const res = await daily(viewer.cookie);
    const ids = res.cards.map((c) => c.userId);
    expect(ids).toHaveLength(5);
    expect(new Set(ids.slice(0, 3))).toEqual(
      new Set([bestInterest.userId, healthyResponder.userId, freshNewcomer.userId]),
    );
    expect(ids.indexOf(silentVeteran.userId)).toBeGreaterThanOrEqual(3);
    expect(ids.indexOf(lowOverlapStale.userId)).toBeGreaterThanOrEqual(3);

    // 严格白名单：绝不暴露 lastActiveAt / replyRate / score / excludedTopicTags
    for (const card of res.cards) {
      expect(Object.keys(card).sort()).toEqual([
        'avatar',
        'city',
        'languages',
        'nickname',
        'topicTags',
        'userId',
      ]);
    }
    expect(JSON.stringify(res)).not.toMatch(/lastActiveAt|last_active_at|replyRate|replyHealth|rankScore|onlineStatus/i);
  });
});

import type { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AdminMetricsAggregatorService } from '../../src/modules/admin-metrics/admin-metrics-aggregator.service';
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

const OVERVIEW_PATH = '/api/v1/admin/metrics/overview';
const DELIVERY_PATH = '/api/v1/admin/metrics/delivery-distribution';
const SECRET_STORY_TITLE = '绝对不可泄露的故事标题-A06';
const SECRET_STORY_BODY = '绝对不可泄露的故事正文-A06-PRIVATE';
const SECRET_CARD_BODY = '绝对不可泄露的明信片正文-A06-PRIVATE';

interface OverviewResponse {
  available: boolean;
  threshold: number;
  metricDate: string | null;
  granularity: 'HOURLY' | 'T_PLUS_1' | null;
  aggregatedAt: string | null;
  users: {
    total: { value: number | null; suppressed: boolean };
    reception: {
      open: { value: number | null; suppressed: boolean };
      resting: { value: number | null; suppressed: boolean };
      closed: { value: number | null; suppressed: boolean };
    };
  } | null;
  stories: {
    pending: { value: number | null; suppressed: boolean };
    approved: { value: number | null; suppressed: boolean };
    rejected: { value: number | null; suppressed: boolean };
    removed: { value: number | null; suppressed: boolean };
    rates: {
      pending: number | null;
      approved: number | null;
      rejected: number | null;
      removed: number | null;
    };
  } | null;
  postcards: {
    inTransit: { value: number | null; suppressed: boolean };
    delivered: { value: number | null; suppressed: boolean };
    overdueInTransit: { value: number | null; suppressed: boolean };
  } | null;
  cityStories: {
    items: Array<{ cityId: string; cityName: string; countryCode: string; count: number }>;
    other: { label: string; mergedCityCount: number; count: number | null; suppressed: boolean } | null;
  };
  trend: Array<{
    metricDate: string;
    granularity: 'HOURLY' | 'T_PLUS_1';
    totalUsers: { value: number | null; suppressed: boolean };
    storiesApproved: { value: number | null; suppressed: boolean };
    postcardsInTransit: { value: number | null; suppressed: boolean };
    postcardsDelivered: { value: number | null; suppressed: boolean };
  }>;
}

interface DeliveryResponse {
  available: boolean;
  threshold: number;
  metricDate: string | null;
  granularity: 'HOURLY' | 'T_PLUS_1' | null;
  aggregatedAt: string | null;
  totalPostcards: { value: number | null; suppressed: boolean } | null;
  buckets: Array<{
    bucket: string;
    label: string;
    count: number | null;
    share: number | null;
    suppressed: boolean;
  }>;
  suppressedBuckets: { bucketCount: number; count: number | null; suppressed: boolean };
  deliveryLag: {
    sampleCount: { value: number | null; suppressed: boolean };
    avgSeconds: number | null;
    p50Seconds: number | null;
    p95Seconds: number | null;
  } | null;
  overdueInTransit: { value: number | null; suppressed: boolean } | null;
  cityDistribution: {
    items: Array<{ cityId: string; cityName: string; countryCode: string; count: number }>;
    other: { label: string; mergedCityCount: number; count: number | null; suppressed: boolean } | null;
  };
}

let seq = 0;
function uniqueEmail(prefix: string): string {
  seq += 1;
  return `metrics.${prefix}.${Date.now()}.${seq}@example.test`;
}

describe('ROLES-P1-08 · 离线脱敏运行态势与慢邮时效看板（真实 PostgreSQL + Worker）', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let aggregator: AdminMetricsAggregatorService;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    prisma = app.get(PrismaService);
    aggregator = app.get(AdminMetricsAggregatorService);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function registerUser(prefix: string): Promise<{ id: string; email: string; cookie: string }> {
    const email = uniqueEmail(prefix);
    const res = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email, nickname: `${prefix}旅人` }))
      .expect(201);
    return { id: (res.body as { id: string }).id, email, cookie: sessionCookiePair(res) };
  }

  it('权限隔离、写方法拒绝、严格参数校验（含重复与未知参数）与空库诚实空态', async () => {
    const user = await registerUser('user');
    const superAdmin = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    const moderator = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });

    for (const path of [OVERVIEW_PATH, DELIVERY_PATH]) {
      const anon = await server().get(path);
      expect(anon.status).toBe(401);
      expect((anon.body as { code: string }).code).toBe('AUTH_REQUIRED');

      const withUser = await server().get(path).set('Cookie', user.cookie);
      expect(withUser.status).toBe(401);
      expect((withUser.body as { code: string }).code).toBe('AUTH_REQUIRED');

      for (const { cookie } of [superAdmin, moderator]) {
        const res = await server().get(path).set('Cookie', cookie).expect(200);
        expect((res.body as { available: boolean }).available).toBe(false);
      }

      const posted = await server().post(path).set('Cookie', superAdmin.cookie).send({});
      expect([404, 405]).toContain(posted.status);
      const deleted = await server().delete(path).set('Cookie', superAdmin.cookie);
      expect([404, 405]).toContain(deleted.status);

      await server().get(`${path}?date=2026-02-30`).set('Cookie', superAdmin.cookie).expect(422);
      await server().get(`${path}?date=bad`).set('Cookie', superAdmin.cookie).expect(422);
      await server().get(`${path}?foo=bar`).set('Cookie', superAdmin.cookie).expect(422);
    }

    await server().get(`${DELIVERY_PATH}?days=7`).set('Cookie', superAdmin.cookie).expect(422);
    await server().get(`${OVERVIEW_PATH}?days=7&days=14`).set('Cookie', superAdmin.cookie).expect(422);
    for (const badDays of ['0', '31', '1.5', 'abc', '']) {
      await server()
        .get(`${OVERVIEW_PATH}?days=${encodeURIComponent(badDays)}`)
        .set('Cookie', superAdmin.cookie)
        .expect(422);
    }
  });

  it('真实 Worker 刷新快照、互补防差分脱敏、无敏感泄露、历史查询与离线防跳变', async () => {
    const workerEntry = resolve(process.cwd(), 'dist/worker/main.js');
    expect(existsSync(workerEntry)).toBe(true);

    const { cookie: adminCookie } = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    const { cookie: modCookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    const cities = await prisma.city.findMany({ orderBy: { name: 'asc' }, take: 4 });
    const [cityA, cityB, cityC, cityD] = cities;
    if (!cityA || !cityB || !cityC || !cityD) {
      throw new Error('城市目录不足 4 个');
    }

    // 7 位用户：5 位 OPEN，1 位 RESTING，1 位 CLOSED（互补抑制 open 防止 total - open 反推）
    const users = await Promise.all(
      Array.from({ length: 7 }, (_, idx) => registerUser(`u${idx}`)),
    );
    await prisma.profile.create({ data: { userId: users[5]!.id, receptionMode: 'RESTING' } });
    await prisma.profile.create({ data: { userId: users[6]!.id, receptionMode: 'CLOSED' } });
    const userEmails = users.map((u) => u.email);

    const now = new Date();
    const baseStory = (
      cityId: string,
      reviewStatus: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'REMOVED',
    ) => ({
      id: randomUUID(),
      authorId: users[0]!.id,
      cityId,
      title: SECRET_STORY_TITLE,
      body: SECRET_STORY_BODY,
      reviewStatus,
      publicConsentAt: reviewStatus === 'DRAFT' ? null : now,
      submittedAt: reviewStatus === 'DRAFT' ? null : now,
      publishedAt: reviewStatus === 'APPROVED' ? now : null,
      archivedAt: reviewStatus === 'REMOVED' ? now : null,
      removedBy: reviewStatus === 'REMOVED' ? ('ADMIN' as const) : null,
    });

    await prisma.story.createMany({
      data: [
        ...Array.from({ length: 6 }, () => baseStory(cityA.id, 'APPROVED')),
        ...Array.from({ length: 2 }, () => baseStory(cityB.id, 'APPROVED')),
        baseStory(cityA.id, 'DRAFT'),
        baseStory(cityA.id, 'PENDING'),
        baseStory(cityA.id, 'REJECTED'),
        baseStory(cityA.id, 'REMOVED'),
      ],
    });

    const sentBase = new Date(now.getTime() - 48 * 3600_000);
    const lags = [30, 60, 90, 120, 150, 180];
    const deliveredRows = lags.map((lagSec) => {
      const deliverAt = new Date(sentBase.getTime() + 720 * 60_000);
      return {
        id: randomUUID(),
        senderId: users[0]!.id,
        receiverId: users[1]!.id,
        body: SECRET_CARD_BODY,
        status: 'DELIVERED' as const,
        originCityId: cityA.id,
        destinationCityId: cityB.id,
        sentAt: sentBase,
        deliverAt,
        deliveredAt: new Date(deliverAt.getTime() + lagSec * 1000),
      };
    });

    const futureSent = new Date(now.getTime() - 60_000);
    await prisma.postcard.createMany({
      data: [
        ...deliveredRows,
        {
          id: randomUUID(),
          senderId: users[1]!.id,
          receiverId: users[2]!.id,
          body: SECRET_CARD_BODY,
          status: 'IN_TRANSIT',
          originCityId: cityB.id,
          destinationCityId: cityA.id,
          sentAt: futureSent,
          deliverAt: new Date(futureSent.getTime() + 3600 * 60_000),
        },
        {
          id: randomUUID(),
          senderId: users[2]!.id,
          receiverId: users[3]!.id,
          body: SECRET_CARD_BODY,
          status: 'IN_TRANSIT',
          originCityId: cityB.id,
          destinationCityId: cityA.id,
          sentAt: futureSent,
          deliverAt: new Date(futureSent.getTime() + 3600 * 60_000),
        },
        {
          id: randomUUID(),
          senderId: users[3]!.id,
          receiverId: users[4]!.id,
          body: SECRET_CARD_BODY,
          status: 'RESTRICTED',
          originCityId: cityB.id,
          destinationCityId: cityA.id,
          sentAt: futureSent,
          deliverAt: new Date(futureSent.getTime() + 3600 * 60_000),
        },
        {
          id: randomUUID(),
          senderId: users[4]!.id,
          receiverId: users[0]!.id,
          body: SECRET_CARD_BODY,
          status: 'DELIVERED_SUPPRESSED',
          originCityId: cityB.id,
          destinationCityId: cityA.id,
          sentAt: new Date(now.getTime() - 96 * 3600_000),
          deliverAt: new Date(now.getTime() - 36 * 3600_000),
          deliveredAt: now,
        },
      ],
    });

    execFileSync(process.execPath, [workerEntry], {
      cwd: process.cwd(),
      env: { ...process.env, WORKER_RUN_ONCE: '1' },
      stdio: 'pipe',
    });

    const ovRes = await server().get(OVERVIEW_PATH).set('Cookie', adminCookie).expect(200);
    const delRes = await server().get(DELIVERY_PATH).set('Cookie', adminCookie).expect(200);
    const ov = ovRes.body as OverviewResponse;
    const del = delRes.body as DeliveryResponse;

    // CONTENT_MODERATOR 亦可只读访问有数据快照
    const modOv = (await server().get(OVERVIEW_PATH).set('Cookie', modCookie).expect(200))
      .body as OverviewResponse;
    expect(modOv).toEqual(ov);

    expect(ov.available).toBe(true);
    expect(ov.granularity).toBe('HOURLY');
    const firstDate = ov.metricDate!;
    expect(ov.users?.total).toEqual({ value: 7, suppressed: false });
    expect(ov.users?.reception).toEqual({
      open: { value: null, suppressed: true },
      resting: { value: null, suppressed: true },
      closed: { value: null, suppressed: true },
    });

    // PENDING/REJECTED/REMOVED 合计 3（不安全），所有非零比率同步置 null
    expect(ov.stories?.approved).toEqual({ value: 8, suppressed: false });
    expect(ov.stories?.pending).toEqual({ value: null, suppressed: true });
    expect(ov.stories?.rejected).toEqual({ value: null, suppressed: true });
    expect(ov.stories?.removed).toEqual({ value: null, suppressed: true });
    expect(ov.stories?.rates).toEqual({
      pending: null,
      approved: null,
      rejected: null,
      removed: null,
    });
    // cityB(2) 不安全 → 滚入最小大城 cityA(6) 形成合计 8，闭合 stories.approved - cityA 减法反推
    expect(ov.cityStories.items).toEqual([]);
    expect(ov.cityStories.other).toEqual({
      label: '其他城市',
      mergedCityCount: 2,
      count: 8,
      suppressed: false,
    });

    // RESTRICTED 与 DELIVERED_SUPPRESSED 排除；H48_72=2 受抑 → totalPostcards/share/cityDistribution 残差同步隐藏
    expect(ov.postcards?.delivered).toEqual({ value: 6, suppressed: false });
    expect(ov.postcards?.inTransit).toEqual({ value: null, suppressed: true });
    expect(ov.postcards?.overdueInTransit).toEqual({ value: 0, suppressed: false });
    expect(del.available).toBe(true);
    expect(del.totalPostcards).toEqual({ value: null, suppressed: true });
    expect(del.suppressedBuckets).toEqual({ bucketCount: 1, count: null, suppressed: true });
    expect(del.buckets.find((b) => b.bucket === 'H12_24')).toMatchObject({
      count: 6,
      share: null,
      suppressed: false,
    });
    expect(del.buckets.find((b) => b.bucket === 'H48_72')).toMatchObject({
      count: null,
      share: null,
      suppressed: true,
    });
    expect(del.deliveryLag?.sampleCount).toEqual({ value: 6, suppressed: false });
    expect(del.deliveryLag?.avgSeconds).toBe(105);
    expect(del.deliveryLag?.p50Seconds).toBe(105);
    expect(del.deliveryLag?.p95Seconds).toBeGreaterThanOrEqual(170);
    expect(del.deliveryLag?.p95Seconds).toBeLessThanOrEqual(175);
    expect(del.cityDistribution.items).toEqual([]);
    expect(del.cityDistribution.other).toEqual({
      label: '其他城市',
      mergedCityCount: 2,
      count: null,
      suppressed: true,
    });

    const combinedText = `${JSON.stringify(ov)}${JSON.stringify(del)}`;
    for (const secret of [
      ...userEmails,
      SECRET_STORY_TITLE,
      SECRET_STORY_BODY,
      SECRET_CARD_BODY,
      cityB.id,
      cityB.name,
    ]) {
      expect(combinedText).not.toContain(secret);
    }

    // 离线隔离：实时新增明信片与下架 City A 故事（不重跑 Worker），响应必须完全不变
    const oneCityAStory = await prisma.story.findFirstOrThrow({
      where: { cityId: cityA.id, reviewStatus: 'APPROVED' },
    });
    await prisma.story.update({
      where: { id: oneCityAStory.id },
      data: { reviewStatus: 'REMOVED', archivedAt: new Date(), removedBy: 'ADMIN' },
    });
    await prisma.postcard.createMany({
      data: Array.from({ length: 2 }, () => ({
        id: randomUUID(),
        senderId: users[0]!.id,
        receiverId: users[1]!.id,
        body: SECRET_CARD_BODY,
        status: 'IN_TRANSIT',
        originCityId: cityC.id,
        destinationCityId: cityD.id,
        sentAt: futureSent,
        deliverAt: new Date(futureSent.getTime() + 2400 * 60_000),
      })),
    });

    const ovAfter = (await server().get(OVERVIEW_PATH).set('Cookie', adminCookie).expect(200))
      .body as OverviewResponse;
    const delAfter = (await server().get(DELIVERY_PATH).set('Cookie', adminCookie).expect(200))
      .body as DeliveryResponse;
    expect(ovAfter).toEqual(ov);
    expect(delAfter).toEqual(del);

    // 补足多小桶 / 多小城并跨 UTC 日刷新：旧日封口为 T_PLUS_1，小样本合并达 5 后正常披露总量与占比
    await prisma.postcard.create({
      data: {
        id: randomUUID(),
        senderId: users[0]!.id,
        receiverId: users[1]!.id,
        body: SECRET_CARD_BODY,
        status: 'IN_TRANSIT',
        originCityId: cityC.id,
        destinationCityId: cityD.id,
        sentAt: futureSent,
        deliverAt: new Date(futureSent.getTime() + 2400 * 60_000),
      },
    });
    const nextDay = new Date(now.getTime() + 48 * 3600_000);
    await aggregator.refreshHourlySnapshot(nextDay);

    const ovNext = (
      await server().get(`${OVERVIEW_PATH}?days=7`).set('Cookie', adminCookie).expect(200)
    ).body as OverviewResponse;
    const delNext = (await server().get(DELIVERY_PATH).set('Cookie', adminCookie).expect(200))
      .body as DeliveryResponse;

    expect(ovNext.trend).toHaveLength(2);
    expect(ovNext.trend[0]?.granularity).toBe('T_PLUS_1');
    expect(ovNext.trend[1]?.granularity).toBe('HOURLY');
    // days=1 仅保留最新 1 天
    const ovOne = (
      await server().get(`${OVERVIEW_PATH}?days=1`).set('Cookie', adminCookie).expect(200)
    ).body as OverviewResponse;
    expect(ovOne.trend).toHaveLength(1);
    expect(ovOne.trend[0]?.metricDate).toBe(ovNext.metricDate);

    // ?date= 查历史 T_PLUS_1 快照；重复默认刷新历史日不降级 T_PLUS_1；不存在日期返回 available:false
    await aggregator.refreshHourlySnapshot(now);
    const ovHist = (
      await server()
        .get(`${OVERVIEW_PATH}?date=${firstDate}`)
        .set('Cookie', adminCookie)
        .expect(200)
    ).body as OverviewResponse;
    expect(ovHist.available).toBe(true);
    expect(ovHist.granularity).toBe('T_PLUS_1');
    const delHist = (
      await server()
        .get(`${DELIVERY_PATH}?date=${firstDate}`)
        .set('Cookie', adminCookie)
        .expect(200)
    ).body as DeliveryResponse;
    expect(delHist.available).toBe(true);
    expect(delHist.granularity).toBe('T_PLUS_1');

    const ovMissing = (
      await server().get(`${OVERVIEW_PATH}?date=2020-01-01`).set('Cookie', adminCookie).expect(200)
    ).body as OverviewResponse;
    expect(ovMissing.available).toBe(false);
    const delMissing = (
      await server().get(`${DELIVERY_PATH}?date=2020-01-01`).set('Cookie', adminCookie).expect(200)
    ).body as DeliveryResponse;
    expect(delMissing.available).toBe(false);

    // cityA(5) 与 cityB(2) 合并为 other(7)
    expect(ovNext.cityStories.items).toEqual([]);
    expect(ovNext.cityStories.other).toEqual({
      label: '其他城市',
      mergedCityCount: 2,
      count: 7,
      suppressed: false,
    });
    // H48_72(2) + H24_48(3) = 5 → totalPostcards=11，H12_24 share=6/11
    expect(delNext.suppressedBuckets).toEqual({ bucketCount: 2, count: 5, suppressed: false });
    expect(delNext.totalPostcards).toEqual({ value: 11, suppressed: false });
    expect(delNext.buckets.find((b) => b.bucket === 'H12_24')?.share).toBe(
      Number((6 / 11).toFixed(4)),
    );
    expect(delNext.cityDistribution.other).toEqual({
      label: '其他城市',
      mergedCityCount: 2,
      count: 5,
      suppressed: false,
    });
    expect(delNext.overdueInTransit).toEqual({ value: null, suppressed: true });
    expect(JSON.stringify(delNext)).not.toContain(cityC.id);
    expect(JSON.stringify(delNext)).not.toContain(cityC.name);
  });

  it('跨端点互补抑制（inTransit=6, delivered=6 + H48_72=2）、deliveryLag<5 与 overdueInTransit>=5', async () => {
    const { cookie: adminCookie } = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    const cities = await prisma.city.findMany({ orderBy: { name: 'asc' }, take: 2 });
    const [cityA, cityB] = cities;
    if (!cityA || !cityB) {
      throw new Error('城市目录不足 2 个');
    }

    const sender = await registerUser('ce-s');
    const receiver = await registerUser('ce-r');
    const now = new Date();
    const sentBase = new Date(now.getTime() - 48 * 3600_000);
    const overdueSent = new Date(now.getTime() - 24 * 3600_000);

    await prisma.postcard.createMany({
      data: [
        ...Array.from({ length: 6 }, () => {
          const deliverAt = new Date(sentBase.getTime() + 720 * 60_000);
          return {
            id: randomUUID(),
            senderId: sender.id,
            receiverId: receiver.id,
            body: SECRET_CARD_BODY,
            status: 'DELIVERED' as const,
            originCityId: cityA.id,
            destinationCityId: cityB.id,
            sentAt: sentBase,
            deliverAt,
            deliveredAt: new Date(deliverAt.getTime() + 60_000),
          };
        }),
        ...Array.from({ length: 4 }, () => ({
          id: randomUUID(),
          senderId: sender.id,
          receiverId: receiver.id,
          body: SECRET_CARD_BODY,
          status: 'IN_TRANSIT' as const,
          originCityId: cityA.id,
          destinationCityId: cityB.id,
          sentAt: overdueSent,
          deliverAt: new Date(overdueSent.getTime() + 720 * 60_000),
        })),
        ...Array.from({ length: 2 }, () => ({
          id: randomUUID(),
          senderId: sender.id,
          receiverId: receiver.id,
          body: SECRET_CARD_BODY,
          status: 'IN_TRANSIT' as const,
          originCityId: cityB.id,
          destinationCityId: cityA.id,
          sentAt: new Date(now.getTime() - 72 * 3600_000),
          deliverAt: new Date(now.getTime() - 12 * 3600_000),
        })),
      ],
    });

    await aggregator.refreshHourlySnapshot(now);
    const ov = (await server().get(OVERVIEW_PATH).set('Cookie', adminCookie).expect(200))
      .body as OverviewResponse;
    const del = (await server().get(DELIVERY_PATH).set('Cookie', adminCookie).expect(200))
      .body as DeliveryResponse;

    // 跨端点保护：H48_72=2 不安全 → /overview 抑制 inTransit（6 <= 6），/delivery-distribution 隐藏总量与城市残差
    expect(ov.postcards?.delivered).toEqual({ value: 6, suppressed: false });
    expect(ov.postcards?.inTransit).toEqual({ value: null, suppressed: true });
    expect(ov.postcards?.overdueInTransit).toEqual({ value: 6, suppressed: false });
    expect(del.totalPostcards).toEqual({ value: null, suppressed: true });
    expect(del.cityDistribution.other?.suppressed).toBe(true);

    // 验证 deliveryLag < 5 隐匿
    await prisma.postcard.deleteMany({ where: { status: 'DELIVERED' } });
    await prisma.postcard.createMany({
      data: Array.from({ length: 3 }, () => {
        const deliverAt = new Date(sentBase.getTime() + 720 * 60_000);
        return {
          id: randomUUID(),
          senderId: sender.id,
          receiverId: receiver.id,
          body: SECRET_CARD_BODY,
          status: 'DELIVERED' as const,
          originCityId: cityA.id,
          destinationCityId: cityB.id,
          sentAt: sentBase,
          deliverAt,
          deliveredAt: new Date(deliverAt.getTime() + 90_000),
        };
      }),
    });
    await aggregator.refreshHourlySnapshot(now);
    const delSmallLag = (await server().get(DELIVERY_PATH).set('Cookie', adminCookie).expect(200))
      .body as DeliveryResponse;
    expect(delSmallLag.deliveryLag).toEqual({
      sampleCount: { value: null, suppressed: true },
      avgSeconds: null,
      p50Seconds: null,
      p95Seconds: null,
    });
  });
});

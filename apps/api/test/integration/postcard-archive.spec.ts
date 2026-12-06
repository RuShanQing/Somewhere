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
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface Account {
  id: string;
  nickname: string;
  email: string;
  cookie: string;
}

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

interface ArchiveItem {
  id: string;
  direction: 'received' | 'sent';
  status: 'DELIVERED' | 'RESTRICTED';
  counterpart: {
    id: string;
    nickname: string;
    avatar: { version: number; parts: Record<string, string>; colors: Record<string, number> } | null;
  };
  originCity: CityBody;
  destinationCity: CityBody;
  passageId: string | null;
  sentAt: string;
  deliverAt: string;
  deliveredAt: string;
}

interface ArchivePage {
  items: ArchiveItem[];
  nextCursor: string | null;
}

interface PostcardSeed {
  senderId: string;
  receiverId: string;
  status?: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED' | 'DELIVERED_SUPPRESSED';
  sentAt: Date;
  deliverAt: Date;
  deliveredAt?: Date | null;
  body?: string;
}

const NOV_FROM = '2026-11-01T00:00:00.000Z';
const NOV_TO = '2026-12-01T00:00:00.000Z';

let sequence = 0;
function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('POSTCARD ARCHIVE · 通信档案（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cities: CityBody[];

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    await ensureCitiesSeeded(app);
    cities = await prisma.city.findMany({ take: 2, select: { id: true, name: true, countryCode: true } });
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

  async function seedPostcard(input: PostcardSeed): Promise<{ id: string }> {
    const status = input.status ?? 'DELIVERED';
    return prisma.postcard.create({
      data: {
        senderId: input.senderId,
        receiverId: input.receiverId,
        body: input.body ?? '档案测试正文',
        status,
        originCityId: cities[0]!.id,
        destinationCityId: cities[1]!.id,
        sentAt: input.sentAt,
        deliverAt: input.deliverAt,
        deliveredAt:
          status === 'DELIVERED'
            ? (input.deliveredAt ?? input.deliverAt)
            : (input.deliveredAt ?? null),
      },
      select: { id: true },
    });
  }

  async function archive(
    account: Account,
    query: Record<string, string | number>,
  ): Promise<ArchivePage> {
    const response = await server()
      .get('/api/v1/postcards/archive')
      .query(query)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as ArchivePage;
  }

  it('未登录返回 401', async () => {
    const response = await server()
      .get('/api/v1/postcards/archive')
      .query({ from: NOV_FROM, to: NOV_TO })
      .expect(401);
    expect((response.body as { code: string }).code).toBe('AUTH_REQUIRED');
  });

  it('校验方向、区间、limit 与游标', async () => {
    const alice = await register('校验');

    await server()
      .get('/api/v1/postcards/archive')
      .set('Cookie', alice.cookie)
      .query({ to: NOV_TO })
      .expect(422);

    await server()
      .get('/api/v1/postcards/archive')
      .set('Cookie', alice.cookie)
      .query({ direction: 'sideways', from: NOV_FROM, to: NOV_TO })
      .expect(422);

    const equalRange = await server()
      .get('/api/v1/postcards/archive')
      .set('Cookie', alice.cookie)
      .query({ from: NOV_FROM, to: NOV_FROM })
      .expect(422);
    expect((equalRange.body as { details?: string[] }).details).toContain('range:invalid');

    const tooWide = await server()
      .get('/api/v1/postcards/archive')
      .set('Cookie', alice.cookie)
      .query({ from: '2026-01-01T00:00:00.000Z', to: NOV_TO })
      .expect(422);
    expect((tooWide.body as { details?: string[] }).details).toContain('range:too_wide');

    await server()
      .get('/api/v1/postcards/archive')
      .set('Cookie', alice.cookie)
      .query({ from: NOV_FROM, to: NOV_TO, limit: 51 })
      .expect(422);

    const badCursor = await server()
      .get('/api/v1/postcards/archive')
      .set('Cookie', alice.cookie)
      .query({ from: NOV_FROM, to: NOV_TO, cursor: 'not-a-cursor' })
      .expect(422);
    expect((badCursor.body as { details?: string[] }).details).toContain('cursor:invalid');
  });

  it('收到：只返回已送达、按送达时间倒序，且不带正文与隐私字段', async () => {
    const alice = await register('收件人');
    const bob = await register('寄件人');

    const older = await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      sentAt: new Date('2026-11-03T08:00:00.000Z'),
      deliverAt: new Date('2026-11-05T08:00:00.000Z'),
    });
    const newer = await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      sentAt: new Date('2026-11-06T08:00:00.000Z'),
      deliverAt: new Date('2026-11-08T08:00:00.000Z'),
    });
    await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      sentAt: new Date('2026-10-01T08:00:00.000Z'),
      deliverAt: new Date('2026-10-03T08:00:00.000Z'),
    });
    await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      status: 'IN_TRANSIT',
      sentAt: new Date('2026-11-06T09:00:00.000Z'),
      deliverAt: new Date('2027-01-01T09:00:00.000Z'),
    });
    await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      status: 'RESTRICTED',
      sentAt: new Date('2026-11-04T09:00:00.000Z'),
      deliverAt: new Date('2026-11-06T09:00:00.000Z'),
    });

    const page = await archive(alice, { from: NOV_FROM, to: NOV_TO });

    expect(page.items.map((item) => item.id)).toEqual([newer.id, older.id]);
    expect(page.nextCursor).toBeNull();

    const item = page.items[0]!;
    expect(item.direction).toBe('received');
    expect(item.status).toBe('DELIVERED');
    expect(Object.keys(item.counterpart).sort()).toEqual(['avatar', 'id', 'nickname']);
    expect(item.counterpart.id).toBe(bob.id);
    expect(item.counterpart.nickname).toBe(bob.nickname);
    expect(item.counterpart.avatar?.version).toBe(1);
    expect(item.originCity).toEqual(cities[0]);
    expect(item.destinationCity).toEqual(cities[1]);
    expect(item.sentAt).toBe('2026-11-06T08:00:00.000Z');
    expect(item.deliveredAt).toBe('2026-11-08T08:00:00.000Z');
    expect(Object.keys(item).sort()).toEqual([
      'counterpart',
      'deliverAt',
      'deliveredAt',
      'destinationCity',
      'direction',
      'id',
      'originCity',
      'passageId',
      'sentAt',
      'status',
    ]);

    const serialized = JSON.stringify(page);
    expect(serialized).not.toMatch(/"body"/);
    expect(serialized).not.toContain('@example.test');
    expect(serialized).not.toContain('centroid');

    const october = await archive(alice, {
      from: '2026-10-01T00:00:00.000Z',
      to: NOV_FROM,
    });
    expect(october.items).toHaveLength(1);
  });

  it('寄出：只返回已送达的寄件，按寄出时间倒序', async () => {
    const alice = await register('寄件人');
    const bob = await register('收件人');

    const older = await seedPostcard({
      senderId: alice.id,
      receiverId: bob.id,
      sentAt: new Date('2026-11-03T08:00:00.000Z'),
      deliverAt: new Date('2026-11-05T08:00:00.000Z'),
    });
    const newer = await seedPostcard({
      senderId: alice.id,
      receiverId: bob.id,
      sentAt: new Date('2026-11-07T08:00:00.000Z'),
      deliverAt: new Date('2026-11-08T08:00:00.000Z'),
    });
    await seedPostcard({
      senderId: alice.id,
      receiverId: bob.id,
      status: 'IN_TRANSIT',
      sentAt: new Date('2026-11-08T09:00:00.000Z'),
      deliverAt: new Date('2027-01-01T09:00:00.000Z'),
    });
    await seedPostcard({
      senderId: alice.id,
      receiverId: bob.id,
      status: 'RESTRICTED',
      sentAt: new Date('2026-11-04T09:00:00.000Z'),
      deliverAt: new Date('2026-11-06T09:00:00.000Z'),
    });

    const page = await archive(alice, {
      direction: 'sent',
      from: NOV_FROM,
      to: NOV_TO,
    });

    expect(page.items.map((item) => item.id)).toEqual([newer.id, older.id]);
    expect(Object.keys(page.items[0]!.counterpart).sort()).toEqual(['avatar', 'id', 'nickname']);
    expect(page.items[0]?.counterpart.id).toBe(bob.id);
    expect(page.items[0]?.counterpart.nickname).toBe(bob.nickname);
    expect(page.items[0]?.counterpart.avatar?.version).toBe(1);
    expect(page.items[0]?.direction).toBe('sent');
    expect(page.items[0]?.sentAt).toBe('2026-11-07T08:00:00.000Z');
  });

  it('游标翻页稳定：新信送达不会让下一页重复或跳过', async () => {
    const alice = await register('翻页');
    const bob = await register('来信');

    for (let day = 1; day <= 5; day += 1) {
      await seedPostcard({
        senderId: bob.id,
        receiverId: alice.id,
        sentAt: new Date(`2026-11-0${day}T08:00:00.000Z`),
        deliverAt: new Date(`2026-11-0${day}T09:00:00.000Z`),
      });
    }

    const first = await archive(alice, { from: NOV_FROM, to: NOV_TO, limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();

    // 第一页之后、第二页之前新到一封信：游标页不受影响
    const inserted = await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      sentAt: new Date('2026-11-08T08:00:00.000Z'),
      deliverAt: new Date('2026-11-08T09:00:00.000Z'),
    });

    const second = await archive(alice, {
      from: NOV_FROM,
      to: NOV_TO,
      limit: 2,
      cursor: first.nextCursor ?? '',
    });
    expect(second.items).toHaveLength(2);
    expect(second.items.some((item) => item.id === inserted.id)).toBe(false);
    expect(
      second.items.some((item) => first.items.some((previous) => previous.id === item.id)),
    ).toBe(false);

    const third = await archive(alice, {
      from: NOV_FROM,
      to: NOV_TO,
      limit: 2,
      cursor: second.nextCursor ?? '',
    });
    expect(third.items).toHaveLength(1);
    expect(third.nextCursor).toBeNull();

    const mismatch = await server()
      .get('/api/v1/postcards/archive')
      .set('Cookie', alice.cookie)
      .query({
        direction: 'sent',
        from: NOV_FROM,
        to: NOV_TO,
        cursor: first.nextCursor ?? '',
      })
      .expect(422);
    expect((mismatch.body as { details?: string[] }).details).toContain('cursor:invalid');
  });

  it('U-06 原已送达的受限信纳入档案占位，双方详情正文为空', async () => {
    const alice = await register('受限收件人');
    const bob = await register('受限寄件人');
    const carol = await register('第三人');

    const restricted = await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      status: 'RESTRICTED',
      sentAt: new Date('2026-11-03T08:00:00.000Z'),
      deliverAt: new Date('2026-11-05T08:00:00.000Z'),
      deliveredAt: new Date('2026-11-05T09:00:00.000Z'),
    });

    const received = await archive(alice, { from: NOV_FROM, to: NOV_TO });
    expect(received.items.map((item) => item.id)).toEqual([restricted.id]);
    expect(received.items[0]?.status).toBe('RESTRICTED');
    expect(received.items[0]?.deliveredAt).toBe('2026-11-05T09:00:00.000Z');
    expect(JSON.stringify(received)).not.toMatch(/"body"/);

    const sent = await archive(bob, { direction: 'sent', from: NOV_FROM, to: NOV_TO });
    expect(sent.items.map((item) => item.id)).toEqual([restricted.id]);
    expect(sent.items[0]?.status).toBe('RESTRICTED');

    for (const account of [alice, bob]) {
      const detail = await server()
        .get(`/api/v1/postcards/${restricted.id}`)
        .set('Cookie', account.cookie)
        .expect(200);
      const body = detail.body as { status: string; body: string | null };
      expect(body.status).toBe('RESTRICTED');
      expect(body.body).toBeNull();
    }

    await server()
      .get(`/api/v1/postcards/${restricted.id}`)
      .set('Cookie', carol.cookie)
      .expect(404);

    const carolPage = await archive(carol, { from: NOV_FROM, to: NOV_TO });
    expect(carolPage.items).toHaveLength(0);
  });

  it('U-06 严格排除在途、抑止完结态与未曾送达的受限信（收到与寄出双向）', async () => {
    const alice = await register('排除收件人');
    const bob = await register('排除寄件人');

    const delivered = await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      sentAt: new Date('2026-11-02T08:00:00.000Z'),
      deliverAt: new Date('2026-11-04T08:00:00.000Z'),
    });
    const inTransit = await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      status: 'IN_TRANSIT',
      sentAt: new Date('2026-11-06T08:00:00.000Z'),
      deliverAt: new Date('2027-01-01T08:00:00.000Z'),
    });
    const suppressed = await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      status: 'DELIVERED_SUPPRESSED',
      sentAt: new Date('2026-11-06T09:00:00.000Z'),
      deliverAt: new Date('2026-11-08T09:00:00.000Z'),
    });
    const neverDeliveredRestricted = await seedPostcard({
      senderId: bob.id,
      receiverId: alice.id,
      status: 'RESTRICTED',
      sentAt: new Date('2026-11-06T10:00:00.000Z'),
      deliverAt: new Date('2026-11-08T10:00:00.000Z'),
      deliveredAt: null,
    });
    const excludedIds = [inTransit.id, suppressed.id, neverDeliveredRestricted.id];

    const received = await archive(alice, { from: NOV_FROM, to: NOV_TO });
    expect(received.items.map((item) => item.id)).toEqual([delivered.id]);

    const sent = await archive(bob, { direction: 'sent', from: NOV_FROM, to: NOV_TO });
    expect(sent.items.map((item) => item.id)).toEqual([delivered.id]);
    for (const page of [received, sent]) {
      for (const item of page.items) {
        expect(excludedIds).not.toContain(item.id);
      }
    }

    // 抑止信对收件人详情统一 404，寄件人看到中性已送达投影。
    await server()
      .get(`/api/v1/postcards/${suppressed.id}`)
      .set('Cookie', alice.cookie)
      .expect(404);
    const senderView = await server()
      .get(`/api/v1/postcards/${suppressed.id}`)
      .set('Cookie', bob.cookie)
      .expect(200);
    const senderBody = senderView.body as { status: string; deliveredAt: string | null };
    expect(senderBody.status).toBe('DELIVERED');
    expect(senderBody.deliveredAt).toBe('2026-11-08T09:00:00.000Z');

    // 未曾送达的受限信对收件人也是 404。
    await server()
      .get(`/api/v1/postcards/${neverDeliveredRestricted.id}`)
      .set('Cookie', alice.cookie)
      .expect(404);
  });

  it('索引存在，且 600 封信的首页查询保持稳定', async () => {
    const alice = await register('性能收件人');
    const bob = await register('性能寄件人');
    const base = new Date('2026-11-01T00:00:00.000Z').getTime();

    await prisma.postcard.createMany({
      data: Array.from({ length: 600 }, (_, index) => ({
        id: randomUUID(),
        senderId: bob.id,
        receiverId: alice.id,
        body: '性能测试正文',
        status: 'DELIVERED' as const,
        originCityId: cities[0]!.id,
        destinationCityId: cities[1]!.id,
        sentAt: new Date(base + index * 60_000),
        deliverAt: new Date(base + index * 60_000),
        deliveredAt: new Date(base + index * 60_000),
      })),
    });

    const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'postcards'
    `;
    const names = indexes.map((row) => row.indexname);
    expect(names).toContain('postcards_receiver_id_status_delivered_at_id_idx');
    expect(names).toContain('postcards_sender_id_status_sent_at_id_idx');
    expect(names).toContain('postcards_receiver_id_delivered_at_id_idx');
    expect(names).toContain('postcards_sender_id_sent_at_id_idx');

    const started = performance.now();
    const page = await archive(alice, { from: NOV_FROM, to: NOV_TO });
    const elapsed = performance.now() - started;

    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).toBeTruthy();
    expect(elapsed).toBeLessThan(1500);

    // 批量插入后先刷新统计信息，避免规划器在缺省估计下误选旧索引。
    await prisma.$executeRawUnsafe('ANALYZE postcards');
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
      return tx.$queryRawUnsafe<Array<{ 'QUERY PLAN': unknown }>>(
        `EXPLAIN (FORMAT JSON)
         SELECT id FROM postcards
         WHERE receiver_id = $1::uuid AND status IN ('DELIVERED', 'RESTRICTED')
           AND delivered_at >= $2 AND delivered_at < $3
         ORDER BY delivered_at DESC, id DESC
         LIMIT 21`,
        alice.id,
        new Date(NOV_FROM),
        new Date(NOV_TO),
      );
    });
    const planJson = JSON.stringify(plan);
    expect(planJson).toContain('postcards_receiver_id_delivered_at_id_idx');
    expect(planJson).not.toContain('"Node Type":"Sort"');
  });
});

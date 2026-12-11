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

interface PreviewCity {
  id: string;
  name: string;
  countryCode: string;
}

interface PreviewBody {
  originCity: PreviewCity;
  destinationCity: PreviewCity;
  distanceKm: number;
  delayMinutes: number;
  delayHours: number;
  estimatedSentAt: string;
  estimatedDeliverAt: string;
}

interface ErrorBody {
  code: string;
  message: string;
  details?: string[];
}

const PREVIEW_PATH = '/api/v1/delivery/preview';

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectKeys(item, keys);
    }
  } else if (value !== null && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      keys.push(key);
      collectKeys(nested, keys);
    }
  }
  return keys;
}

function expectNoCoordinates(body: unknown): void {
  const keys = collectKeys(body);
  expect(
    keys.filter((key) => /^(centroidLat|centroidLon|latitude|longitude|lat|lon)$/i.test(key)),
  ).toEqual([]);
}

describe('G-03 · 公开慢邮距离时效试算（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let lisbon: PreviewCity;
  let paris: PreviewCity;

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
    const cities = await prisma.city.findMany({ orderBy: { name: 'asc' } });
    const byName = (name: string): PreviewCity => {
      const city = cities.find((candidate) => candidate.name === name);
      if (!city) {
        throw new Error(`城市目录缺少 ${name}`);
      }
      return { id: city.id, name: city.name, countryCode: city.countryCode };
    };
    lisbon = byName('里斯本');
    paris = byName('巴黎');
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  function previewQuery(origin: string, destination: string): string {
    return `${PREVIEW_PATH}?originCityId=${origin}&destinationCityId=${destination}`;
  }

  it('匿名访客 200：跨城时长在 720–7200 分钟且响应深度不含经纬度', async () => {
    const response = await server().get(previewQuery(lisbon.id, paris.id)).expect(200);
    const body = response.body as PreviewBody;
    expect(body.originCity).toEqual(lisbon);
    expect(body.destinationCity).toEqual(paris);
    expect(body.distanceKm).toBeGreaterThan(1400);
    expect(body.distanceKm).toBeLessThan(1700);
    expect(body.delayMinutes).toBeGreaterThanOrEqual(720);
    expect(body.delayMinutes).toBeLessThanOrEqual(7200);
    expect(body.delayHours).toBe(Number((body.delayMinutes / 60).toFixed(1)));
    expect(
      Date.parse(body.estimatedDeliverAt) - Date.parse(body.estimatedSentAt),
    ).toBe(body.delayMinutes * 60_000);
    expectNoCoordinates(body);
  });

  it('同城合法：距离 0，时长固定 12 小时', async () => {
    const response = await server().get(previewQuery(lisbon.id, lisbon.id)).expect(200);
    const body = response.body as PreviewBody;
    expect(body.distanceKm).toBe(0);
    expect(body.delayMinutes).toBe(720);
    expect(body.delayHours).toBe(12);
    expectNoCoordinates(body);
  });

  it('C 端用户与管理员同权访问，结果与匿名一致', async () => {
    const registerResponse = await server()
      .post('/api/v1/auth/register')
      .send(
        registerPayload({
          email: `preview.${Date.now()}@example.test`,
          nickname: '试算旅人',
        }),
      )
      .expect(201);
    const userCookie = sessionCookiePair(registerResponse);
    const { cookie: adminCookie } = await seedAdminSession(app);

    const anonymous = await server().get(previewQuery(lisbon.id, paris.id)).expect(200);
    const asUser = await server()
      .get(previewQuery(lisbon.id, paris.id))
      .set('Cookie', userCookie)
      .expect(200);
    const asAdmin = await server()
      .get(previewQuery(lisbon.id, paris.id))
      .set('Cookie', adminCookie)
      .expect(200);

    for (const response of [asUser, asAdmin]) {
      const body = response.body as PreviewBody;
      expect(body.distanceKm).toBe((anonymous.body as PreviewBody).distanceKm);
      expect(body.delayMinutes).toBe((anonymous.body as PreviewBody).delayMinutes);
      expectNoCoordinates(body);
    }
  });

  it('缺参、非 UUID 与不存在 UUID 统一 422', async () => {
    const missing = await server().get(PREVIEW_PATH).expect(422);
    expect((missing.body as ErrorBody).code).toBe('VALIDATION_ERROR');

    const partial = await server()
      .get(`${PREVIEW_PATH}?originCityId=${lisbon.id}`)
      .expect(422);
    expect((partial.body as ErrorBody).details).toContain('destinationCityId:isUuid');

    const malformed = await server()
      .get(previewQuery('not-a-uuid', paris.id))
      .expect(422);
    expect((malformed.body as ErrorBody).details).toContain('originCityId:isUuid');

    const unknownId = randomUUID();
    const notFound = await server()
      .get(previewQuery(unknownId, paris.id))
      .expect(422);
    expect((notFound.body as ErrorBody).details).toContain('originCityId:notFound');

    const notFoundDestination = await server()
      .get(previewQuery(lisbon.id, unknownId))
      .expect(422);
    expect((notFoundDestination.body as ErrorBody).details).toContain(
      'destinationCityId:notFound',
    );
  });

  it('未知额外 query 参数被全局 ValidationPipe 拒绝（422）', async () => {
    const response = await server()
      .get(`${previewQuery(lisbon.id, paris.id)}&extra=1`)
      .expect(422);
    const body = response.body as ErrorBody;
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(body.details?.some((detail) => detail.startsWith('extra:'))).toBe(true);
  });

  it('写方法不可达：只暴露 GET', async () => {
    const query = `?originCityId=${lisbon.id}&destinationCityId=${paris.id}`;
    await server().post(`${PREVIEW_PATH}${query}`).expect(404);
    await server().put(`${PREVIEW_PATH}${query}`).expect(404);
    await server().patch(`${PREVIEW_PATH}${query}`).expect(404);
    await server().delete(`${PREVIEW_PATH}${query}`).expect(404);
  });
});
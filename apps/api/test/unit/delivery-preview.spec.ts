import { describe, expect, it, vi } from 'vitest';
import { DeliveryPolicy } from '../../src/modules/delivery/delivery-policy.service';
import { DeliveryPreviewService } from '../../src/modules/delivery/delivery-preview.service';
import type { CityService } from '../../src/modules/profile/city.service';

interface FakeCity {
  id: string;
  name: string;
  countryCode: string;
  centroidLat: number;
  centroidLon: number;
}

const LISBON: FakeCity = {
  id: '11111111-1111-4111-8111-111111111111',
  name: '里斯本',
  countryCode: 'PT',
  centroidLat: 38.7223,
  centroidLon: -9.1393,
};
const PARIS: FakeCity = {
  id: '22222222-2222-4222-8222-222222222222',
  name: '巴黎',
  countryCode: 'FR',
  centroidLat: 48.8566,
  centroidLon: 2.3522,
};
const ANTIPODE: FakeCity = {
  id: '33333333-3333-4333-8333-333333333333',
  name: '对跖点',
  countryCode: 'NZ',
  centroidLat: -38.7223,
  centroidLon: 170.8607,
};
const BROKEN: FakeCity = {
  id: '44444444-4444-4444-8444-444444444444',
  name: '异常坐标城',
  countryCode: 'XX',
  centroidLat: 91,
  centroidLon: 0,
};

function makeService(cities: FakeCity[]): {
  service: DeliveryPreviewService;
  findManyByIds: ReturnType<typeof vi.fn>;
} {
  const byId = new Map(cities.map((city) => [city.id, city]));
  // 与真实仓储一致：IN 查询去重，同城重复 ID 只回一行
  const findManyByIds = vi.fn(async (ids: string[]) =>
    Array.from(new Set(ids))
      .map((id) => byId.get(id))
      .filter((city): city is FakeCity => city !== undefined),
  );
  const cityService = {
    findManyByIds,
    toSummary: (city: FakeCity) => ({ id: city.id, name: city.name, countryCode: city.countryCode }),
  } as unknown as CityService;
  return { service: new DeliveryPreviewService(cityService, new DeliveryPolicy()), findManyByIds };
}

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

describe('DeliveryPreviewService · 公开慢邮试算（G-03）', () => {
  it('同城距离 0，时长固定 12 小时 / 720 分钟，且只查一次城市目录', async () => {
    const { service, findManyByIds } = makeService([LISBON]);
    const result = await service.preview(LISBON.id, LISBON.id);
    expect(result.distanceKm).toBe(0);
    expect(result.delayMinutes).toBe(720);
    expect(result.delayHours).toBe(12);
    expect(
      Date.parse(result.estimatedDeliverAt) - Date.parse(result.estimatedSentAt),
    ).toBe(720 * 60_000);
    expect(findManyByIds).toHaveBeenCalledTimes(1);
    expect(findManyByIds).toHaveBeenCalledWith([LISBON.id, LISBON.id]);
    expect(result.originCity).toEqual(result.destinationCity);
  });

  it('跨城按大圆距离计算，时长位于 12–120 小时且随距离增加', async () => {
    const { service, findManyByIds } = makeService([LISBON, PARIS]);
    const result = await service.preview(LISBON.id, PARIS.id);
    expect(result.distanceKm).toBeGreaterThan(1400);
    expect(result.distanceKm).toBeLessThan(1700);
    expect(result.delayMinutes).toBeGreaterThan(720);
    expect(result.delayMinutes).toBeLessThan(7200);
    expect(result.delayHours).toBe(Number((result.delayMinutes / 60).toFixed(1)));
    expect(result.originCity).toEqual({ id: LISBON.id, name: '里斯本', countryCode: 'PT' });
    expect(result.destinationCity).toEqual({ id: PARIS.id, name: '巴黎', countryCode: 'FR' });
    expect(findManyByIds).toHaveBeenCalledTimes(1);
    expect(findManyByIds).toHaveBeenCalledWith([LISBON.id, PARIS.id]);
  });

  it('极远距离封顶 120 小时 / 7200 分钟', async () => {
    const { service } = makeService([LISBON, ANTIPODE]);
    const result = await service.preview(LISBON.id, ANTIPODE.id);
    expect(result.distanceKm).toBeGreaterThan(19_000);
    expect(result.delayMinutes).toBe(7200);
    expect(result.delayHours).toBe(120);
  });

  it('响应任何层级都不含经纬度字段', async () => {
    const { service } = makeService([LISBON, PARIS]);
    const result = await service.preview(LISBON.id, PARIS.id);
    const keys = collectKeys(JSON.parse(JSON.stringify(result)));
    expect(keys.filter((key) => /^(centroidLat|centroidLon|latitude|longitude|lat|lon)$/i.test(key))).toEqual([]);
    expect(keys.sort()).toEqual(
      [
        'originCity',
        'destinationCity',
        'id',
        'name',
        'countryCode',
        'id',
        'name',
        'countryCode',
        'distanceKm',
        'delayMinutes',
        'delayHours',
        'estimatedSentAt',
        'estimatedDeliverAt',
      ].sort(),
    );
  });

  it('查无城市统一 422，字段细节区分寄出与到达', async () => {
    const { service } = makeService([LISBON]);
    const missing = '99999999-9999-4999-8999-999999999999';
    await expect(service.preview(missing, LISBON.id)).rejects.toMatchObject({
      name: 'AppError',
      status: 422,
      code: 'VALIDATION_ERROR',
      details: ['originCityId:notFound'],
    });
    await expect(service.preview(LISBON.id, missing)).rejects.toMatchObject({
      name: 'AppError',
      status: 422,
      code: 'VALIDATION_ERROR',
      details: ['destinationCityId:notFound'],
    });
  });

  it('城市坐标异常时转 503，不泄露内部错误', async () => {
    const { service } = makeService([LISBON, BROKEN]);
    await expect(service.preview(LISBON.id, BROKEN.id)).rejects.toMatchObject({
      name: 'AppError',
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
  });
});
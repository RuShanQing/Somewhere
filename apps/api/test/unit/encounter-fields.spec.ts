import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  validateAgeBandRange,
  validateExcludedCityIds,
  validateGenderRange,
  validateLanguages,
  validateTopics,
} from '../../src/modules/profile/domain/encounter-fields';

describe('语言/话题词表校验', () => {
  it('接受词表内值并去重', () => {
    expect(validateLanguages(['zh', 'en', 'zh'])).toMatchObject({ ok: true, value: ['zh', 'en'] });
    expect(validateTopics(['写作', '编程'])).toMatchObject({ ok: true, value: ['写作', '编程'] });
  });

  it('拒绝词表外值、非数组、超上限', () => {
    expect(validateLanguages(['xx']).ok).toBe(false);
    expect(validateTopics(['不存在的词']).ok).toBe(false);
    expect(validateLanguages('zh').ok).toBe(false);
    expect(validateLanguages(['zh', 'en', 'ja', 'ko', 'es', 'fr']).ok).toBe(false); // 6 > 5
    expect(validateTopics(['语言', '宠物', '大自然', '诗', '冒险', '气候']).ok).toBe(false); // 6 > 5
  });

  it('词表替换后，旧文学心境词不再接受', () => {
    expect(validateTopics(['城市日常']).ok).toBe(false);
    expect(validateTopics(['雨天', '老街']).ok).toBe(false);
  });

  it('空数组合法（不限）', () => {
    expect(validateLanguages([])).toMatchObject({ ok: true, value: [] });
    expect(validateTopics([])).toMatchObject({ ok: true, value: [] });
  });
});

describe('性别/年龄范围校验', () => {
  it('接受枚举档位', () => {
    expect(validateGenderRange(['FEMALE', 'NON_BINARY'])).toMatchObject({ ok: true });
    expect(validateAgeBandRange(['AGE_25_34'])).toMatchObject({ ok: true });
  });

  it('拒绝非法档位', () => {
    expect(validateGenderRange(['ALIEN']).ok).toBe(false);
    expect(validateAgeBandRange(['AGE_0_17']).ok).toBe(false);
  });
});

describe('排除地区校验', () => {
  const uuid = '0b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f';

  it('接受合法 UUID 并去重', () => {
    expect(validateExcludedCityIds([uuid, uuid])).toMatchObject({ ok: true, value: [uuid] });
  });

  it('拒绝非 UUID 与超上限', () => {
    expect(validateExcludedCityIds(['not-a-uuid']).ok).toBe(false);
    expect(validateExcludedCityIds(Array.from({ length: 11 }, () => randomUUID())).ok).toBe(false);
  });
});
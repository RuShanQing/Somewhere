import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildEffectiveAllowedCodes,
  validateAgeBandRange,
  validateBio,
  validateExcludedCityIds,
  validateExcludedTopics,
  validateGenderRange,
  validateLanguages,
  validateTopics,
} from '../../src/modules/profile/domain/encounter-fields';

describe('语言/话题词表校验', () => {
  it('接受词表内值并去重，话题上限放宽至 8', () => {
    expect(validateLanguages(['zh', 'en', 'zh'])).toMatchObject({ ok: true, value: ['zh', 'en'] });
    expect(validateTopics(['写作', '编程'])).toMatchObject({ ok: true, value: ['写作', '编程'] });
    expect(
      validateTopics(['语言', '宠物', '大自然', '诗', '冒险', '气候', '写作', '编程']),
    ).toMatchObject({
      ok: true,
      value: ['语言', '宠物', '大自然', '诗', '冒险', '气候', '写作', '编程'],
    });
  });

  it('拒绝词表外值、非数组、超上限', () => {
    expect(validateLanguages(['xx']).ok).toBe(false);
    expect(validateTopics(['不存在的词']).ok).toBe(false);
    expect(validateLanguages('zh').ok).toBe(false);
    expect(validateLanguages(['zh', 'en', 'ja', 'ko', 'es', 'fr']).ok).toBe(false); // 6 > 5
    expect(
      validateTopics(['语言', '宠物', '大自然', '诗', '冒险', '气候', '写作', '编程', '设计']).ok,
    ).toBe(false); // 9 > 8
  });

  it('词表替换后，旧文学心境词不再接受', () => {
    expect(validateTopics(['城市日常']).ok).toBe(false);
    expect(validateTopics(['雨天', '老街']).ok).toBe(false);
  });

  it('空数组合法（不限）', () => {
    expect(validateLanguages([])).toMatchObject({ ok: true, value: [] });
    expect(validateTopics([])).toMatchObject({ ok: true, value: [] });
  });

  it('A-07 动态词表与软停用兼容：保留本人已选历史停用项，拒绝未选停用项与未知脏词', () => {
    const active = ['写作', '胶片'];
    const known = ['写作', '胶片', '魔术'];
    const allowedForOldUser = buildEffectiveAllowedCodes(active, known, ['魔术', '未知旧词']);
    expect(allowedForOldUser.sort()).toEqual(['写作', '胶片', '魔术'].sort());
    expect(validateTopics(['魔术', '胶片'], allowedForOldUser)).toMatchObject({
      ok: true,
      value: ['魔术', '胶片'],
    });
    expect(validateTopics(['未知旧词'], allowedForOldUser).ok).toBe(false);

    const allowedForNewUser = buildEffectiveAllowedCodes(active, known, []);
    expect(validateTopics(['胶片'], allowedForNewUser)).toMatchObject({ ok: true, value: ['胶片'] });
    expect(validateTopics(['魔术'], allowedForNewUser).ok).toBe(false);
    expect(validateExcludedTopics(['魔术'], allowedForNewUser).ok).toBe(false);
    expect(
      validateLanguages(
        ['sv'],
        buildEffectiveAllowedCodes(['zh', 'sv'], ['zh', 'sv', 'it'], []),
      ),
    ).toMatchObject({ ok: true, value: ['sv'] });
  });
});

describe('排除话题标签校验（OL-01）', () => {
  it('接受白名单词表并去重，上限 10', () => {
    expect(validateExcludedTopics([])).toMatchObject({ ok: true, value: [] });
    expect(validateExcludedTopics(['动漫', '动漫', '化妆'])).toMatchObject({
      ok: true,
      value: ['动漫', '化妆'],
    });
    expect(
      validateExcludedTopics([
        '语言',
        '宠物',
        '大自然',
        '诗',
        '冒险',
        '气候',
        '写作',
        '编程',
        '设计',
        '科幻',
      ]),
    ).toMatchObject({ ok: true });
  });

  it('拒绝词表外值、非数组与超过 10 个', () => {
    expect(validateExcludedTopics('动漫').ok).toBe(false);
    expect(validateExcludedTopics(['不存在']).ok).toBe(false);
    expect(validateExcludedTopics(['雨天']).ok).toBe(false);
    expect(
      validateExcludedTopics([
        '语言',
        '宠物',
        '大自然',
        '诗',
        '冒险',
        '气候',
        '写作',
        '编程',
        '设计',
        '科幻',
        '幻想',
      ]).ok,
    ).toBe(false); // 11 > 10
  });
});

describe('个人简介 bio 校验（OL-01）', () => {
  it('null 或纯空白归为空，正常文本保留换行并按 Unicode 码点计长', () => {
    expect(validateBio(null)).toEqual({ ok: true, value: null, errors: [] });
    expect(validateBio('')).toEqual({ ok: true, value: null, errors: [] });
    expect(validateBio('   \n\t  ')).toEqual({ ok: true, value: null, errors: [] });
    expect(validateBio('  第一行\r\n第二行  ')).toEqual({
      ok: true,
      value: '第一行\n第二行',
      errors: [],
    });
    // 300 个包含代理对的 Unicode 字符合法
    const exactly300 = '🌊'.repeat(300);
    expect(validateBio(exactly300)).toEqual({ ok: true, value: exactly300, errors: [] });
  });

  it('拒绝超过 300 字符或非字符串输入', () => {
    expect(validateBio('字'.repeat(301)).ok).toBe(false);
    expect(validateBio('🌊'.repeat(301)).ok).toBe(false);
    expect(validateBio(123).ok).toBe(false);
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
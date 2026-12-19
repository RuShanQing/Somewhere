import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LANGUAGE_OPTIONS,
  TOPIC_VOCAB,
} from '../../src/common/identity/encounter-options';
import {
  decideTaxonomyUpdate,
  normalizeAndValidateCode,
  normalizeAndValidateLabel,
  parseTaxonomySnapshot,
  validateSortOrder,
} from '../../src/modules/taxonomy/domain/taxonomy';

describe('A-07 词表领域规则', () => {
  it('TOPIC / LANGUAGE code 归一与格式校验', () => {
    expect(normalizeAndValidateCode('TOPIC', '  胶片摄影  ')).toEqual({
      ok: true,
      value: '胶片摄影',
    });
    expect(normalizeAndValidateCode('TOPIC', '   ').ok).toBe(false);
    expect(normalizeAndValidateCode('TOPIC', '含\n换行').ok).toBe(false);
    expect(normalizeAndValidateCode('TOPIC', '字'.repeat(33)).ok).toBe(false);

    expect(normalizeAndValidateCode('LANGUAGE', '  ZH-Hans  ')).toEqual({
      ok: true,
      value: 'zh-hans',
    });
    expect(normalizeAndValidateCode('LANGUAGE', 'sv')).toEqual({ ok: true, value: 'sv' });
    expect(normalizeAndValidateCode('LANGUAGE', 'x').ok).toBe(false);
    expect(normalizeAndValidateCode('LANGUAGE', '中文').ok).toBe(false);
    expect(normalizeAndValidateCode('LANGUAGE', 'en_US').ok).toBe(false);
  });

  it('label 与 sortOrder 边界校验', () => {
    expect(normalizeAndValidateLabel('  瑞典语 (sv)  ')).toEqual({
      ok: true,
      value: '瑞典语 (sv)',
    });
    expect(normalizeAndValidateLabel('').ok).toBe(false);
    expect(normalizeAndValidateLabel('a\tb').ok).toBe(false);
    expect(normalizeAndValidateLabel('字'.repeat(41)).ok).toBe(false);

    expect(validateSortOrder(0)).toEqual({ ok: true, value: 0 });
    expect(validateSortOrder(10000)).toEqual({ ok: true, value: 10000 });
    expect(validateSortOrder(-1).ok).toBe(false);
    expect(validateSortOrder(10001).ok).toBe(false);
    expect(validateSortOrder(1.5).ok).toBe(false);
  });

  it('decideTaxonomyUpdate：区分 EMPTY / NOOP / UPDATE / DISABLE', () => {
    const base = {
      kind: 'TOPIC' as const,
      code: '编程',
      label: '编程',
      isActive: true,
      sortOrder: 21,
    };

    expect(decideTaxonomyUpdate(base, {})).toEqual({ kind: 'EMPTY' });
    expect(
      decideTaxonomyUpdate(base, { label: '编程', isActive: true, sortOrder: 21 }),
    ).toEqual({ kind: 'NOOP' });
    expect(decideTaxonomyUpdate(base, { label: '软件工程' })).toEqual({
      kind: 'APPLY',
      action: 'UPDATE',
      next: { ...base, label: '软件工程' },
    });
    expect(decideTaxonomyUpdate(base, { isActive: false })).toEqual({
      kind: 'APPLY',
      action: 'DISABLE',
      next: { ...base, isActive: false },
    });
    expect(
      decideTaxonomyUpdate({ ...base, isActive: false }, { isActive: true }),
    ).toEqual({
      kind: 'APPLY',
      action: 'UPDATE',
      next: { ...base, isActive: true },
    });
  });

  it('parseTaxonomySnapshot 安全拒绝非法结构', () => {
    const valid = {
      kind: 'LANGUAGE',
      code: 'zh',
      label: '中文 (zh)',
      isActive: true,
      sortOrder: 1,
    };
    expect(parseTaxonomySnapshot(valid)).toEqual(valid);
    expect(parseTaxonomySnapshot(null)).toBeNull();
    expect(parseTaxonomySnapshot([])).toBeNull();
    expect(parseTaxonomySnapshot({ ...valid, kind: 'OTHER' })).toBeNull();
    expect(parseTaxonomySnapshot({ ...valid, isActive: 'true' })).toBeNull();
  });

  it('预置 taxonomy.json 与既有 27 话题 / 12 语言一一对应', () => {
    const seedPath = resolve(process.cwd(), 'prisma/data/taxonomy.json');
    const seed = JSON.parse(readFileSync(seedPath, 'utf8')) as Array<{
      kind: 'TOPIC' | 'LANGUAGE';
      code: string;
      label: string;
      sortOrder: number;
    }>;
    const topics = seed.filter((item) => item.kind === 'TOPIC');
    const languages = seed.filter((item) => item.kind === 'LANGUAGE');

    expect(topics.map((item) => item.code)).toEqual([...TOPIC_VOCAB]);
    expect(topics.map((item) => item.label)).toEqual([...TOPIC_VOCAB]);
    expect(topics.map((item) => item.sortOrder)).toEqual(
      TOPIC_VOCAB.map((_, index) => index + 1),
    );
    expect(languages.map((item) => item.code)).toEqual([...LANGUAGE_OPTIONS]);
    expect(languages.map((item) => item.sortOrder)).toEqual(
      LANGUAGE_OPTIONS.map((_, index) => index + 1),
    );
    expect(languages.every((item) => item.label.includes(item.code))).toBe(true);
  });
});

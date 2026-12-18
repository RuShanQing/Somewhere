import { describe, expect, it } from 'vitest';
import {
  mergeSimilarCandidates,
  type LiteratureSimilarCard,
} from '../../src/modules/literature/domain/literature-similarity';

function makeCard(
  workId: string,
  overrides: Partial<LiteratureSimilarCard> = {},
): LiteratureSimilarCard {
  return {
    workId,
    versionId: `ver-${workId}`,
    title: `Title ${workId}`,
    authorName: `Author ${workId}`,
    form: 'ESSAY',
    mood: 'ORDINARY_DAYS',
    displayLanguage: 'zh-Hans',
    sourceEdition: 'Public Domain',
    grantedAt: new Date('2026-11-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('文学离线静态相似领域规则', () => {
  it('mergeSimilarCandidates 优先静态向量并去重排己，不足时用标签回退补足并截断上限', () => {
    const vectorRows = [
      makeCard('source-work'),
      makeCard('vec-1'),
      makeCard('vec-2'),
      makeCard('vec-1'),
    ];
    const fallbackRows = [
      makeCard('vec-2'),
      makeCard('tag-1'),
      makeCard('tag-2'),
      makeCard('tag-3'),
    ];

    const merged = mergeSimilarCandidates('source-work', vectorRows, fallbackRows, 4);
    expect(merged.strategy).toBe('STATIC_VECTOR');
    expect(merged.items.map((item) => item.workId)).toEqual(['vec-1', 'vec-2', 'tag-1', 'tag-2']);

    const capped = mergeSimilarCandidates('source-work', vectorRows, fallbackRows, 2);
    expect(capped.strategy).toBe('STATIC_VECTOR');
    expect(capped.items.map((item) => item.workId)).toEqual(['vec-1', 'vec-2']);

    const overCap = mergeSimilarCandidates(
      'source-work',
      [makeCard('v1'), makeCard('v2'), makeCard('v3'), makeCard('v4'), makeCard('v5')],
      [],
      10,
    );
    expect(overCap.items.map((item) => item.workId)).toEqual(['v1', 'v2', 'v3', 'v4']);
  });

  it('无有效静态向量时切换为 TAG_FALLBACK，并在无候选或 limit=0 时返回空列表', () => {
    const fallbackOnly = mergeSimilarCandidates(
      'source-work',
      [makeCard('source-work')],
      [makeCard('tag-1'), makeCard('source-work'), makeCard('tag-2'), makeCard('tag-1')],
      4,
    );
    expect(fallbackOnly.strategy).toBe('TAG_FALLBACK');
    expect(fallbackOnly.items.map((item) => item.workId)).toEqual(['tag-1', 'tag-2']);

    const empty = mergeSimilarCandidates('source-work', [], [], 4);
    expect(empty.strategy).toBe('TAG_FALLBACK');
    expect(empty.items).toEqual([]);

    const zeroLimit = mergeSimilarCandidates('source-work', [makeCard('vec-1')], [makeCard('tag-1')], 0);
    expect(zeroLimit.strategy).toBe('TAG_FALLBACK');
    expect(zeroLimit.items).toEqual([]);
  });
});

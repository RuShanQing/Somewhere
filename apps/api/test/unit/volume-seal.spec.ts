import { describe, expect, it } from 'vitest';
import {
  canonicalVolumeManifest,
  deriveSealConfirmationView,
  hashVolumeManifest,
  summarizeVolumeManifest,
  type VolumeManifestFacts,
} from '../../src/modules/notebook/domain/volume-seal';

function facts(overrides: Partial<VolumeManifestFacts> = {}): VolumeManifestFacts {
  return {
    volume: {
      id: '11111111-1111-4111-8111-111111111111',
      spaceId: '22222222-2222-4222-8222-222222222222',
      year: 2028,
      coverPreset: 'ivory',
      coverTitle: '2028 年 · 我们的书',
      coverEpigraph: null,
    },
    chapters: [
      { id: '33333333-3333-4333-8333-333333333331', quarter: 1, title: '一月至三月' },
      { id: '33333333-3333-4333-8333-333333333332', quarter: 2, title: '四月至六月' },
    ],
    entries: [
      {
        id: '44444444-4444-4444-8444-444444444441',
        authorId: '55555555-5555-4555-8555-555555555551',
        kind: 'DIARY',
        chapterId: '33333333-3333-4333-8333-333333333331',
        title: '海风',
        content: { schemaVersion: 1, type: 'doc', content: [] },
        eventDate: '2028-02-01T00:00:00.000Z',
        revision: 1,
        placedAt: '2028-02-01T01:00:00.000Z',
        placementKey: 'a',
      },
    ],
    references: [
      {
        id: '66666666-6666-4666-8666-666666666661',
        postcardId: '77777777-7777-4777-8777-777777777771',
        chapterId: '33333333-3333-4333-8333-333333333331',
        placedAt: '2028-02-02T01:00:00.000Z',
        placementKey: 'b',
      },
    ],
    ...overrides,
  };
}

describe('MEM2-09 · 合册 manifest 与双确认纯策略', () => {
  it('同一组事实的顺序不同，哈希完全一致', () => {
    const base = facts();
    const reordered: VolumeManifestFacts = {
      ...base,
      chapters: [...base.chapters].reverse(),
      entries: [...base.entries].reverse(),
      references: [...base.references].reverse(),
    };
    expect(canonicalVolumeManifest(reordered)).toBe(canonicalVolumeManifest(base));
    expect(hashVolumeManifest(reordered)).toBe(hashVolumeManifest(base));
    expect(hashVolumeManifest(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('正文对象键顺序不影响哈希，但标题、修订与新增引用会改变哈希', () => {
    const base = facts();
    const reorderedContent = facts({
      entries: [
        {
          ...base.entries[0]!,
          content: { content: [], type: 'doc', schemaVersion: 1 },
        },
      ],
    });
    expect(hashVolumeManifest(reorderedContent)).toBe(hashVolumeManifest(base));

    const renamed = facts({
      entries: [{ ...base.entries[0]!, title: '另一页' }],
    });
    expect(hashVolumeManifest(renamed)).not.toBe(hashVolumeManifest(base));

    const revised = facts({
      entries: [{ ...base.entries[0]!, revision: 2 }],
    });
    expect(hashVolumeManifest(revised)).not.toBe(hashVolumeManifest(base));

    const extraReference = facts({
      references: [
        ...base.references,
        {
          id: '66666666-6666-4666-8666-666666666662',
          postcardId: '77777777-7777-4777-8777-777777777772',
          chapterId: null,
          placedAt: '2028-02-03T01:00:00.000Z',
          placementKey: 'c',
        },
      ],
    });
    expect(hashVolumeManifest(extraReference)).not.toBe(hashVolumeManifest(base));
  });

  it('MEM2-10 页码被作者撤回后不再进入 manifest，哈希随之变化', () => {
    const base = facts();
    const withdrawn = facts({ entries: [], references: base.references });
    expect(hashVolumeManifest(withdrawn)).not.toBe(hashVolumeManifest(base));
    // 撤回只影响「这一页在不在」，不影响其他事实的稳定编码。
    expect(canonicalVolumeManifest(withdrawn)).not.toContain('海风');
  });

  it('只有与当前哈希一致的票才计入双确认；旧版本票不伪造合册', () => {
    const view = deriveSealConfirmationView({
      confirmations: [
        { userId: 'me', manifestHash: 'a'.repeat(64) },
        { userId: 'counterpart', manifestHash: 'b'.repeat(64) },
      ],
      viewerId: 'me',
      counterpartId: 'counterpart',
      currentHash: 'a'.repeat(64),
    });
    expect(view).toEqual({ confirmedByMe: true, counterpartConfirmed: false });

    const matched = deriveSealConfirmationView({
      confirmations: [
        { userId: 'me', manifestHash: 'a'.repeat(64) },
        { userId: 'counterpart', manifestHash: 'a'.repeat(64) },
      ],
      viewerId: 'me',
      counterpartId: 'counterpart',
      currentHash: 'a'.repeat(64),
    });
    expect(matched).toEqual({ confirmedByMe: true, counterpartConfirmed: true });
  });

  it('MEM2-11 P7 附页只贡献 id + 不透明版本；版本变化使 manifestHash 改变', () => {
    const base = facts();
    const surprise = { id: '88888888-8888-4888-8888-888888888881', version: 1 };
    const withSurprise = facts({
      entries: [{ ...base.entries[0]!, surprise }],
    });
    const nextVersion = facts({
      entries: [{ ...base.entries[0]!, surprise: { ...surprise, version: 2 } }],
    });
    expect(hashVolumeManifest(withSurprise)).not.toBe(hashVolumeManifest(base));
    expect(hashVolumeManifest(nextVersion)).not.toBe(hashVolumeManifest(withSurprise));
    const canonical = canonicalVolumeManifest(withSurprise);
    expect(canonical).toContain('"version":1');
    // manifest 绝不含秘密原文或可被离线猜测的裸摘要。
    expect(canonical).not.toContain('SECRET_MARKER_NEVER_LEAK_123');
    expect(canonical).not.toContain('payload');
  });

  it('O-06：封面预设、书名、题词与章节名称任一变化都会改变 manifestHash', () => {
    const base = facts();
    const baseHash = hashVolumeManifest(base);

    const diffPreset = facts({ volume: { ...base.volume, coverPreset: 'sage' } });
    const diffTitle = facts({ volume: { ...base.volume, coverTitle: '山海来信集' } });
    const diffEpigraph = facts({ volume: { ...base.volume, coverEpigraph: '写给慢下来的日子' } });
    const diffChapter = facts({
      chapters: [{ ...base.chapters[0]!, title: '春日信笺' }, ...base.chapters.slice(1)],
    });

    expect(hashVolumeManifest(diffPreset)).not.toBe(baseHash);
    expect(hashVolumeManifest(diffTitle)).not.toBe(baseHash);
    expect(hashVolumeManifest(diffEpigraph)).not.toBe(baseHash);
    expect(hashVolumeManifest(diffChapter)).not.toBe(baseHash);
  });

  it('U-17 summarizeVolumeManifest 精确统计已发布页、非受限珍藏、已到期附页与季度分布，不含未统计项', () => {
    const base = facts();
    const empty = summarizeVolumeManifest({ ...base, entries: [], references: [] });
    expect(empty).toEqual({
      publishedEntryCount: 0,
      postcardReferenceCount: 0,
      unlockedSurpriseCount: 0,
      quarters: [
        {
          quarter: 1,
          chapterId: base.chapters[0]!.id,
          title: '一月至三月',
          publishedEntryCount: 0,
          postcardReferenceCount: 0,
          unlockedSurpriseCount: 0,
        },
        {
          quarter: 2,
          chapterId: base.chapters[1]!.id,
          title: '四月至六月',
          publishedEntryCount: 0,
          postcardReferenceCount: 0,
          unlockedSurpriseCount: 0,
        },
      ],
    });

    const summary = summarizeVolumeManifest({
      ...base,
      entries: [
        { ...base.entries[0]!, surprise: { id: '88888888-8888-4888-8888-888888888881', version: 1 } },
        {
          ...base.entries[0]!,
          id: '44444444-4444-4444-8444-444444444442',
          chapterId: base.chapters[1]!.id,
          placementKey: 'b',
        },
      ],
      references: [
        ...base.references,
        {
          id: '66666666-6666-4666-8666-666666666662',
          postcardId: '77777777-7777-4777-8777-777777777772',
          chapterId: base.chapters[1]!.id,
          placedAt: '2028-05-01T01:00:00.000Z',
          placementKey: 'c',
        },
      ],
    });
    expect(summary).toEqual({
      publishedEntryCount: 2,
      postcardReferenceCount: 2,
      unlockedSurpriseCount: 1,
      quarters: [
        {
          quarter: 1,
          chapterId: base.chapters[0]!.id,
          title: '一月至三月',
          publishedEntryCount: 1,
          postcardReferenceCount: 1,
          unlockedSurpriseCount: 1,
        },
        {
          quarter: 2,
          chapterId: base.chapters[1]!.id,
          title: '四月至六月',
          publishedEntryCount: 1,
          postcardReferenceCount: 1,
          unlockedSurpriseCount: 0,
        },
      ],
    });
  });
});

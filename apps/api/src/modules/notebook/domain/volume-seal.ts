import { createHash } from 'node:crypto';

/**
 * MEM2-09 合册 manifest：只由服务端从落库事实生成，不接受客户端提交内容。
 *
 * 只包含「已发布」的原创书页与珍藏引用；草稿永远不进入 manifest，也不阻断合册。
 * 邮局正文、当前可读性、封锁状态与媒体可用性都不参与哈希：这些必须保持动态检查，
 * 合册只固定「这本书当时由哪些页组成」，不固定它们此刻能否被读到。
 */

export const SEAL_HASH_PATTERN = /^[0-9a-f]{64}$/;

export interface VolumeManifestChapter {
  id: string;
  quarter: number;
  title: string;
}

export interface VolumeManifestEntry {
  id: string;
  authorId: string;
  kind: string;
  chapterId: string | null;
  title: string;
  content: unknown;
  eventDate: string | null;
  revision: number;
  placedAt: string;
  placementKey: string;
  /**
   * MEM2-11：隐藏附页只贡献 id + 不透明版本，绝不含载荷正文、媒体或可猜摘要。
   * 载荷 / 解锁计划 / 媒体变化递增 version，使旧合册确认自动失效。
   */
  surprise?: { id: string; version: number };
}

export interface VolumeManifestReference {
  id: string;
  postcardId: string;
  chapterId: string | null;
  placedAt: string;
  placementKey: string;
}

export interface VolumeManifestFacts {
  volume: {
    id: string;
    spaceId: string;
    year: number;
    coverPreset: string;
    coverTitle: string;
    coverEpigraph: string | null;
  };
  chapters: VolumeManifestChapter[];
  entries: VolumeManifestEntry[];
  references: VolumeManifestReference[];
}

export interface VolumeManifestQuarterSummary {
  quarter: number;
  chapterId: string;
  title: string;
  publishedEntryCount: number;
  postcardReferenceCount: number;
  unlockedSurpriseCount: number;
}

export interface VolumeManifestSummary {
  publishedEntryCount: number;
  postcardReferenceCount: number;
  unlockedSurpriseCount: number;
  quarters: VolumeManifestQuarterSummary[];
}

/**
 * U-17 合册确认核对清单统计：严格从已过滤的 VolumeManifestFacts 派生，
 * 仅统计已发布书页、非受限珍藏引用与已到期附页，绝不计入未发布条目或未到期附页。
 */
export function summarizeVolumeManifest(facts: VolumeManifestFacts): VolumeManifestSummary {
  const quarters = [...facts.chapters]
    .sort((left, right) => left.quarter - right.quarter || left.id.localeCompare(right.id))
    .map<VolumeManifestQuarterSummary>((chapter) => ({
      quarter: chapter.quarter,
      chapterId: chapter.id,
      title: chapter.title,
      publishedEntryCount: 0,
      postcardReferenceCount: 0,
      unlockedSurpriseCount: 0,
    }));
  const byChapter = new Map(quarters.map((item) => [item.chapterId, item]));
  let unlockedSurpriseCount = 0;

  for (const entry of facts.entries) {
    const chapter = entry.chapterId ? byChapter.get(entry.chapterId) : undefined;
    if (chapter) {
      chapter.publishedEntryCount += 1;
    }
    if (entry.surprise) {
      unlockedSurpriseCount += 1;
      if (chapter) {
        chapter.unlockedSurpriseCount += 1;
      }
    }
  }

  for (const reference of facts.references) {
    const chapter = reference.chapterId ? byChapter.get(reference.chapterId) : undefined;
    if (chapter) {
      chapter.postcardReferenceCount += 1;
    }
  }

  return {
    publishedEntryCount: facts.entries.length,
    postcardReferenceCount: facts.references.length,
    unlockedSurpriseCount,
    quarters,
  };
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

/** 稳定字符串：同一组事实无论查询顺序如何都得到同一结果。 */
export function canonicalVolumeManifest(facts: VolumeManifestFacts): string {
  const chapters = [...facts.chapters].sort(
    (left, right) => left.quarter - right.quarter || left.id.localeCompare(right.id),
  );
  const entries = [...facts.entries].sort(
    (left, right) =>
      left.placedAt.localeCompare(right.placedAt) ||
      left.placementKey.localeCompare(right.placementKey) ||
      left.id.localeCompare(right.id),
  );
  const references = [...facts.references].sort(
    (left, right) =>
      left.placedAt.localeCompare(right.placedAt) ||
      left.placementKey.localeCompare(right.placementKey) ||
      left.id.localeCompare(right.id),
  );
  return canonicalJson({
    volume: {
      id: facts.volume.id,
      spaceId: facts.volume.spaceId,
      year: facts.volume.year,
      coverPreset: facts.volume.coverPreset,
      coverTitle: facts.volume.coverTitle,
      coverEpigraph: facts.volume.coverEpigraph,
    },
    chapters: chapters.map((chapter) => ({
      id: chapter.id,
      quarter: chapter.quarter,
      title: chapter.title,
    })),
    entries: entries.map((entry) => ({
      id: entry.id,
      authorId: entry.authorId,
      kind: entry.kind,
      chapterId: entry.chapterId,
      title: entry.title,
      content: entry.content,
      eventDate: entry.eventDate,
      revision: entry.revision,
      placedAt: entry.placedAt,
      placementKey: entry.placementKey,
      ...(entry.surprise ? { surprise: entry.surprise } : {}),
    })),
    references: references.map((reference) => ({
      id: reference.id,
      postcardId: reference.postcardId,
      chapterId: reference.chapterId,
      placedAt: reference.placedAt,
      placementKey: reference.placementKey,
    })),
  });
}

/** 服务端唯一的版本标识；客户端只回传它，不参与生成。 */
export function hashVolumeManifest(facts: VolumeManifestFacts): string {
  return createHash('sha256').update(canonicalVolumeManifest(facts)).digest('hex');
}

export interface SealConfirmationFact {
  userId: string;
  manifestHash: string;
}

export interface SealConfirmationView {
  confirmedByMe: boolean;
  counterpartConfirmed: boolean;
}

/**
 * 只统计与「当前 manifest」哈希一致的票；旧版本的票保留在库里但不计票，
 * 因此内容变化后不需要额外的撤销流程，也不会被旧票伪造双确认。
 */
export function deriveSealConfirmationView(input: {
  confirmations: readonly SealConfirmationFact[];
  viewerId: string;
  counterpartId: string;
  currentHash: string;
}): SealConfirmationView {
  const confirmedByMe = input.confirmations.some(
    (item) => item.userId === input.viewerId && item.manifestHash === input.currentHash,
  );
  const counterpartConfirmed = input.confirmations.some(
    (item) => item.userId === input.counterpartId && item.manifestHash === input.currentHash,
  );
  return { confirmedByMe, counterpartConfirmed };
}

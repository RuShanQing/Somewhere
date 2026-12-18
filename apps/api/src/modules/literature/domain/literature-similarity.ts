import type { LiteraryFormValue } from './literature-form';
import type { LiteraryMoodValue } from './literature-mood';

export const LITERATURE_SIMILAR_DEFAULT_LIMIT = 4;
export const LITERATURE_SIMILAR_MAX_LIMIT = 4;

export const LITERATURE_SIMILAR_STRATEGIES = ['STATIC_VECTOR', 'TAG_FALLBACK'] as const;
export type LiteratureSimilarStrategy = (typeof LITERATURE_SIMILAR_STRATEGIES)[number];

export interface LiteratureSimilarCard {
  workId: string;
  versionId: string;
  title: string;
  authorName: string;
  form: LiteraryFormValue;
  mood: LiteraryMoodValue;
  displayLanguage: string;
  sourceEdition: string | null;
  grantedAt?: Date;
}

/**
 * 合并离线静态向量候选与标签回退候选：排己、按 workId 去重，并截取至多 limit 篇。
 */
export function mergeSimilarCandidates(
  sourceWorkId: string,
  vectorRows: readonly LiteratureSimilarCard[],
  fallbackRows: readonly LiteratureSimilarCard[],
  limit: number,
): { items: LiteratureSimilarCard[]; strategy: LiteratureSimilarStrategy } {
  const capped = Math.max(0, Math.min(limit, LITERATURE_SIMILAR_MAX_LIMIT));
  const seen = new Set<string>([sourceWorkId]);
  const vectorSelected: LiteratureSimilarCard[] = [];

  for (const row of vectorRows) {
    if (vectorSelected.length >= capped) {
      break;
    }
    if (seen.has(row.workId)) {
      continue;
    }
    seen.add(row.workId);
    vectorSelected.push(row);
  }

  const items: LiteratureSimilarCard[] = [...vectorSelected];
  for (const row of fallbackRows) {
    if (items.length >= capped) {
      break;
    }
    if (seen.has(row.workId)) {
      continue;
    }
    seen.add(row.workId);
    items.push(row);
  }

  return {
    items,
    strategy: vectorSelected.length > 0 ? 'STATIC_VECTOR' : 'TAG_FALLBACK',
  };
}

import type { LiteraryFormValue } from './literature-form';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RotationCandidate {
  workId: string;
  versionId: string;
  authorName: string;
  form: LiteraryFormValue;
  /** 该作品最近一次被选为期刊的 UTC 日期；从未入选为 null。 */
  lastSelectedAt: Date | null;
}

export interface RotationContext {
  issueDate: Date;
  /** 冷却天数：优先避开窗口内已推荐作品；候选不足时放宽。 */
  cooldownDays: number;
  recentAuthors: ReadonlySet<string>;
  recentForms: ReadonlySet<LiteraryFormValue>;
}

/**
 * 确定性选稿：
 * 1) 从未入选优先；2) 最久未推荐优先；3) 优先避开最近作者；4) 优先避开最近文体；
 * 5) 稳定 workId 排序。软约束只在仍有候选时生效，绝不放宽公开资格。
 */
export function selectRotationCandidate(
  candidates: readonly RotationCandidate[],
  context: RotationContext,
): RotationCandidate | null {
  if (candidates.length === 0) {
    return null;
  }

  const sorted = [...candidates].sort(compareCandidates);
  let pool = sorted;

  const threshold = context.issueDate.getTime() - context.cooldownDays * DAY_MS;
  const outsideCooldown = sorted.filter(
    (candidate) =>
      candidate.lastSelectedAt === null || candidate.lastSelectedAt.getTime() < threshold,
  );
  if (outsideCooldown.length > 0) {
    pool = outsideCooldown;
  }

  const authorDiverse = pool.filter((candidate) => !context.recentAuthors.has(candidate.authorName));
  if (authorDiverse.length > 0) {
    pool = authorDiverse;
  }

  const formDiverse = pool.filter((candidate) => !context.recentForms.has(candidate.form));
  if (formDiverse.length > 0) {
    pool = formDiverse;
  }

  return pool[0] ?? null;
}

function compareCandidates(left: RotationCandidate, right: RotationCandidate): number {
  if (left.lastSelectedAt === null && right.lastSelectedAt !== null) {
    return -1;
  }
  if (left.lastSelectedAt !== null && right.lastSelectedAt === null) {
    return 1;
  }
  if (left.lastSelectedAt !== null && right.lastSelectedAt !== null) {
    const delta = left.lastSelectedAt.getTime() - right.lastSelectedAt.getTime();
    if (delta !== 0) {
      return delta;
    }
  }
  return left.workId.localeCompare(right.workId);
}

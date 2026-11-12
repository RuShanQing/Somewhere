/**
 * 相遇推荐候选池与每日选择的纯领域规则（specs/18-encounters.md ENC-06，ADR-0001）。
 * 全部硬过滤、无权重排序；不依赖 NestJS / Prisma / 数据库。
 */

export type EncounterActiveReason = 'NOT_PARTICIPATING' | 'NOT_OPEN' | 'NO_CITY';

export interface EncounterProfile {
  userId: string;
  participate: boolean;
  receptionMode: 'OPEN' | 'RESTING' | 'CLOSED';
  cityId: string | null;
  gender: string | null;
  ageBand: string | null;
  languages: string[];
  topicTags: string[];
  genderRange: string[];
  ageBandRange: string[];
  excludedCityIds: string[];
}

/** 相对于 viewer 的关系集合（由 Reader 批量查询提供）。 */
export interface EncounterRelations {
  blockedIds: Set<string>;
  unarchivedPassageIds: Set<string>;
  pendingInvitationIds: Set<string>;
  declinedIds: Set<string>;
  recentShownIds: Set<string>;
}

/** 浏览资格前置：未参与 / 非 OPEN / 无城市时休眠。 */
export function encounterActiveReason(profile: EncounterProfile): EncounterActiveReason | null {
  if (!profile.participate) {
    return 'NOT_PARTICIPATING';
  }
  if (profile.receptionMode !== 'OPEN') {
    return 'NOT_OPEN';
  }
  if (!profile.cityId) {
    return 'NO_CITY';
  }
  return null;
}

/** 范围匹配：空范围 = 不限；未填/不透露只在不限时匹配；具体值须在范围内。 */
function rangeMatch(range: string[], value: string | null): boolean {
  if (range.length === 0) {
    return true;
  }
  if (value === null || value === 'UNDISCLOSED') {
    return false;
  }
  return range.includes(value);
}

function intersects(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) {
    return true;
  }
  const set = new Set(a);
  return b.some((item) => set.has(item));
}

/** 候选池谓词：对方须全部满足（viewer 已通过浏览资格前置）。 */
export function isEncounterCandidate(
  viewer: EncounterProfile,
  candidate: EncounterProfile,
  relations: EncounterRelations,
): boolean {
  if (candidate.userId === viewer.userId) {
    return false;
  }
  if (!candidate.participate || candidate.receptionMode !== 'OPEN' || !candidate.cityId) {
    return false;
  }
  if (!rangeMatch(viewer.genderRange, candidate.gender)) {
    return false;
  }
  if (!rangeMatch(candidate.genderRange, viewer.gender)) {
    return false;
  }
  if (!rangeMatch(viewer.ageBandRange, candidate.ageBand)) {
    return false;
  }
  if (!rangeMatch(candidate.ageBandRange, viewer.ageBand)) {
    return false;
  }
  if (!intersects(viewer.languages, candidate.languages)) {
    return false;
  }
  if (!intersects(viewer.topicTags, candidate.topicTags)) {
    return false;
  }
  if (viewer.excludedCityIds.includes(candidate.cityId)) {
    return false;
  }
  if (viewer.cityId && candidate.excludedCityIds.includes(viewer.cityId)) {
    return false;
  }
  if (relations.blockedIds.has(candidate.userId)) {
    return false;
  }
  if (relations.unarchivedPassageIds.has(candidate.userId)) {
    return false;
  }
  if (relations.pendingInvitationIds.has(candidate.userId)) {
    return false;
  }
  if (relations.declinedIds.has(candidate.userId)) {
    return false;
  }
  if (relations.recentShownIds.has(candidate.userId)) {
    return false;
  }
  return true;
}

/** UTC 日期键（YYYY-MM-DD）。 */
export function encounterDateKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 每日确定性选择：种子 = hash(viewerId + ':' + dateKey)，对候选确定性洗牌取前 count。
 * 当日固定、刷新不重抽；无排名。先排序保证输入顺序无关。
 */
export function selectDailyEncounters(
  viewerId: string,
  dateKey: string,
  candidateIds: string[],
  count: number,
): string[] {
  const sorted = [...candidateIds].sort();
  const rand = mulberry32(hashString(`${viewerId}:${dateKey}`));
  for (let i = sorted.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = sorted[i]!;
    sorted[i] = sorted[j]!;
    sorted[j] = tmp;
  }
  return sorted.slice(0, Math.max(0, count));
}
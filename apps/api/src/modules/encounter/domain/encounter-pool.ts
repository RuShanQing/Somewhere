/**
 * 相遇 2.0 两阶段匹配引擎纯领域规则（specs/18-encounters.md ENC-06 / ENC-14.2，ADR-0014）。
 * Stage 1 硬过滤 + Stage 2 内部软排序；无副作用，不依赖 NestJS / Prisma / 数据库。
 */
import { ENCOUNTER_ACTIVE_WINDOW_DAYS } from '../../../common/identity/encounter-options';

const DAY_MS = 24 * 60 * 60 * 1000;

export const WEIGHT_INTEREST = 0.55;
export const WEIGHT_REPLY_HEALTH = 0.3;
export const WEIGHT_ACTIVITY = 0.15;
export const JITTER_AMPLITUDE = 0.05;
export const REPLY_HEALTH_MIN_SAMPLES = 3;
export const REPLY_HEALTH_PRIOR = 0.5;
export const REPLY_HEALTH_PRIOR_STRENGTH = 2;
export const ACTIVITY_DECAY_HALF_LIFE_DAYS = 7;

export type EncounterActiveReason = 'NOT_PARTICIPATING' | 'NOT_OPEN' | 'NO_CITY' | 'RESTRICTED';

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
  excludedTopicTags: string[];
  lastActiveAt: Date | null;
}

export interface EncounterFilterOptions {
  /** 是否在 Stage 1 强制要求话题标签非空交集（每日推荐保持 true，公开信/探索软排序可设为 false）。 */
  requireTopicIntersection?: boolean;
  /** 活跃窗口天数，默认 14 天。 */
  activeWindowDays?: number;
}

/** 匿名回复健康度统计输入（仅服务端内部计算，绝不对外暴露）。 */
export interface ReplyHealthMetric {
  receivedCount: number;
  repliedCount: number;
  replyRate: number | null;
}

export interface RankEncounterOptions {
  dateKey: string;
  now: Date;
  replyHealthByUserId?: ReadonlyMap<string, ReplyHealthMetric>;
  /** pgvector 余弦相似度（[0, 1]）；缺失的候选平滑降级 Jaccard 标签重合度。 */
  semanticSimilarityByUserId?: ReadonlyMap<string, number>;
  limit?: number;
}

/** 相对于 viewer 的关系集合（由 Reader 批量查询提供）。 */
export interface EncounterRelations {
  blockedIds: Set<string>;
  unarchivedPassageIds: Set<string>;
  pendingInvitationIds: Set<string>;
  declinedIds: Set<string>;
  recentShownIds: Set<string>;
  /** 有效 INVITE_RESTRICTED / LOGIN_SUSPENDED 用户（限制单 Reader 提供）。 */
  restrictedIds?: Set<string>;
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

/** 14 天活跃窗口硬边界：null 或超过 windowDays 天视为不活跃。 */
export function isWithinActiveWindow(
  lastActiveAt: Date | null,
  now: Date,
  windowDays: number = ENCOUNTER_ACTIVE_WINDOW_DAYS,
): boolean {
  if (lastActiveAt === null) {
    return false;
  }
  return now.getTime() - lastActiveAt.getTime() <= windowDays * DAY_MS;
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

function intersects(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) {
    return true;
  }
  const set = new Set(a);
  return b.some((item) => set.has(item));
}

function hasAnyOverlap(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) {
    return false;
  }
  const set = new Set(a);
  return b.some((item) => set.has(item));
}

/** Stage 1 候选池硬过滤谓词：对方须全部满足（viewer 已通过浏览资格前置）。 */
export function isEncounterCandidate(
  viewer: EncounterProfile,
  candidate: EncounterProfile,
  relations: EncounterRelations,
  now: Date = new Date(),
  options: EncounterFilterOptions = {},
): boolean {
  const requireTopicIntersection = options.requireTopicIntersection ?? true;
  const activeWindowDays = options.activeWindowDays ?? ENCOUNTER_ACTIVE_WINDOW_DAYS;

  if (candidate.userId === viewer.userId) {
    return false;
  }
  if (!candidate.participate || candidate.receptionMode !== 'OPEN' || !candidate.cityId) {
    return false;
  }
  if (!isWithinActiveWindow(candidate.lastActiveAt, now, activeWindowDays)) {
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
  if (hasAnyOverlap(viewer.excludedTopicTags, candidate.topicTags)) {
    return false;
  }
  if (hasAnyOverlap(candidate.excludedTopicTags, viewer.topicTags)) {
    return false;
  }
  if (requireTopicIntersection && !intersects(viewer.topicTags, candidate.topicTags)) {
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
  if (relations.restrictedIds?.has(candidate.userId)) {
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

/** Stage 2a：兴趣重合度（[0, 1]），Jaccard 相似度结合标签交集广度。 */
export function computeInterestScore(
  viewerTags: readonly string[],
  candidateTags: readonly string[],
): number {
  const left = new Set(viewerTags);
  const right = new Set(candidateTags);
  if (left.size === 0 || right.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const tag of left) {
    if (right.has(tag)) {
      intersection += 1;
    }
  }
  if (intersection === 0) {
    return 0;
  }
  const union = left.size + right.size - intersection;
  const jaccard = intersection / union;
  const intersectionBreadth = Math.min(1, intersection / 3);
  return 0.8 * jaccard + 0.2 * intersectionBreadth;
}

/**
 * Stage 2b：回复健康度（[0, 1]）。
 * 历史收信样本 < 3 时赋予贝叶斯中性先验 0.5，防止新用户冷启动永久沉底；
 * 样本 >= 3 时做贝叶斯平滑，避免极小样本剧烈抖动。
 */
export function computeReplyHealthScore(metric?: ReplyHealthMetric | null): number {
  if (!metric || metric.receivedCount < REPLY_HEALTH_MIN_SAMPLES) {
    return REPLY_HEALTH_PRIOR;
  }
  const clampedReplied = Math.max(0, Math.min(metric.repliedCount, metric.receivedCount));
  return (
    (clampedReplied + REPLY_HEALTH_PRIOR_STRENGTH * REPLY_HEALTH_PRIOR) /
    (metric.receivedCount + REPLY_HEALTH_PRIOR_STRENGTH)
  );
}

/** Stage 2c：活跃度指数时间衰减（[0, 1]），半衰期 7 天。 */
export function computeActivityScore(lastActiveAt: Date | null, now: Date): number {
  if (lastActiveAt === null) {
    return 0;
  }
  const ageDays = Math.max(0, now.getTime() - lastActiveAt.getTime()) / DAY_MS;
  return Math.pow(0.5, ageDays / ACTIVITY_DECAY_HALF_LIFE_DAYS);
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

/** Stage 2d：防过载确定性轻扰动（[0, 0.05)），种子 = hash(viewerId + ':' + dateKey + ':' + targetId)。 */
export function computeDeterministicJitter(
  viewerId: string,
  dateKey: string,
  targetId: string,
): number {
  const rand = mulberry32(hashString(`${viewerId}:${dateKey}:${targetId}`));
  return rand() * JITTER_AMPLITUDE;
}

/** Stage 2 内部软排序综合分（绝不对外返回）；有向量时用余弦相似度替代 Jaccard。 */
export function scoreEncounterCandidate(
  viewer: EncounterProfile,
  candidate: EncounterProfile,
  dateKey: string,
  now: Date,
  replyHealth?: ReplyHealthMetric | null,
  semanticSimilarity?: number | null,
): number {
  const interest =
    typeof semanticSimilarity === 'number' && Number.isFinite(semanticSimilarity)
      ? Math.max(0, Math.min(1, semanticSimilarity))
      : computeInterestScore(viewer.topicTags, candidate.topicTags);
  const replyHealthScore = computeReplyHealthScore(replyHealth);
  const activity = computeActivityScore(candidate.lastActiveAt, now);
  const jitter = computeDeterministicJitter(viewer.userId, dateKey, candidate.userId);
  return (
    WEIGHT_INTEREST * interest +
    WEIGHT_REPLY_HEALTH * replyHealthScore +
    WEIGHT_ACTIVITY * activity +
    jitter
  );
}

/** Stage 2 对通过硬过滤的候选按内部软排序降序排列（输入顺序无关，可选截取前 limit 条）。 */
export function rankEncounterCandidates<T extends EncounterProfile>(
  viewer: EncounterProfile,
  candidates: readonly T[],
  options: RankEncounterOptions,
): T[] {
  const scored = candidates.map((candidate) => ({
    candidate,
    score: scoreEncounterCandidate(
      viewer,
      candidate,
      options.dateKey,
      options.now,
      options.replyHealthByUserId?.get(candidate.userId),
      options.semanticSimilarityByUserId?.get(candidate.userId),
    ),
  }));
  scored.sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }
    return left.candidate.userId.localeCompare(right.candidate.userId);
  });
  const ordered = scored.map((item) => item.candidate);
  if (options.limit === undefined) {
    return ordered;
  }
  return ordered.slice(0, Math.max(0, options.limit));
}

/**
 * 每日确定性选择：种子 = hash(viewerId + ':' + dateKey)，对候选确定性洗牌取前 count。
 * 保留供确定性洗牌场景复用；先排序保证输入顺序无关。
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
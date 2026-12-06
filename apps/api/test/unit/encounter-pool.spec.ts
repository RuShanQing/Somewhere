import { describe, expect, it } from 'vitest';
import {
  computeActivityScore,
  computeDeterministicJitter,
  computeInterestScore,
  computeReplyHealthScore,
  encounterActiveReason,
  encounterDateKey,
  isEncounterCandidate,
  isWithinActiveWindow,
  rankEncounterCandidates,
  scoreEncounterCandidate,
  selectDailyEncounters,
  type EncounterProfile,
  type EncounterRelations,
  type ReplyHealthMetric,
} from '../../src/modules/encounter/domain/encounter-pool';

const NOW = new Date('2026-11-11T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function profile(overrides: Partial<EncounterProfile> = {}): EncounterProfile {
  return {
    userId: 'viewer',
    participate: true,
    receptionMode: 'OPEN',
    cityId: 'city-a',
    gender: null,
    ageBand: null,
    languages: [],
    topicTags: [],
    genderRange: [],
    ageBandRange: [],
    excludedCityIds: [],
    excludedTopicTags: [],
    lastActiveAt: NOW,
    ...overrides,
  };
}

function relations(overrides: Partial<EncounterRelations> = {}): EncounterRelations {
  return {
    blockedIds: new Set(),
    unarchivedPassageIds: new Set(),
    pendingInvitationIds: new Set(),
    declinedIds: new Set(),
    recentShownIds: new Set(),
    ...overrides,
  };
}

const candidate = profile({ userId: 'candidate', cityId: 'city-b' });

describe('浏览资格', () => {
  it('未参与 / 非 OPEN / 无城市分别给出原因，全部满足为 null', () => {
    expect(encounterActiveReason(profile({ participate: false }))).toBe('NOT_PARTICIPATING');
    expect(encounterActiveReason(profile({ receptionMode: 'RESTING' }))).toBe('NOT_OPEN');
    expect(encounterActiveReason(profile({ cityId: null }))).toBe('NO_CITY');
    expect(encounterActiveReason(profile())).toBeNull();
  });
});

describe('候选池谓词（Stage 1 硬过滤）', () => {
  const viewer = profile();

  it('排除自己、未参与、非 OPEN、无城市的对方', () => {
    expect(isEncounterCandidate(viewer, profile({ userId: 'viewer' }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, profile({ userId: 'c', participate: false }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, profile({ userId: 'c', receptionMode: 'CLOSED' }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, profile({ userId: 'c', cityId: null }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations(), NOW)).toBe(true);
  });

  it('14 天活跃窗口边界：<= 14 天通过，> 14 天或 null 排除', () => {
    const exact14d = new Date(NOW.getTime() - 14 * DAY_MS);
    const over14d = new Date(NOW.getTime() - 14 * DAY_MS - 1);
    expect(isWithinActiveWindow(NOW, NOW)).toBe(true);
    expect(isWithinActiveWindow(exact14d, NOW)).toBe(true);
    expect(isWithinActiveWindow(over14d, NOW)).toBe(false);
    expect(isWithinActiveWindow(null, NOW)).toBe(false);

    expect(
      isEncounterCandidate(viewer, profile({ userId: 'c', cityId: 'city-b', lastActiveAt: exact14d }), relations(), NOW),
    ).toBe(true);
    expect(
      isEncounterCandidate(viewer, profile({ userId: 'c', cityId: 'city-b', lastActiveAt: over14d }), relations(), NOW),
    ).toBe(false);
    expect(
      isEncounterCandidate(viewer, profile({ userId: 'c', cityId: 'city-b', lastActiveAt: null }), relations(), NOW),
    ).toBe(false);
  });

  it('性别范围：不限穿透；设范围后未填/不透露不穿透；具体值须在范围内', () => {
    //  viewer 不限 → 对方未填也匹配
    expect(isEncounterCandidate(viewer, candidate, relations(), NOW)).toBe(true);
    const ranged = profile({ genderRange: ['FEMALE'] });
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', gender: null }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', gender: 'UNDISCLOSED' }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', gender: 'FEMALE' }), relations(), NOW)).toBe(true);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', gender: 'MALE' }), relations(), NOW)).toBe(false);
    // 反向对称：对方设范围，viewer 未填 → 不匹配
    const candidateRanged = profile({ userId: 'c', genderRange: ['MALE'] });
    expect(isEncounterCandidate(viewer, candidateRanged, relations(), NOW)).toBe(false);
  });

  it('年龄范围双向匹配', () => {
    const ranged = profile({ ageBandRange: ['AGE_25_34'] });
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', ageBand: 'AGE_25_34' }), relations(), NOW)).toBe(true);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', ageBand: 'AGE_35_44' }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', ageBand: null }), relations(), NOW)).toBe(false);
  });

  it('语言/话题：任一方未选不限，否则须交集非空（可关闭话题硬交集供软排序复用）', () => {
    expect(isEncounterCandidate(profile({ languages: ['zh'] }), profile({ userId: 'c', languages: ['en'] }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(profile({ languages: ['zh'] }), profile({ userId: 'c', languages: ['zh', 'en'] }), relations(), NOW)).toBe(true);
    expect(isEncounterCandidate(profile({ languages: ['zh'] }), profile({ userId: 'c', languages: [] }), relations(), NOW)).toBe(true);
    expect(isEncounterCandidate(profile({ topicTags: ['写作'] }), profile({ userId: 'c', topicTags: ['编程'] }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(profile({ topicTags: ['写作'] }), profile({ userId: 'c', topicTags: ['写作'] }), relations(), NOW)).toBe(true);
    expect(
      isEncounterCandidate(
        profile({ topicTags: ['写作'] }),
        profile({ userId: 'c', topicTags: ['编程'] }),
        relations(),
        NOW,
        { requireTopicIntersection: false },
      ),
    ).toBe(true);
  });

  it('双向排除标签：任一方排除对方兴趣标签即过滤', () => {
    const v = profile({ topicTags: ['写作', '诗'], excludedTopicTags: ['动漫'] });
    const cWithExcluded = profile({ userId: 'c1', cityId: 'city-b', topicTags: ['写作', '动漫'] });
    const cExcludesViewer = profile({ userId: 'c2', cityId: 'city-b', topicTags: ['写作'], excludedTopicTags: ['诗'] });
    const cClean = profile({ userId: 'c3', cityId: 'city-b', topicTags: ['写作', '设计'], excludedTopicTags: ['气候'] });

    expect(isEncounterCandidate(v, cWithExcluded, relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(v, cExcludesViewer, relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(v, cClean, relations(), NOW)).toBe(true);
  });

  it('排除地区双向生效', () => {
    expect(isEncounterCandidate(profile({ excludedCityIds: ['city-b'] }), candidate, relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, profile({ userId: 'c', cityId: 'city-b', excludedCityIds: ['city-a'] }), relations(), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations(), NOW)).toBe(true);
  });

  it('封锁 / 未归档共途 / PENDING / 拒绝 / 冷却 各自排除', () => {
    expect(isEncounterCandidate(viewer, candidate, relations({ blockedIds: new Set(['candidate']) }), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ unarchivedPassageIds: new Set(['candidate']) }), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ pendingInvitationIds: new Set(['candidate']) }), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ declinedIds: new Set(['candidate']) }), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ recentShownIds: new Set(['candidate']) }), NOW)).toBe(false);
  });

  it('有效限制单用户从候选池过滤；未提供 restrictedIds 时不影响既有行为', () => {
    expect(isEncounterCandidate(viewer, candidate, relations({ restrictedIds: new Set(['candidate']) }), NOW)).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ restrictedIds: new Set(['someone-else']) }), NOW)).toBe(true);
    expect(isEncounterCandidate(viewer, candidate, relations(), NOW)).toBe(true);
  });
});

describe('两阶段匹配引擎（Stage 2 软排序）', () => {
  it('兴趣重合度（Jaccard + 交集）：重合越多分数越高，无交集为 0', () => {
    const viewerTags = ['写作', '编程', '设计'];
    expect(computeInterestScore(viewerTags, ['科幻'])).toBe(0);
    expect(computeInterestScore([], [])).toBe(0);

    const low = computeInterestScore(viewerTags, ['写作', '科幻', '幻想', '魔术']);
    const mid = computeInterestScore(viewerTags, ['写作', '编程']);
    const full = computeInterestScore(viewerTags, ['写作', '编程', '设计']);
    expect(low).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(low);
    expect(full).toBe(1);

    // 相同 Jaccard（0.5）下，交集数更多者略优
    const oneShared = computeInterestScore(['写作', '编程'], ['写作']);
    const twoShared = computeInterestScore(['写作', '编程'], ['写作', '编程', '设计', '诗']);
    expect(twoShared).toBeGreaterThan(oneShared);
  });

  it('回复健康度：历史收信 < 3 赋予贝叶斯中性先验 0.5，防新号沉底', () => {
    expect(computeReplyHealthScore(undefined)).toBe(0.5);
    expect(computeReplyHealthScore(null)).toBe(0.5);
    expect(computeReplyHealthScore({ receivedCount: 0, repliedCount: 0, replyRate: null })).toBe(0.5);
    expect(computeReplyHealthScore({ receivedCount: 1, repliedCount: 0, replyRate: 0 })).toBe(0.5);
    expect(computeReplyHealthScore({ receivedCount: 2, repliedCount: 0, replyRate: 0 })).toBe(0.5);
    expect(computeReplyHealthScore({ receivedCount: 2, repliedCount: 2, replyRate: 1 })).toBe(0.5);

    const lowResponder = computeReplyHealthScore({ receivedCount: 10, repliedCount: 0, replyRate: 0 });
    const highResponder = computeReplyHealthScore({ receivedCount: 10, repliedCount: 10, replyRate: 1 });
    expect(lowResponder).toBeLessThan(0.5);
    expect(highResponder).toBeGreaterThan(0.5);
  });

  it('活跃度时间衰减：随距今时长单调指数衰减，null 为 0', () => {
    expect(computeActivityScore(null, NOW)).toBe(0);
    const fresh = computeActivityScore(NOW, NOW);
    const day7 = computeActivityScore(new Date(NOW.getTime() - 7 * DAY_MS), NOW);
    const day14 = computeActivityScore(new Date(NOW.getTime() - 14 * DAY_MS), NOW);
    expect(fresh).toBeCloseTo(1, 6);
    expect(day7).toBeCloseTo(0.5, 6);
    expect(day14).toBeCloseTo(0.25, 6);
    expect(fresh).toBeGreaterThan(day7);
    expect(day7).toBeGreaterThan(day14);
  });

  it('防过载确定性轻扰动：同一 viewer+date+target 恒定，跨日或跨 viewer 变化且幅度有界', () => {
    const a1 = computeDeterministicJitter('viewer-1', '2026-11-11', 'target-a');
    const a2 = computeDeterministicJitter('viewer-1', '2026-11-11', 'target-a');
    const nextDay = computeDeterministicJitter('viewer-1', '2026-11-12', 'target-a');
    const otherViewer = computeDeterministicJitter('viewer-2', '2026-11-11', 'target-a');
    expect(a1).toBe(a2);
    expect(a1).toBeGreaterThanOrEqual(0);
    expect(a1).toBeLessThan(0.05);
    expect(nextDay).not.toBe(a1);
    expect(otherViewer).not.toBe(a1);
  });

  it('语义相似度替代 Jaccard：有向量用余弦，无向量平滑降级 Jaccard；分值钳位 [0,1]', () => {
    const viewer = profile({ userId: 'viewer-sem', topicTags: ['写作', '大自然'] });
    const dateKey = '2026-11-11';
    // 标签重合低但 bio 语义相近（余弦 0.9）
    const semanticNear = profile({ userId: 'c-sem', topicTags: ['写作'], lastActiveAt: NOW });
    // 标签全重合但语义远（无向量）
    const tagNear = profile({ userId: 'c-tag', topicTags: ['写作', '大自然'], lastActiveAt: NOW });

    const withVectors = rankEncounterCandidates(viewer, [tagNear, semanticNear], {
      dateKey,
      now: NOW,
      semanticSimilarityByUserId: new Map([['c-sem', 0.9]]),
    });
    expect(withVectors.map((c) => c.userId)).toEqual(['c-sem', 'c-tag']);

    // 双方向量缺失（map 无条目）→ 降级 Jaccard：标签全重合者靠前
    const withoutVectors = rankEncounterCandidates(viewer, [semanticNear, tagNear], {
      dateKey,
      now: NOW,
    });
    expect(withoutVectors.map((c) => c.userId)).toEqual(['c-tag', 'c-sem']);

    // 部分候选有向量：各自用各自口径，互不影响
    expect(
      scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW, null, 1.5),
    ).toBe(scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW, null, 1));
    expect(
      scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW, null, -0.2),
    ).toBe(scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW, null, 0));
    // null / undefined 均降级 Jaccard
    expect(scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW, null, null)).toBe(
      scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW),
    );
    // 非有限值（NaN / Infinity）降级 Jaccard，不得污染排序
    expect(scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW, null, Number.NaN)).toBe(
      scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW),
    );
    expect(
      scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW, null, Number.POSITIVE_INFINITY),
    ).toBe(scoreEncounterCandidate(viewer, semanticNear, dateKey, NOW));
  });

  it('每日快照不再硬截断 3 张：未传 limit 返回全部排序候选', () => {
    const viewer = profile({ userId: 'viewer-pool', topicTags: ['写作'] });
    const candidates = ['p1', 'p2', 'p3', 'p4', 'p5'].map((id) =>
      profile({ userId: id, topicTags: ['写作'], lastActiveAt: NOW }),
    );
    const ranked = rankEncounterCandidates(viewer, candidates, {
      dateKey: '2026-11-11',
      now: NOW,
    });
    expect(ranked).toHaveLength(5);
    expect(new Set(ranked.map((c) => c.userId)).size).toBe(5);
  });

  it('综合排序：兴趣权重主导；新号先验高于低回复老号；活跃衰减生效；输入顺序无关', () => {
    const viewer = profile({ userId: 'viewer-rank', topicTags: ['写作', '编程', '设计'] });
    const dateKey = '2026-11-11';

    const highInterest = profile({
      userId: 'c-interest',
      topicTags: ['写作', '编程', '设计'],
      lastActiveAt: new Date(NOW.getTime() - 10 * DAY_MS),
    });
    const lowInterestFresh = profile({
      userId: 'c-low-interest',
      topicTags: ['写作', '科幻', '幻想', '魔术', '化妆'],
      lastActiveAt: NOW,
    });
    expect(
      scoreEncounterCandidate(viewer, highInterest, dateKey, NOW),
    ).toBeGreaterThan(scoreEncounterCandidate(viewer, lowInterestFresh, dateKey, NOW));

    // 回复健康度对比：新号（0 收信 -> 0.5）高于高收信不回老号（10 收 0 回），低于高回复老号（10 收 10 回）
    const healthyVet = profile({ userId: 'c-healthy', topicTags: ['写作', '编程'], lastActiveAt: NOW });
    const newcomer = profile({ userId: 'c-newcomer', topicTags: ['写作', '编程'], lastActiveAt: NOW });
    const silentVet = profile({ userId: 'c-silent', topicTags: ['写作', '编程'], lastActiveAt: NOW });
    const metrics = new Map<string, ReplyHealthMetric>([
      ['c-healthy', { receivedCount: 10, repliedCount: 10, replyRate: 1 }],
      ['c-newcomer', { receivedCount: 0, repliedCount: 0, replyRate: null }],
      ['c-silent', { receivedCount: 10, repliedCount: 0, replyRate: 0 }],
    ]);

    const rankedForward = rankEncounterCandidates(viewer, [silentVet, newcomer, healthyVet], {
      dateKey,
      now: NOW,
      replyHealthByUserId: metrics,
    });
    const rankedReverse = rankEncounterCandidates(viewer, [healthyVet, newcomer, silentVet], {
      dateKey,
      now: NOW,
      replyHealthByUserId: metrics,
    });
    expect(rankedForward.map((c) => c.userId)).toEqual(['c-healthy', 'c-newcomer', 'c-silent']);
    expect(rankedReverse.map((c) => c.userId)).toEqual(['c-healthy', 'c-newcomer', 'c-silent']);

    // 活跃衰减：兴趣与回复健康相同，刚活跃者排在 13 天前活跃者之前
    const recent = profile({ userId: 'c-recent', topicTags: ['写作', '编程'], lastActiveAt: NOW });
    const stale = profile({
      userId: 'c-stale',
      topicTags: ['写作', '编程'],
      lastActiveAt: new Date(NOW.getTime() - 13 * DAY_MS),
    });
    const byActivity = rankEncounterCandidates(viewer, [stale, recent], {
      dateKey,
      now: NOW,
      limit: 1,
    });
    expect(byActivity.map((c) => c.userId)).toEqual(['c-recent']);

    // 防过载：条件完全相同的多个高回复账号，在不同 viewer 间首位分布不总钉死同一个
    const tied = ['u1', 'u2', 'u3', 'u4', 'u5'].map((id) =>
      profile({ userId: id, topicTags: ['写作', '编程'], lastActiveAt: NOW }),
    );
    const tiedMetrics = new Map<string, ReplyHealthMetric>(
      tied.map((c) => [c.userId, { receivedCount: 10, repliedCount: 10, replyRate: 1 }]),
    );
    const topPicks = new Set<string>();
    for (let i = 0; i < 12; i += 1) {
      const top = rankEncounterCandidates(
        profile({ userId: `viewer-${i}`, topicTags: ['写作', '编程'] }),
        tied,
        { dateKey, now: NOW, replyHealthByUserId: tiedMetrics, limit: 1 },
      );
      if (top[0]) {
        topPicks.add(top[0].userId);
      }
    }
    expect(topPicks.size).toBeGreaterThan(1);
  });
});

describe('每日确定性选择', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  it('同一 viewer + 日期结果稳定，取前 N 个', () => {
    const first = selectDailyEncounters('viewer', '2026-11-11', ids, 3);
    const second = selectDailyEncounters('viewer', '2026-11-11', ids, 3);
    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    expect(new Set(first).size).toBe(3);
  });

  it('不同日期或不同 viewer 产生不同顺序', () => {
    const day1 = selectDailyEncounters('viewer', '2026-11-11', ids, 5);
    const day2 = selectDailyEncounters('viewer', '2026-11-12', ids, 5);
    const other = selectDailyEncounters('other', '2026-11-11', ids, 5);
    expect(day1).not.toEqual(day2);
    expect(day1).not.toEqual(other);
  });

  it('池不足 N 就少推荐；空池返回空', () => {
    expect(selectDailyEncounters('viewer', '2026-11-11', ['a'], 3)).toEqual(['a']);
    expect(selectDailyEncounters('viewer', '2026-11-11', [], 3)).toEqual([]);
  });

  it('UTC 日期键', () => {
    expect(encounterDateKey(new Date('2026-11-11T23:30:00.000Z'))).toBe('2026-11-11');
    expect(encounterDateKey(new Date('2026-11-12T00:30:00.000Z'))).toBe('2026-11-12');
  });
});
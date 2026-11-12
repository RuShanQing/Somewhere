import { describe, expect, it } from 'vitest';
import {
  encounterActiveReason,
  encounterDateKey,
  isEncounterCandidate,
  selectDailyEncounters,
  type EncounterProfile,
  type EncounterRelations,
} from '../../src/modules/encounter/domain/encounter-pool';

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

describe('候选池谓词', () => {
  const viewer = profile();

  it('排除自己、未参与、非 OPEN、无城市的对方', () => {
    expect(isEncounterCandidate(viewer, profile({ userId: 'viewer' }), relations())).toBe(false);
    expect(isEncounterCandidate(viewer, profile({ userId: 'c', participate: false }), relations())).toBe(false);
    expect(isEncounterCandidate(viewer, profile({ userId: 'c', receptionMode: 'CLOSED' }), relations())).toBe(false);
    expect(isEncounterCandidate(viewer, profile({ userId: 'c', cityId: null }), relations())).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations())).toBe(true);
  });

  it('性别范围：不限穿透；设范围后未填/不透露不穿透；具体值须在范围内', () => {
    //  viewer 不限 → 对方未填也匹配
    expect(isEncounterCandidate(viewer, candidate, relations())).toBe(true);
    const ranged = profile({ genderRange: ['FEMALE'] });
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', gender: null }), relations())).toBe(false);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', gender: 'UNDISCLOSED' }), relations())).toBe(false);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', gender: 'FEMALE' }), relations())).toBe(true);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', gender: 'MALE' }), relations())).toBe(false);
    // 反向对称：对方设范围，viewer 未填 → 不匹配
    const candidateRanged = profile({ userId: 'c', genderRange: ['MALE'] });
    expect(isEncounterCandidate(viewer, candidateRanged, relations())).toBe(false);
  });

  it('年龄范围双向匹配', () => {
    const ranged = profile({ ageBandRange: ['AGE_25_34'] });
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', ageBand: 'AGE_25_34' }), relations())).toBe(true);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', ageBand: 'AGE_35_44' }), relations())).toBe(false);
    expect(isEncounterCandidate(ranged, profile({ userId: 'c', ageBand: null }), relations())).toBe(false);
  });

  it('语言/话题：任一方未选不限，否则须交集非空', () => {
    expect(isEncounterCandidate(profile({ languages: ['zh'] }), profile({ userId: 'c', languages: ['en'] }), relations())).toBe(false);
    expect(isEncounterCandidate(profile({ languages: ['zh'] }), profile({ userId: 'c', languages: ['zh', 'en'] }), relations())).toBe(true);
    expect(isEncounterCandidate(profile({ languages: ['zh'] }), profile({ userId: 'c', languages: [] }), relations())).toBe(true);
    expect(isEncounterCandidate(profile({ topicTags: ['雨天'] }), profile({ userId: 'c', topicTags: ['记忆'] }), relations())).toBe(false);
    expect(isEncounterCandidate(profile({ topicTags: ['雨天'] }), profile({ userId: 'c', topicTags: ['雨天'] }), relations())).toBe(true);
  });

  it('排除地区单向生效', () => {
    expect(isEncounterCandidate(profile({ excludedCityIds: ['city-b'] }), candidate, relations())).toBe(false);
    expect(isEncounterCandidate(viewer, profile({ userId: 'c', cityId: 'city-b', excludedCityIds: ['city-a'] }), relations())).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations())).toBe(true);
  });

  it('封锁 / 未归档共途 / PENDING / 拒绝 / 冷却 各自排除', () => {
    expect(isEncounterCandidate(viewer, candidate, relations({ blockedIds: new Set(['candidate']) }))).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ unarchivedPassageIds: new Set(['candidate']) }))).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ pendingInvitationIds: new Set(['candidate']) }))).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ declinedIds: new Set(['candidate']) }))).toBe(false);
    expect(isEncounterCandidate(viewer, candidate, relations({ recentShownIds: new Set(['candidate']) }))).toBe(false);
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
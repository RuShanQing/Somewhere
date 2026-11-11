import { describe, expect, it } from 'vitest';
import {
  formatIssueDate,
  parseIssueDate,
  parseMonth,
  utcDateOnly,
} from '../../src/modules/literature/domain/literature-issue-date';
import {
  selectRotationCandidate,
  type RotationCandidate,
} from '../../src/modules/literature/domain/literature-rotation';

const ISSUE_DATE = new Date('2026-11-11T00:00:00.000Z');

function candidate(
  workId: string,
  options: Partial<RotationCandidate> = {},
): RotationCandidate {
  return {
    workId,
    versionId: `${workId}-version`,
    authorName: '作者',
    form: 'ESSAY',
    lastSelectedAt: null,
    ...options,
  };
}

describe('UTC 期刊日期', () => {
  it('UTC 23:59:59 与次日 00:00:00 分属不同日期', () => {
    expect(formatIssueDate(utcDateOnly(new Date('2026-11-11T23:59:59.999Z')))).toBe('2026-11-11');
    expect(formatIssueDate(utcDateOnly(new Date('2026-11-12T00:00:00.000Z')))).toBe('2026-11-12');
  });

  it('拒绝非法日期与月份', () => {
    expect(parseIssueDate('2026-02-30')).toBeNull();
    expect(parseIssueDate('2026-13-01')).toBeNull();
    expect(parseIssueDate('11-11-2026')).toBeNull();
    expect(parseMonth('2026-13')).toBeNull();
    expect(parseMonth('2026-1')).toBeNull();
  });

  it('月份返回完整 UTC 日期序列', () => {
    const february = parseMonth('2024-02');
    expect(february?.dates).toHaveLength(29);
    expect(february?.dates[0]?.toISOString()).toBe('2024-02-01T00:00:00.000Z');
    expect(february?.dates.at(-1)?.toISOString()).toBe('2024-02-29T00:00:00.000Z');
  });
});

describe('确定性轮换规则', () => {
  it('从未入选的作品优先于已入选作品', () => {
    const chosen = selectRotationCandidate(
      [
        candidate('old-work', { lastSelectedAt: new Date('2026-10-01T00:00:00.000Z') }),
        candidate('new-work'),
      ],
      {
        issueDate: ISSUE_DATE,
        cooldownDays: 30,
        recentAuthors: new Set(),
        recentForms: new Set(),
      },
    );

    expect(chosen?.workId).toBe('new-work');
  });

  it('都已入选时选择最久未推荐的作品', () => {
    const chosen = selectRotationCandidate(
      [
        candidate('recent', { lastSelectedAt: new Date('2026-11-01T00:00:00.000Z') }),
        candidate('older', { lastSelectedAt: new Date('2026-01-01T00:00:00.000Z') }),
      ],
      {
        issueDate: ISSUE_DATE,
        cooldownDays: 30,
        recentAuthors: new Set(),
        recentForms: new Set(),
      },
    );

    expect(chosen?.workId).toBe('older');
  });

  it('候选充足时避开最近三期的作者', () => {
    const chosen = selectRotationCandidate(
      [
        candidate('same-author', {
          authorName: '甲',
          lastSelectedAt: new Date('2026-09-01T00:00:00.000Z'),
        }),
        candidate('other-author', {
          authorName: '乙',
          lastSelectedAt: new Date('2026-10-01T00:00:00.000Z'),
        }),
      ],
      {
        issueDate: ISSUE_DATE,
        cooldownDays: 30,
        recentAuthors: new Set(['甲']),
        recentForms: new Set(),
      },
    );

    expect(chosen?.workId).toBe('other-author');
  });

  it('候选充足时优先避开最近文体', () => {
    const chosen = selectRotationCandidate(
      [
        candidate('essay-work', { form: 'ESSAY' }),
        candidate('poem-work', { form: 'POEM' }),
      ],
      {
        issueDate: ISSUE_DATE,
        cooldownDays: 30,
        recentAuthors: new Set(),
        recentForms: new Set(['ESSAY']),
      },
    );

    expect(chosen?.workId).toBe('poem-work');
  });

  it('候选不足时放宽作者、文体与冷却约束', () => {
    const chosen = selectRotationCandidate(
      [
        candidate('only-work', {
          authorName: '甲',
          form: 'ESSAY',
          lastSelectedAt: new Date('2026-11-10T00:00:00.000Z'),
        }),
      ],
      {
        issueDate: ISSUE_DATE,
        cooldownDays: 30,
        recentAuthors: new Set(['甲']),
        recentForms: new Set(['ESSAY']),
      },
    );

    expect(chosen?.workId).toBe('only-work');
  });

  it('同等条件下按 workId 稳定排序', () => {
    const chosen = selectRotationCandidate(
      [candidate('b-work'), candidate('a-work'), candidate('c-work')],
      {
        issueDate: ISSUE_DATE,
        cooldownDays: 30,
        recentAuthors: new Set(),
        recentForms: new Set(),
      },
    );

    expect(chosen?.workId).toBe('a-work');
  });

  it('空候选池返回 null', () => {
    expect(
      selectRotationCandidate([], {
        issueDate: ISSUE_DATE,
        cooldownDays: 30,
        recentAuthors: new Set(),
        recentForms: new Set(),
      }),
    ).toBeNull();
  });
});

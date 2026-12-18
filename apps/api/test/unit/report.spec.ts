import { describe, expect, it } from 'vitest';
import {
  MAX_REPORT_DETAILS_LENGTH,
  reportCreateBlockReason,
  reportDecisionOutcome,
  reportGroupKey,
  reportOpenKey,
  reportResolutionFor,
  selectBatchStoryReviewReason,
  sortReportReasonCounts,
  validateReportDetails,
} from '../../src/modules/safety/domain/report';

describe('举报纯函数', () => {
  it('补充说明去首尾空白；空白视为 null；500/501 边界', () => {
    expect(validateReportDetails(undefined)).toEqual({ ok: true, value: null });
    expect(validateReportDetails('   ')).toEqual({ ok: false, reason: 'blank' });
    expect(validateReportDetails('  需要管理员看一下  ')).toEqual({
      ok: true,
      value: '需要管理员看一下',
    });
    expect(validateReportDetails('a'.repeat(MAX_REPORT_DETAILS_LENGTH))).toEqual({
      ok: true,
      value: 'a'.repeat(MAX_REPORT_DETAILS_LENGTH),
    });
    expect(validateReportDetails('a'.repeat(MAX_REPORT_DETAILS_LENGTH + 1))).toEqual({
      ok: false,
      reason: 'length',
    });
    expect(validateReportDetails('🌧️'.repeat(5))).toEqual({
      ok: true,
      value: '🌧️'.repeat(5),
    });
  });

  it('open key 由举报人、目标类型与目标 ID 组成，处理时可由仓储清空', () => {
    const key = reportOpenKey(
      '11111111-1111-4111-8111-111111111111',
      'STORY',
      '22222222-2222-4222-8222-222222222222',
    );
    expect(key).toBe(
      '11111111-1111-4111-8111-111111111111:STORY:22222222-2222-4222-8222-222222222222',
    );
    expect(key.length).toBeLessThanOrEqual(100);
  });

  it('创建拦截顺序：非公开 → 自举报 → 重复 → 限额', () => {
    expect(
      reportCreateBlockReason({
        targetVisible: false,
        isSelf: true,
        hasOpen: true,
        overLimit: true,
      }),
    ).toBe('TARGET_NOT_VISIBLE');
    expect(
      reportCreateBlockReason({
        targetVisible: true,
        isSelf: true,
        hasOpen: true,
        overLimit: true,
      }),
    ).toBe('SELF');
    expect(
      reportCreateBlockReason({
        targetVisible: true,
        isSelf: false,
        hasOpen: true,
        overLimit: true,
      }),
    ).toBe('ALREADY_OPEN');
    expect(
      reportCreateBlockReason({
        targetVisible: true,
        isSelf: false,
        hasOpen: false,
        overLimit: true,
      }),
    ).toBe('LIMIT_REACHED');
    expect(
      reportCreateBlockReason({
        targetVisible: true,
        isSelf: false,
        hasOpen: false,
        overLimit: false,
      }),
    ).toBeNull();
  });

  it('只有 OPEN 举报可以裁决；驳回与下架映射到确定状态', () => {
    expect(reportDecisionOutcome('OPEN')).toBe('APPLY');
    expect(reportDecisionOutcome('DISMISSED')).toBe('CONFLICT');
    expect(reportDecisionOutcome('ACTIONED')).toBe('CONFLICT');

    expect(reportResolutionFor('DISMISS')).toEqual({
      status: 'DISMISSED',
      resolution: 'DISMISS',
    });
    expect(reportResolutionFor('REMOVE_STORY')).toEqual({
      status: 'ACTIONED',
      resolution: 'REMOVE_STORY',
    });
  });

  it('聚合分诊：分组键、原因分布排序与批量下架主原因选择', () => {
    expect(reportGroupKey('STORY', 'story-1')).toBe('STORY:story-1');
    expect(selectBatchStoryReviewReason([])).toBe('OTHER');

    const t1 = new Date('2026-12-01T01:00:00.000Z');
    const t2 = new Date('2026-12-01T02:00:00.000Z');
    const t3 = new Date('2026-12-01T03:00:00.000Z');

    expect(
      selectBatchStoryReviewReason([
        { id: 'r1', reason: 'PRIVACY', createdAt: t1 },
        { id: 'r2', reason: 'HARASSMENT', createdAt: t2 },
        { id: 'r3', reason: 'HARASSMENT', createdAt: t3 },
      ]),
    ).toBe('HARASSMENT');

    // 票数相同时取最早举报时间，再按 id 字典序稳定破平
    expect(
      selectBatchStoryReviewReason([
        { id: 'b-id', reason: 'ILLEGAL', createdAt: t1 },
        { id: 'a-id', reason: 'CONTACT_INFO', createdAt: t1 },
        { id: 'c-id', reason: 'PRIVACY', createdAt: t2 },
      ]),
    ).toBe('CONTACT_INFO');

    expect(
      sortReportReasonCounts([
        { reason: 'OTHER', count: 1 },
        { reason: 'HARASSMENT', count: 2 },
        { reason: 'PRIVACY', count: 2 },
      ]),
    ).toEqual([
      { reason: 'PRIVACY', count: 2 },
      { reason: 'HARASSMENT', count: 2 },
      { reason: 'OTHER', count: 1 },
    ]);
  });
});

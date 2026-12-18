import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/shared/api/client';
import {
  toFriendlyReportDecisionMessage,
  toFriendlyReportMessage,
} from '../src/shared/safety/report-messages';
import { reportReasonLabel, reportStatusLabel } from '../src/shared/safety/report-state';

describe('举报展示与提示', () => {
  it('原因与状态使用固定中文标签', () => {
    expect(reportReasonLabel('HARASSMENT')).toBe('骚扰或攻击');
    expect(reportReasonLabel('UNKNOWN')).toBe('其他');
    expect(reportStatusLabel('OPEN')).toBe('待处理');
    expect(reportStatusLabel('DISMISSED')).toBe('已驳回');
    expect(reportStatusLabel('ACTIONED')).toBe('已处理');
  });

  it('提交举报的提示区分自举报、重复、限额与不可见', () => {
    expect(
      toFriendlyReportMessage(
        new ApiError('VALIDATION_ERROR', 422, '提交内容不符合要求', undefined, ['targetId:self']),
      ),
    ).toContain('不能举报自己的故事');
    expect(
      toFriendlyReportMessage(new ApiError('REPORT_ALREADY_OPEN', 409, '重复举报')),
    ).toContain('还在处理中');
    expect(toFriendlyReportMessage(new ApiError('RATE_LIMITED', 429, '请求过多'))).toContain(
      '举报已经够多',
    );
    expect(
      toFriendlyReportMessage(new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '不可访问')),
    ).toContain('不可举报');
  });

  it('裁决提示区分已处理与故事已不可见', () => {
    expect(
      toFriendlyReportDecisionMessage(
        new ApiError('REPORT_STATE_CONFLICT', 409, '状态冲突'),
      ),
    ).toContain('已经处理过');
    expect(
      toFriendlyReportDecisionMessage(
        new ApiError('STORY_STATE_CONFLICT', 409, '故事状态冲突'),
      ),
    ).toContain('改为驳回');
    expect(
      toFriendlyReportDecisionMessage(
        new ApiError('POSTCARD_STATE_CONFLICT', 409, '明信片状态冲突'),
      ),
    ).toContain('改为驳回');
    expect(
      toFriendlyReportDecisionMessage(new ApiError('FORBIDDEN', 403, '无权限')),
    ).toContain('自己故事');
  });
});

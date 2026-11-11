import { describe, expect, it } from 'vitest';
import {
  LiteratureContractError,
  type LiteratureContractErrorCode,
} from '../../src/modules/literature/domain/literature-errors';
import {
  APPROVALS_SCHEMA_VERSION,
  LITERARY_RIGHTS_TYPES,
  evaluateVersionApproval,
  parseApprovals,
} from '../../src/modules/literature/domain/literature-approvals';

const SHA = 'a'.repeat(64);
const OTHER_SHA = 'b'.repeat(64);

function approval(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workId: 'a-window-at-dusk',
    versionSha256: SHA,
    scope: 'ORIGINAL_TEXT',
    rightsType: LITERARY_RIGHTS_TYPES[0],
    evidenceKey: `a-window-at-dusk/${SHA}/original.json`,
    approvedBy: '维护者',
    approvedAt: '2026-11-01T00:00:00.000Z',
    expiresAt: null,
    ...overrides,
  };
}

function approvalFile(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schemaVersion: APPROVALS_SCHEMA_VERSION,
    approvals: [approval()],
    withdrawals: [],
    ...overrides,
  });
}

function expectError(
  action: () => unknown,
  code: LiteratureContractErrorCode,
): LiteratureContractError {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(LiteratureContractError);
    const contractError = error as LiteratureContractError;
    expect(contractError.code).toBe(code);
    return contractError;
  }
  throw new Error(`预期抛出 ${code}，但没有抛错`);
}

describe('approvals.json 契约', () => {
  it('解析原文与译文两条独立审批', () => {
    const parsed = parseApprovals(
      approvalFile({
        approvals: [
          approval(),
          approval({
            scope: 'TRANSLATION',
            evidenceKey: `a-window-at-dusk/${SHA}/translation.json`,
            rightsType: 'LICENSED',
            expiresAt: '2027-11-01T00:00:00.000Z',
          }),
        ],
      }),
    );

    expect(parsed.schemaVersion).toBe(APPROVALS_SCHEMA_VERSION);
    expect(parsed.approvals).toHaveLength(2);
    expect(parsed.approvals[0]?.approvedAt.toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(parsed.approvals[1]?.scope).toBe('TRANSLATION');
    expect(parsed.withdrawals).toEqual([]);
  });

  it('不支持的清单版本拒绝', () => {
    expectError(
      () => parseApprovals(approvalFile({ schemaVersion: 2 })),
      'LITERATURE_APPROVALS_INVALID',
    );
  });

  it('同一作品、哈希与 scope 重复审批拒绝', () => {
    expectError(
      () => parseApprovals(approvalFile({ approvals: [approval(), approval()] })),
      'LITERATURE_APPROVALS_INVALID',
    );
  });

  it('同一条目重复撤回拒绝', () => {
    const withdrawal = {
      workId: 'a-window-at-dusk',
      versionSha256: SHA,
      scope: 'ORIGINAL_TEXT',
      withdrawnAt: '2026-11-02T00:00:00.000Z',
      reason: '授权复核',
    };
    expectError(
      () => parseApprovals(approvalFile({ withdrawals: [withdrawal, withdrawal] })),
      'LITERATURE_APPROVALS_INVALID',
    );
  });

  it('授权到期早于批准时间拒绝', () => {
    expectError(
      () => parseApprovals(approvalFile({ approvals: [approval({ expiresAt: '2026-10-01T00:00:00.000Z' })] })),
      'LITERATURE_APPROVALS_INVALID',
    );
  });

  it('证据路径不允许跳出文学目录', () => {
    expectError(
      () => parseApprovals(approvalFile({ approvals: [approval({ evidenceKey: '../rights/x.json' })] })),
      'LITERATURE_PATH_UNSAFE',
    );
    expectError(
      () => parseApprovals(approvalFile({ approvals: [approval({ evidenceKey: '/tmp/rights.json' })] })),
      'LITERATURE_PATH_UNSAFE',
    );
  });

  it('审批条目不允许未知字段', () => {
    expectError(
      () => parseApprovals(approvalFile({ approvals: [approval({ approved: true })] })),
      'LITERATURE_APPROVALS_INVALID',
    );
  });

  it('缺 approvals 或 withdrawals 数组拒绝', () => {
    expectError(
      () => parseApprovals(JSON.stringify({ schemaVersion: APPROVALS_SCHEMA_VERSION })),
      'LITERATURE_APPROVALS_INVALID',
    );
  });
});

describe('审批与公开资格评估', () => {
  const sameLanguage = {
    workId: 'a-window-at-dusk',
    versionSha256: SHA,
    originalLanguage: 'zh-Hans',
    displayLanguage: 'zh-Hans',
    now: new Date('2026-11-05T00:00:00.000Z'),
  };

  it('同语言只需原文批准', () => {
    const parsed = parseApprovals(approvalFile());
    expect(evaluateVersionApproval(parsed, sameLanguage)).toEqual({
      allowed: true,
      reasons: [],
    });
  });

  it('译文语言不同时必须同时具备译文批准', () => {
    const parsed = parseApprovals(approvalFile());
    expect(
      evaluateVersionApproval(parsed, {
        ...sameLanguage,
        displayLanguage: 'zh-Hans',
        originalLanguage: 'en',
      }),
    ).toEqual({
      allowed: false,
      reasons: ['MISSING_TRANSLATION_APPROVAL'],
    });
  });

  it('缺少原文批准时明确报出原因', () => {
    const parsed = parseApprovals(approvalFile({ approvals: [] }));
    expect(evaluateVersionApproval(parsed, sameLanguage).reasons).toEqual([
      'MISSING_ORIGINAL_APPROVAL',
    ]);
  });

  it('撤回优先于批准', () => {
    const parsed = parseApprovals(
      approvalFile({
        withdrawals: [
          {
            workId: 'a-window-at-dusk',
            versionSha256: SHA,
            scope: 'ORIGINAL_TEXT',
            withdrawnAt: '2026-11-02T00:00:00.000Z',
            reason: null,
          },
        ],
      }),
    );
    expect(evaluateVersionApproval(parsed, sameLanguage).reasons).toEqual(['APPROVAL_WITHDRAWN']);
  });

  it('授权过期后不再具备资格', () => {
    const parsed = parseApprovals(
      approvalFile({ approvals: [approval({ expiresAt: '2026-11-04T00:00:00.000Z' })] }),
    );
    expect(evaluateVersionApproval(parsed, sameLanguage).reasons).toEqual(['APPROVAL_EXPIRED']);
  });

  it('哈希不同视为另一版本', () => {
    const parsed = parseApprovals(approvalFile());
    expect(
      evaluateVersionApproval(parsed, { ...sameLanguage, versionSha256: OTHER_SHA }).reasons,
    ).toEqual(['MISSING_ORIGINAL_APPROVAL']);
  });
});

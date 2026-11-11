import { describe, expect, it } from 'vitest';
import type { LiteratureApprovals } from '../../src/modules/literature/domain/literature-approvals';
import type { SyncGrant } from '../../src/modules/literature/sync/literature-sync.types';
import { isApprovalCurrent } from '../../src/modules/literature/sync/literature-sync.service';

const HASH = 'a'.repeat(64);
const APPROVED_AT = new Date('2026-11-01T00:00:00.000Z');

function approvals(): LiteratureApprovals {
  return {
    schemaVersion: 1,
    approvals: [
      {
        workId: 'a-window-at-dusk',
        versionSha256: HASH,
        scope: 'ORIGINAL_TEXT',
        rightsType: 'LICENSED',
        evidenceKey: `a-window-at-dusk/${HASH}/original.json`,
        approvedBy: '维护者',
        approvedAt: APPROVED_AT,
        expiresAt: null,
        file: 'approved/a-window-at-dusk.md',
        status: 'APPROVED',
      },
    ],
    withdrawals: [],
  };
}

const GRANTS: SyncGrant[] = [
  {
    scope: 'ORIGINAL_TEXT',
    rightsType: 'LICENSED',
    evidenceKey: `a-window-at-dusk/${HASH}/original.json`,
    expiresAt: null,
    approvedBy: '维护者',
    approvedAt: APPROVED_AT,
  },
];

describe('扫描期间审批清单变化保护', () => {
  it('清单仍匹配时允许写入', () => {
    expect(isApprovalCurrent(approvals(), 'a-window-at-dusk', HASH, GRANTS)).toBe(true);
  });

  it('审批被移除后拒绝写入', () => {
    const current = approvals();
    current.approvals = [];
    expect(isApprovalCurrent(current, 'a-window-at-dusk', HASH, GRANTS)).toBe(false);
  });

  it('出现撤回记录后拒绝写入', () => {
    const current = approvals();
    current.withdrawals.push({
      workId: 'a-window-at-dusk',
      versionSha256: HASH,
      scope: 'ORIGINAL_TEXT',
      withdrawnAt: new Date('2026-11-02T00:00:00.000Z'),
      reason: '授权复核',
      file: 'approved/a-window-at-dusk.md',
      status: 'WITHDRAWN',
    });
    expect(isApprovalCurrent(current, 'a-window-at-dusk', HASH, GRANTS)).toBe(false);
  });

  it('审批被替换为不同批准人时拒绝写入', () => {
    const current = approvals();
    const entry = current.approvals[0];
    if (entry !== undefined) {
      entry.approvedBy = '另一个人';
    }
    expect(isApprovalCurrent(current, 'a-window-at-dusk', HASH, GRANTS)).toBe(false);
  });
});

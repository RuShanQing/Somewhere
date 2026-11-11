import { describe, expect, it } from 'vitest';
import {
  LiteratureContractError,
  type LiteratureContractErrorCode,
} from '../../src/modules/literature/domain/literature-errors';
import {
  assertApprovalMatchesVersion,
  assertUniqueWorkIds,
  evaluateIssueSelection,
} from '../../src/modules/literature/domain/literature-batch';

const SHA = 'e'.repeat(64);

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

describe('批次与版本关系', () => {
  it('同一批次 workId 必须唯一', () => {
    expectError(
      () =>
        assertUniqueWorkIds([
          { fileName: 'a-window-at-dusk.md', workId: 'a-window-at-dusk' },
          { fileName: 'a-window-at-dusk-copy.md', workId: 'a-window-at-dusk' },
        ]),
      'LITERATURE_DUPLICATE_WORK_ID',
    );

    expect(() =>
      assertUniqueWorkIds([
        { fileName: 'a-window-at-dusk.md', workId: 'a-window-at-dusk' },
        { fileName: 'another-work.md', workId: 'another-work' },
      ]),
    ).not.toThrow();
  });

  it('审批必须属于同一作品与同一哈希', () => {
    const version = { workId: 'a-window-at-dusk', contentHash: SHA };

    expect(() =>
      assertApprovalMatchesVersion(
        { workId: 'a-window-at-dusk', versionSha256: SHA },
        version,
      ),
    ).not.toThrow();

    expectError(
      () => assertApprovalMatchesVersion({ workId: 'another-work', versionSha256: SHA }, version),
      'LITERATURE_VERSION_RELATION_INVALID',
    );
    expectError(
      () =>
        assertApprovalMatchesVersion(
          { workId: 'a-window-at-dusk', versionSha256: 'f'.repeat(64) },
          version,
        ),
      'LITERATURE_VERSION_RELATION_INVALID',
    );
  });

  it('期刊撤回不得携带版本', () => {
    expect(
      evaluateIssueSelection({
        revision: { action: 'WITHDRAW', versionId: null },
        version: null,
        publicationAllowed: false,
      }),
    ).toEqual([]);

    expect(
      evaluateIssueSelection({
        revision: { action: 'WITHDRAW', versionId: 'version-1' },
        version: { id: 'version-1', workId: 'a-window-at-dusk', contentHash: SHA },
        publicationAllowed: true,
      }),
    ).toEqual(['REVISION_VERSION_FORBIDDEN']);
  });

  it('选择或替换必须给出已获公开资格的版本', () => {
    expect(
      evaluateIssueSelection({
        revision: { action: 'SELECT', versionId: null },
        version: null,
        publicationAllowed: true,
      }),
    ).toEqual(['REVISION_VERSION_REQUIRED']);

    expect(
      evaluateIssueSelection({
        revision: { action: 'SELECT', versionId: 'missing' },
        version: null,
        publicationAllowed: true,
      }),
    ).toEqual(['ISSUE_VERSION_UNKNOWN']);

    expect(
      evaluateIssueSelection({
        revision: { action: 'REPLACE', versionId: 'version-1' },
        version: { id: 'version-1', workId: 'a-window-at-dusk', contentHash: SHA },
        publicationAllowed: false,
      }),
    ).toEqual(['ISSUE_VERSION_NOT_PUBLIC']);

    expect(
      evaluateIssueSelection({
        revision: { action: 'REPLACE', versionId: 'version-1' },
        version: { id: 'version-1', workId: 'a-window-at-dusk', contentHash: SHA },
        publicationAllowed: true,
      }),
    ).toEqual([]);
  });
});

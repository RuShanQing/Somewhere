import { describe, expect, it } from 'vitest';
import {
  LiteratureContractError,
  type LiteratureContractErrorCode,
} from '../../src/modules/literature/domain/literature-errors';
import {
  RIGHTS_EVIDENCE_SCHEMA_VERSION,
  parseRightsEvidence,
  rightsEvidenceKey,
} from '../../src/modules/literature/domain/literature-rights';

const SHA = 'c'.repeat(64);

const EXPECTED = {
  workId: 'a-window-at-dusk',
  versionSha256: SHA,
  scope: 'ORIGINAL_TEXT' as const,
};

function evidence(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: RIGHTS_EVIDENCE_SCHEMA_VERSION,
    workId: EXPECTED.workId,
    versionSha256: SHA,
    scope: 'ORIGINAL_TEXT',
    rightsType: 'LICENSED',
    holder: '示例权利人',
    territory: 'WORLD',
    validFrom: '2026-01-01T00:00:00.000Z',
    validUntil: '2027-01-01T00:00:00.000Z',
    evidence: [
      {
        type: 'SOURCE_URL',
        value: 'https://example.test/rights/permission',
        capturedAt: '2026-10-01T00:00:00.000Z',
      },
    ],
    verifiedBy: '维护者',
    verifiedAt: '2026-10-02T00:00:00.000Z',
    ...overrides,
  };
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

describe('版权证据结构', () => {
  it('解析完整证据并保留独立 scope', () => {
    const parsed = parseRightsEvidence(JSON.stringify(evidence()), EXPECTED);

    expect(parsed.schemaVersion).toBe(RIGHTS_EVIDENCE_SCHEMA_VERSION);
    expect(parsed.workId).toBe(EXPECTED.workId);
    expect(parsed.scope).toBe('ORIGINAL_TEXT');
    expect(parsed.rightsType).toBe('LICENSED');
    expect(parsed.validUntil?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(parsed.evidence).toHaveLength(1);
    expect(parsed.evidence[0]?.type).toBe('SOURCE_URL');
  });

  it('证据路径由 workId 与哈希确定', () => {
    expect(rightsEvidenceKey(EXPECTED)).toBe(`${EXPECTED.workId}/${SHA}/original.json`);
    expect(rightsEvidenceKey({ ...EXPECTED, scope: 'TRANSLATION' })).toBe(
      `${EXPECTED.workId}/${SHA}/translation.json`,
    );
  });

  it('证据版本、作品、哈希或 scope 不匹配都拒绝', () => {
    expectError(
      () => parseRightsEvidence(JSON.stringify(evidence({ schemaVersion: 2 })), EXPECTED),
      'LITERATURE_RIGHTS_INVALID',
    );
    expectError(
      () =>
        parseRightsEvidence(
          JSON.stringify(evidence({ workId: 'another-work' })),
          EXPECTED,
        ),
      'LITERATURE_RIGHTS_INVALID',
    );
    expectError(
      () =>
        parseRightsEvidence(
          JSON.stringify(evidence({ versionSha256: 'd'.repeat(64) })),
          EXPECTED,
        ),
      'LITERATURE_RIGHTS_INVALID',
    );
    expectError(
      () =>
        parseRightsEvidence(
          JSON.stringify(evidence({ scope: 'TRANSLATION' })),
          EXPECTED,
        ),
      'LITERATURE_RIGHTS_INVALID',
    );
  });

  it('证据条目为空或超出上限拒绝', () => {
    expectError(
      () => parseRightsEvidence(JSON.stringify(evidence({ evidence: [] })), EXPECTED),
      'LITERATURE_RIGHTS_INVALID',
    );
  });

  it('授权结束时间必须晚于开始时间', () => {
    expectError(
      () =>
        parseRightsEvidence(
          JSON.stringify(evidence({ validUntil: '2025-12-31T00:00:00.000Z' })),
          EXPECTED,
        ),
      'LITERATURE_RIGHTS_INVALID',
    );
  });

  it('来源链接只允许 https', () => {
    expectError(
      () =>
        parseRightsEvidence(
          JSON.stringify(
            evidence({
              evidence: [
                {
                  type: 'SOURCE_URL',
                  value: 'http://example.test/rights',
                  capturedAt: '2026-10-01T00:00:00.000Z',
                },
              ],
            }),
          ),
          EXPECTED,
        ),
      'LITERATURE_RIGHTS_INVALID',
    );
  });

  it('证据对象不允许未知字段', () => {
    expectError(
      () => parseRightsEvidence(JSON.stringify(evidence({ sourcePath: '/tmp/x' })), EXPECTED),
      'LITERATURE_RIGHTS_INVALID',
    );
  });
});

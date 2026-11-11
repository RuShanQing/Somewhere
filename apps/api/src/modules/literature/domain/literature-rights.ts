import { LiteratureContractError } from './literature-errors';
import {
  LITERARY_RIGHTS_SCOPES,
  LITERARY_RIGHTS_TYPES,
  type LiteraryRightsScopeValue,
} from './literature-approvals';
import { assertSafeRelativePath } from './literature-paths';
import {
  asRecord,
  readEnumValue,
  readIsoTimestamp,
  readOptionalIsoTimestamp,
  readRequiredString,
} from './literature-validation';

/** 版权证据文件的契约版本。 */
export const RIGHTS_EVIDENCE_SCHEMA_VERSION = 1;

export const LITERARY_EVIDENCE_TYPES = [
  'SOURCE_URL',
  'CONTRACT_REF',
  'ARCHIVE_COPY',
] as const;
export type LiteraryEvidenceType = (typeof LITERARY_EVIDENCE_TYPES)[number];

export const LITERATURE_EVIDENCE_MAX = 10;
export const LITERATURE_TERRITORY_PATTERN = /^(?:WORLD|[A-Z]{2})$/;

const WORK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const HTTPS_PATTERN = /^https:\/\/\S+$/;

const EVIDENCE_KEYS = new Set([
  'schemaVersion',
  'workId',
  'versionSha256',
  'scope',
  'rightsType',
  'holder',
  'territory',
  'validFrom',
  'validUntil',
  'evidence',
  'verifiedBy',
  'verifiedAt',
]);

const ITEM_KEYS = new Set(['type', 'value', 'capturedAt']);

export interface LiteratureRightsEvidenceItem {
  type: LiteraryEvidenceType;
  value: string;
  capturedAt: Date;
}

export interface LiteratureRightsEvidence {
  schemaVersion: typeof RIGHTS_EVIDENCE_SCHEMA_VERSION;
  workId: string;
  versionSha256: string;
  scope: LiteraryRightsScopeValue;
  rightsType: (typeof LITERARY_RIGHTS_TYPES)[number];
  holder: string;
  territory: string;
  validFrom: Date;
  validUntil: Date | null;
  evidence: LiteratureRightsEvidenceItem[];
  verifiedBy: string;
  verifiedAt: Date;
}

export interface RightsEvidenceExpectation {
  workId: string;
  versionSha256: string;
  scope: LiteraryRightsScopeValue;
}

/** 证据文件的固定相对路径：rights/<workId>/<sha256>/<original|translation>.json */
export function rightsEvidenceKey(input: RightsEvidenceExpectation): string {
  const suffix = input.scope === 'ORIGINAL_TEXT' ? 'original' : 'translation';
  return assertSafeRelativePath(`${input.workId}/${input.versionSha256}/${suffix}.json`, {
    code: 'LITERATURE_PATH_UNSAFE',
    field: 'evidenceKey',
    label: '证据路径',
  });
}

/**
 * 解析私有版权证据。
 *
 * 生产读取前必须核对 workId / 版本哈希 / scope 与审批条目完全一致，
 * 防止把 A 作品的授权套到 B 作品上。
 */
export function parseRightsEvidence(
  raw: string,
  expected: RightsEvidenceExpectation,
): LiteratureRightsEvidence {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '版权证据不是合法 JSON');
  }

  const record = asRecord(parsed, 'LITERATURE_RIGHTS_INVALID', '版权证据必须是对象');
  assertKeys(record);

  if (record['schemaVersion'] !== RIGHTS_EVIDENCE_SCHEMA_VERSION) {
    throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '不支持的版权证据版本', {
      field: 'schemaVersion',
      detail: `只支持 ${RIGHTS_EVIDENCE_SCHEMA_VERSION}`,
    });
  }

  const workId = readRequiredString(record, 'workId', {
    code: 'LITERATURE_RIGHTS_INVALID',
    field: 'workId',
    label: '工作 ID',
    max: 80,
    pattern: WORK_ID_PATTERN,
    patternMessage: '只能是小写字母、数字与连字符',
  });
  const versionSha256 = readRequiredString(record, 'versionSha256', {
    code: 'LITERATURE_RIGHTS_INVALID',
    field: 'versionSha256',
    label: '版本哈希',
    max: 64,
    pattern: SHA256_PATTERN,
    patternMessage: '必须是 64 位小写十六进制',
  });
  const scope = readEnumValue(
    record,
    'scope',
    LITERARY_RIGHTS_SCOPES,
    'LITERATURE_RIGHTS_INVALID',
    'scope',
  );

  if (workId !== expected.workId) {
    throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '版权证据的作品与请求不一致', {
      field: 'workId',
    });
  }
  if (versionSha256 !== expected.versionSha256) {
    throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '版权证据的版本与请求不一致', {
      field: 'versionSha256',
    });
  }
  if (scope !== expected.scope) {
    throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '版权证据的使用范围与请求不一致', {
      field: 'scope',
    });
  }

  const rightsType = readEnumValue(
    record,
    'rightsType',
    LITERARY_RIGHTS_TYPES,
    'LITERATURE_RIGHTS_INVALID',
    'rightsType',
  );
  const holder = readRequiredString(record, 'holder', {
    code: 'LITERATURE_RIGHTS_INVALID',
    field: 'holder',
    label: '权利持有人',
    max: 160,
  });
  const territory = readRequiredString(record, 'territory', {
    code: 'LITERATURE_RIGHTS_INVALID',
    field: 'territory',
    label: '适用地域',
    max: 5,
    pattern: LITERATURE_TERRITORY_PATTERN,
    patternMessage: '必须是 WORLD 或两位国家代码',
  });
  const validFrom = readIsoTimestamp(record, 'validFrom', 'LITERATURE_RIGHTS_INVALID', 'validFrom');
  const validUntil = readOptionalIsoTimestamp(
    record,
    'validUntil',
    'LITERATURE_RIGHTS_INVALID',
    'validUntil',
  );

  if (validUntil !== null && validUntil.getTime() <= validFrom.getTime()) {
    throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '授权结束时间必须晚于开始时间', {
      field: 'validUntil',
    });
  }

  const evidence = readEvidenceItems(record['evidence']);
  const verifiedBy = readRequiredString(record, 'verifiedBy', {
    code: 'LITERATURE_RIGHTS_INVALID',
    field: 'verifiedBy',
    label: '核验人',
    max: 120,
  });
  const verifiedAt = readIsoTimestamp(
    record,
    'verifiedAt',
    'LITERATURE_RIGHTS_INVALID',
    'verifiedAt',
  );

  return {
    schemaVersion: RIGHTS_EVIDENCE_SCHEMA_VERSION,
    workId,
    versionSha256,
    scope,
    rightsType,
    holder,
    territory,
    validFrom,
    validUntil,
    evidence,
    verifiedBy,
    verifiedAt,
  };
}

function readEvidenceItems(value: unknown): LiteratureRightsEvidenceItem[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > LITERATURE_EVIDENCE_MAX) {
    throw new LiteratureContractError(
      'LITERATURE_RIGHTS_INVALID',
      `证据条目必须是 1–${LITERATURE_EVIDENCE_MAX} 条的数组`,
      { field: 'evidence' },
    );
  }

  return value.map((item) => {
    const record = asRecord(item, 'LITERATURE_RIGHTS_INVALID', '证据条目必须是对象');
    for (const key of Object.keys(record)) {
      if (!ITEM_KEYS.has(key)) {
        throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '证据条目包含未知字段', {
          field: `evidence.${key}`,
        });
      }
    }

    const type = readEnumValue(
      record,
      'type',
      LITERARY_EVIDENCE_TYPES,
      'LITERATURE_RIGHTS_INVALID',
      'evidence.type',
    );
    const evidenceValue = readRequiredString(record, 'value', {
      code: 'LITERATURE_RIGHTS_INVALID',
      field: 'evidence.value',
      label: '证据内容',
      max: 500,
    });
    if (type === 'SOURCE_URL' && !HTTPS_PATTERN.test(evidenceValue)) {
      throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '来源链接必须是 https', {
        field: 'evidence.value',
      });
    }
    const capturedAt = readIsoTimestamp(
      record,
      'capturedAt',
      'LITERATURE_RIGHTS_INVALID',
      'evidence.capturedAt',
    );

    return { type, value: evidenceValue, capturedAt };
  });
}

function assertKeys(record: Record<string, unknown>): void {
  for (const key of Object.keys(record)) {
    if (!EVIDENCE_KEYS.has(key)) {
      throw new LiteratureContractError('LITERATURE_RIGHTS_INVALID', '版权证据包含未知字段', {
        field: key,
      });
    }
  }
}

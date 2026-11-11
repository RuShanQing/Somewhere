import { LiteratureContractError } from './literature-errors';
import { assertSafeRelativePath } from './literature-paths';
import {
  asRecord,
  readEnumValue,
  readIsoTimestamp,
  readOptionalIsoTimestamp,
  readOptionalString,
  readRequiredString,
} from './literature-validation';

/** approvals.json 的契约版本；不兼容变更必须提升版本号。 */
export const APPROVALS_SCHEMA_VERSION = 1;

export const LITERARY_RIGHTS_SCOPES = ['ORIGINAL_TEXT', 'TRANSLATION'] as const;
export type LiteraryRightsScopeValue = (typeof LITERARY_RIGHTS_SCOPES)[number];

export const LITERARY_RIGHTS_TYPES = [
  'PUBLIC_DOMAIN',
  'LICENSED',
  'PERMISSION_GRANTED',
] as const;
export type LiteraryRightsTypeValue = (typeof LITERARY_RIGHTS_TYPES)[number];

export const LITERATURE_APPROVER_MAX = 120;
export const LITERATURE_WITHDRAWAL_REASON_MAX = 200;

/** 审批清单中的显式状态：数组位置仍是主语义，status 只用于人读与审计。 */
export const LITERARY_APPROVAL_STATUSES = ['APPROVED', 'WITHDRAWN'] as const;
export type LiteraryApprovalStatus = (typeof LITERARY_APPROVAL_STATUSES)[number];

const WORK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

const APPROVAL_KEYS = new Set([
  'workId',
  'versionSha256',
  'scope',
  'rightsType',
  'evidenceKey',
  'approvedBy',
  'approvedAt',
  'expiresAt',
  'file',
  'status',
]);

const WITHDRAWAL_KEYS = new Set([
  'workId',
  'versionSha256',
  'scope',
  'withdrawnAt',
  'reason',
  'file',
  'status',
]);

export interface LiteratureApprovalEntry {
  workId: string;
  versionSha256: string;
  scope: LiteraryRightsScopeValue;
  rightsType: LiteraryRightsTypeValue;
  /** 私有证据相对路径；只允许审批工具读取，绝不进入公开 DTO。 */
  evidenceKey: string;
  approvedBy: string;
  approvedAt: Date;
  expiresAt: Date | null;
  /** 正式批准的 Markdown 相对路径（TASK-LIT-02 新增，旧条目可为空）。 */
  file: string | null;
  status: 'APPROVED';
}

export interface LiteratureWithdrawalEntry {
  workId: string;
  versionSha256: string;
  scope: LiteraryRightsScopeValue;
  withdrawnAt: Date;
  reason: string | null;
  file: string | null;
  status: 'WITHDRAWN';
}

export interface LiteratureApprovals {
  schemaVersion: typeof APPROVALS_SCHEMA_VERSION;
  approvals: LiteratureApprovalEntry[];
  withdrawals: LiteratureWithdrawalEntry[];
}

export type ApprovalBlockReason =
  | 'MISSING_ORIGINAL_APPROVAL'
  | 'MISSING_TRANSLATION_APPROVAL'
  | 'APPROVAL_WITHDRAWN'
  | 'APPROVAL_EXPIRED';

export interface ApprovalEvaluation {
  allowed: boolean;
  reasons: ApprovalBlockReason[];
}

/**
 * 解析并校验 approvals.json。
 *
 * 任何结构问题都抛 `LITERATURE_APPROVALS_INVALID`，避免半可信清单被同步流程使用。
 */
export function parseApprovals(raw: string): LiteratureApprovals {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new LiteratureContractError('LITERATURE_APPROVALS_INVALID', 'approvals.json 不是合法 JSON');
  }

  const root = asRecord(parsed, 'LITERATURE_APPROVALS_INVALID', 'approvals.json 必须是对象');

  const schemaVersion = root['schemaVersion'];
  if (schemaVersion !== APPROVALS_SCHEMA_VERSION) {
    throw new LiteratureContractError('LITERATURE_APPROVALS_INVALID', '不支持的审批清单版本', {
      field: 'schemaVersion',
      detail: `只支持 ${APPROVALS_SCHEMA_VERSION}`,
    });
  }

  const approvals = readEntryArray(root, 'approvals', parseApprovalEntry);
  const withdrawals = readEntryArray(root, 'withdrawals', parseWithdrawalEntry);

  assertUnique(
    approvals.map((entry) => `${entry.workId}|${entry.versionSha256}|${entry.scope}`),
    'approvals',
    '同一作品、哈希与 scope 不能重复审批',
  );
  assertUnique(
    withdrawals.map((entry) => `${entry.workId}|${entry.versionSha256}|${entry.scope}`),
    'withdrawals',
    '同一作品、哈希与 scope 不能重复撤回',
  );

  return { schemaVersion: APPROVALS_SCHEMA_VERSION, approvals, withdrawals };
}

function readEntryArray<T>(
  root: Record<string, unknown>,
  key: 'approvals' | 'withdrawals',
  parse: (value: unknown) => T,
): T[] {
  const value = root[key];
  if (!Array.isArray(value)) {
    throw new LiteratureContractError('LITERATURE_APPROVALS_INVALID', `${key} 必须是数组`, {
      field: key,
    });
  }
  return value.map((item) => parse(item));
}

function parseApprovalEntry(value: unknown): LiteratureApprovalEntry {
  const record = asRecord(value, 'LITERATURE_APPROVALS_INVALID', '审批条目必须是对象');
  assertKeys(record, APPROVAL_KEYS, '审批条目');

  const workId = readWorkId(record);
  const versionSha256 = readSha256(record);
  const scope = readEnumValue(
    record,
    'scope',
    LITERARY_RIGHTS_SCOPES,
    'LITERATURE_APPROVALS_INVALID',
    'scope',
  );
  const rightsType = readEnumValue(
    record,
    'rightsType',
    LITERARY_RIGHTS_TYPES,
    'LITERATURE_APPROVALS_INVALID',
    'rightsType',
  );
  const evidenceKey = assertSafeRelativePath(
    readRequiredString(record, 'evidenceKey', {
      code: 'LITERATURE_APPROVALS_INVALID',
      field: 'evidenceKey',
      label: '证据路径',
      max: 255,
    }),
    {
      code: 'LITERATURE_PATH_UNSAFE',
      field: 'evidenceKey',
      label: '证据路径',
    },
  );
  const approvedBy = readRequiredString(record, 'approvedBy', {
    code: 'LITERATURE_APPROVALS_INVALID',
    field: 'approvedBy',
    label: '批准人',
    max: LITERATURE_APPROVER_MAX,
  });
  const approvedAt = readIsoTimestamp(
    record,
    'approvedAt',
    'LITERATURE_APPROVALS_INVALID',
    'approvedAt',
  );
  const expiresAt = readOptionalIsoTimestamp(
    record,
    'expiresAt',
    'LITERATURE_APPROVALS_INVALID',
    'expiresAt',
  );

  if (expiresAt !== null && expiresAt.getTime() <= approvedAt.getTime()) {
    throw new LiteratureContractError('LITERATURE_APPROVALS_INVALID', '授权到期时间必须晚于批准时间', {
      field: 'expiresAt',
    });
  }

  const file = readOptionalFile(record);
  const status = readStatus(record, 'APPROVED');

  return {
    workId,
    versionSha256,
    scope,
    rightsType,
    evidenceKey,
    approvedBy,
    approvedAt,
    expiresAt,
    file,
    status,
  };
}

function parseWithdrawalEntry(value: unknown): LiteratureWithdrawalEntry {
  const record = asRecord(value, 'LITERATURE_APPROVALS_INVALID', '撤回条目必须是对象');
  assertKeys(record, WITHDRAWAL_KEYS, '撤回条目');

  const workId = readWorkId(record);
  const versionSha256 = readSha256(record);
  const scope = readEnumValue(
    record,
    'scope',
    LITERARY_RIGHTS_SCOPES,
    'LITERATURE_APPROVALS_INVALID',
    'scope',
  );
  const withdrawnAt = readIsoTimestamp(
    record,
    'withdrawnAt',
    'LITERATURE_APPROVALS_INVALID',
    'withdrawnAt',
  );
  const reason = readOptionalString(record, 'reason', {
    code: 'LITERATURE_APPROVALS_INVALID',
    field: 'reason',
    label: '撤回原因',
    max: LITERATURE_WITHDRAWAL_REASON_MAX,
  });

  const file = readOptionalFile(record);
  const status = readStatus(record, 'WITHDRAWN');

  return { workId, versionSha256, scope, withdrawnAt, reason, file, status };
}

function readOptionalFile(record: Record<string, unknown>): string | null {
  const value = record['file'];
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new LiteratureContractError('LITERATURE_APPROVALS_INVALID', 'file 必须是非空字符串', {
      field: 'file',
    });
  }
  return assertSafeRelativePath(value, {
    code: 'LITERATURE_PATH_UNSAFE',
    field: 'file',
    label: '批准文件路径',
  });
}

function readStatus<T extends 'APPROVED' | 'WITHDRAWN'>(
  record: Record<string, unknown>,
  expected: T,
): T {
  const value = record['status'];
  if (value === undefined) {
    return expected;
  }
  if (value !== expected) {
    throw new LiteratureContractError('LITERATURE_APPROVALS_INVALID', 'status 与所在数组不一致', {
      field: 'status',
      detail: `该数组只允许 ${expected}`,
    });
  }
  return expected;
}

function readWorkId(record: Record<string, unknown>): string {
  return readRequiredString(record, 'workId', {
    code: 'LITERATURE_APPROVALS_INVALID',
    field: 'workId',
    label: '工作 ID',
    max: 80,
    pattern: WORK_ID_PATTERN,
    patternMessage: '只能是小写字母、数字与连字符',
  });
}

function readSha256(record: Record<string, unknown>): string {
  return readRequiredString(record, 'versionSha256', {
    code: 'LITERATURE_APPROVALS_INVALID',
    field: 'versionSha256',
    label: '版本哈希',
    max: 64,
    pattern: SHA256_PATTERN,
    patternMessage: '必须是 64 位小写十六进制',
  });
}

function assertKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  label: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new LiteratureContractError('LITERATURE_APPROVALS_INVALID', `${label}包含未知字段`, {
        field: key,
      });
    }
  }
}

function assertUnique(values: string[], field: string, message: string): void {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) {
      throw new LiteratureContractError('LITERATURE_APPROVALS_INVALID', message, { field });
    }
    seen.add(value);
  }
}

/** 查同一版本、同一 scope 的审批条目。 */
export function findApproval(
  approvals: LiteratureApprovals,
  target: { workId: string; versionSha256: string; scope: LiteraryRightsScopeValue },
): LiteratureApprovalEntry | null {
  return (
    approvals.approvals.find(
      (entry) =>
        entry.workId === target.workId &&
        entry.versionSha256 === target.versionSha256 &&
        entry.scope === target.scope,
    ) ?? null
  );
}

export function isWithdrawn(
  approvals: LiteratureApprovals,
  target: { workId: string; versionSha256: string; scope: LiteraryRightsScopeValue },
): boolean {
  return approvals.withdrawals.some(
    (entry) =>
      entry.workId === target.workId &&
      entry.versionSha256 === target.versionSha256 &&
      entry.scope === target.scope,
  );
}

/**
 * 原文与译文的使用依据彼此独立：
 * 展示语言与原作语言不同时，两个 scope 都必须有有效批准。
 */
export function requiredScopesFor(input: {
  originalLanguage: string;
  displayLanguage: string;
}): LiteraryRightsScopeValue[] {
  if (input.originalLanguage.toLowerCase() === input.displayLanguage.toLowerCase()) {
    return ['ORIGINAL_TEXT'];
  }
  return ['ORIGINAL_TEXT', 'TRANSLATION'];
}

export function evaluateVersionApproval(
  approvals: LiteratureApprovals,
  input: {
    workId: string;
    versionSha256: string;
    originalLanguage: string;
    displayLanguage: string;
    now: Date;
  },
): ApprovalEvaluation {
  const reasons: ApprovalBlockReason[] = [];

  for (const scope of requiredScopesFor(input)) {
    const target = { workId: input.workId, versionSha256: input.versionSha256, scope };
    const entry = findApproval(approvals, target);

    if (entry === null) {
      reasons.push(scope === 'ORIGINAL_TEXT' ? 'MISSING_ORIGINAL_APPROVAL' : 'MISSING_TRANSLATION_APPROVAL');
      continue;
    }
    if (isWithdrawn(approvals, target)) {
      reasons.push('APPROVAL_WITHDRAWN');
      continue;
    }
    if (entry.expiresAt !== null && entry.expiresAt.getTime() <= input.now.getTime()) {
      reasons.push('APPROVAL_EXPIRED');
    }
  }

  return { allowed: reasons.length === 0, reasons };
}

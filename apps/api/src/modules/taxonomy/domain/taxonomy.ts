/**
 * A-07 平台动态词表纯领域规则（不依赖 NestJS / Prisma）。
 * 覆盖 code/label/sortOrder 归一校验、更新决策与审计快照安全反序列化。
 */

export const TAXONOMY_KINDS = ['TOPIC', 'LANGUAGE'] as const;
export type TaxonomyKindValue = (typeof TAXONOMY_KINDS)[number];

export const TAXONOMY_AUDIT_ACTION_VALUES = ['CREATE', 'UPDATE', 'DELETE', 'DISABLE'] as const;
export type TaxonomyAuditActionValue = (typeof TAXONOMY_AUDIT_ACTION_VALUES)[number];

export const MAX_TAXONOMY_CODE_LENGTH = 32;
export const MAX_TAXONOMY_LABEL_LENGTH = 40;
export const MAX_TAXONOMY_SORT_ORDER = 10000;

const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$/;

function hasControlChar(value: string): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export function normalizeAndValidateCode(
  kind: TaxonomyKindValue,
  raw: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'code:invalid' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || hasControlChar(trimmed)) {
    return { ok: false, error: 'code:invalid' };
  }
  if (kind === 'LANGUAGE') {
    const normalized = trimmed.toLowerCase();
    if (
      normalized.length < 2 ||
      normalized.length > MAX_TAXONOMY_CODE_LENGTH ||
      !LANGUAGE_CODE_PATTERN.test(normalized)
    ) {
      return { ok: false, error: 'code:format' };
    }
    return { ok: true, value: normalized };
  }
  const length = Array.from(trimmed).length;
  if (length < 1 || length > MAX_TAXONOMY_CODE_LENGTH) {
    return { ok: false, error: 'code:length' };
  }
  return { ok: true, value: trimmed };
}

export function normalizeAndValidateLabel(
  raw: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'label:invalid' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || hasControlChar(trimmed)) {
    return { ok: false, error: 'label:invalid' };
  }
  const length = Array.from(trimmed).length;
  if (length < 1 || length > MAX_TAXONOMY_LABEL_LENGTH) {
    return { ok: false, error: 'label:length' };
  }
  return { ok: true, value: trimmed };
}

export function validateSortOrder(
  raw: unknown,
): { ok: true; value: number } | { ok: false; error: string } {
  if (
    typeof raw !== 'number' ||
    !Number.isInteger(raw) ||
    raw < 0 ||
    raw > MAX_TAXONOMY_SORT_ORDER
  ) {
    return { ok: false, error: 'sortOrder:range' };
  }
  return { ok: true, value: raw };
}

export interface TaxonomySnapshot {
  kind: TaxonomyKindValue;
  code: string;
  label: string;
  isActive: boolean;
  sortOrder: number;
}

export function toTaxonomySnapshot(row: TaxonomySnapshot): TaxonomySnapshot {
  return {
    kind: row.kind,
    code: row.code,
    label: row.label,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

export type TaxonomyUpdateDecision =
  | { kind: 'EMPTY' }
  | { kind: 'NOOP' }
  | { kind: 'APPLY'; action: 'DISABLE' | 'UPDATE'; next: TaxonomySnapshot };

export function decideTaxonomyUpdate(
  current: TaxonomySnapshot,
  patch: { label?: string; isActive?: boolean; sortOrder?: number },
): TaxonomyUpdateDecision {
  if (
    patch.label === undefined &&
    patch.isActive === undefined &&
    patch.sortOrder === undefined
  ) {
    return { kind: 'EMPTY' };
  }
  const next: TaxonomySnapshot = {
    kind: current.kind,
    code: current.code,
    label: patch.label ?? current.label,
    isActive: patch.isActive ?? current.isActive,
    sortOrder: patch.sortOrder ?? current.sortOrder,
  };
  if (
    next.label === current.label &&
    next.isActive === current.isActive &&
    next.sortOrder === current.sortOrder
  ) {
    return { kind: 'NOOP' };
  }
  const action = current.isActive && !next.isActive ? 'DISABLE' : 'UPDATE';
  return { kind: 'APPLY', action, next };
}

export function parseTaxonomySnapshot(raw: unknown): TaxonomySnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (
    (record.kind !== 'TOPIC' && record.kind !== 'LANGUAGE') ||
    typeof record.code !== 'string' ||
    typeof record.label !== 'string' ||
    typeof record.isActive !== 'boolean' ||
    typeof record.sortOrder !== 'number' ||
    !Number.isInteger(record.sortOrder)
  ) {
    return null;
  }
  return {
    kind: record.kind,
    code: record.code,
    label: record.label,
    isActive: record.isActive,
    sortOrder: record.sortOrder,
  };
}

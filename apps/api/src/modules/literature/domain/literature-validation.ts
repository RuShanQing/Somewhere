import {
  LiteratureContractError,
  type LiteratureContractErrorCode,
} from './literature-errors';

export interface StringFieldOptions {
  code: LiteratureContractErrorCode;
  /** 字段缺失时使用的错误码；默认与 code 相同。 */
  missingCode?: LiteratureContractErrorCode;
  field: string;
  label: string;
  max: number;
  pattern?: RegExp;
  patternMessage?: string;
  allowLineBreaks?: boolean;
}

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/** 控制字符（保留制表符）不允许出现在单行字段中。 */
function hasControlChars(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0x7f || (code < 0x20 && code !== 0x09)) {
      return true;
    }
  }
  return false;
}

export function asRecord(
  value: unknown,
  code: LiteratureContractErrorCode,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new LiteratureContractError(code, message);
  }
  return value as Record<string, unknown>;
}

function invalid(options: StringFieldOptions, detail?: string): never {
  throw new LiteratureContractError(options.code, `${options.label}不符合契约`, {
    field: options.field,
    detail,
  });
}

export function readRequiredString(
  record: Record<string, unknown>,
  key: string,
  options: StringFieldOptions,
): string {
  const value = record[key];
  const missingCode = options.missingCode ?? options.code;
  if (value === undefined || value === null) {
    throw new LiteratureContractError(missingCode, `缺少必填字段 ${options.field}`, {
      field: options.field,
      detail: '必填字段缺失',
    });
  }
  if (typeof value !== 'string') {
    return invalid(options, '必须是字符串');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new LiteratureContractError(missingCode, `缺少必填字段 ${options.field}`, {
      field: options.field,
      detail: '不能为空',
    });
  }
  if (Array.from(trimmed).length > options.max) {
    return invalid(options, `不得超过 ${options.max} 个字符`);
  }
  if (options.pattern !== undefined && !options.pattern.test(trimmed)) {
    return invalid(options, options.patternMessage ?? '格式不正确');
  }
  if (options.allowLineBreaks !== true && /[\r\n]/.test(trimmed)) {
    return invalid(options, '不能包含换行');
  }
  if (hasControlChars(trimmed)) {
    return invalid(options, '包含控制字符');
  }
  return trimmed;
}

export function readOptionalString(
  record: Record<string, unknown>,
  key: string,
  options: StringFieldOptions,
): string | null {
  const value = record[key];
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    return invalid(options, '必须是字符串');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (Array.from(trimmed).length > options.max) {
    return invalid(options, `不得超过 ${options.max} 个字符`);
  }
  if (options.pattern !== undefined && !options.pattern.test(trimmed)) {
    return invalid(options, options.patternMessage ?? '格式不正确');
  }
  if (options.allowLineBreaks !== true && /[\r\n]/.test(trimmed)) {
    return invalid(options, '不能包含换行');
  }
  if (hasControlChars(trimmed)) {
    return invalid(options, '包含控制字符');
  }
  return trimmed;
}

export function readIsoTimestamp(
  record: Record<string, unknown>,
  key: string,
  code: LiteratureContractErrorCode,
  field: string,
): Date {
  const value = record[key];
  if (typeof value !== 'string' || !ISO_UTC.test(value)) {
    throw new LiteratureContractError(code, `${field} 必须是 UTC ISO 8601 时间`, {
      field,
      detail: '格式必须是 YYYY-MM-DDTHH:mm:ss(.sss)Z',
    });
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new LiteratureContractError(code, `${field} 不是合法时间`, { field });
  }
  return parsed;
}

export function readOptionalIsoTimestamp(
  record: Record<string, unknown>,
  key: string,
  code: LiteratureContractErrorCode,
  field: string,
): Date | null {
  const value = record[key];
  if (value === undefined || value === null) {
    return null;
  }
  return readIsoTimestamp(record, key, code, field);
}

export function readEnumValue<T extends string>(
  record: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  code: LiteratureContractErrorCode,
  field: string,
): T {
  const value = record[key];
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new LiteratureContractError(code, `${field} 不在允许范围内`, {
      field,
      detail: `允许值：${allowed.join(', ')}`,
    });
  }
  return value as T;
}

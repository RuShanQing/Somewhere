/**
 * 世界来信领域契约错误。
 *
 * 只携带稳定的机器码与字段名；消息中不出现正文、来源路径或版权证据内容。
 */
export type LiteratureContractErrorCode =
  | 'LITERATURE_FRONT_MATTER_SHAPE'
  | 'LITERATURE_FIELD_MISSING'
  | 'LITERATURE_FIELD_INVALID'
  | 'LITERATURE_FIELD_FORBIDDEN'
  | 'LITERATURE_BODY_EMPTY'
  | 'LITERATURE_BODY_TOO_LONG'
  | 'LITERATURE_HTML_NOT_ALLOWED'
  | 'LITERATURE_WORK_ID_MISMATCH'
  | 'LITERATURE_DUPLICATE_WORK_ID'
  | 'LITERATURE_APPROVALS_INVALID'
  | 'LITERATURE_RIGHTS_INVALID'
  | 'LITERATURE_PATH_UNSAFE'
  | 'LITERATURE_VERSION_RELATION_INVALID';

export interface LiteratureErrorOptions {
  field?: string;
  detail?: string;
}

export class LiteratureContractError extends Error {
  readonly code: LiteratureContractErrorCode;
  readonly field?: string;
  readonly detail?: string;

  constructor(
    code: LiteratureContractErrorCode,
    message: string,
    options: LiteratureErrorOptions = {},
  ) {
    super(message);
    this.name = 'LiteratureContractError';
    this.code = code;
    if (options.field !== undefined) {
      this.field = options.field;
    }
    if (options.detail !== undefined) {
      this.detail = options.detail;
    }
  }
}

export function isLiteratureContractError(error: unknown): error is LiteratureContractError {
  return error instanceof LiteratureContractError;
}

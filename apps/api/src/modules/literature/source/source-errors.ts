/** 本地候选整理器的稳定错误码；消息不包含正文内容。 */
export type CuratorErrorCode =
  | 'SOURCE_MANIFEST_INVALID'
  | 'SOURCE_FILE_MISSING'
  | 'SOURCE_FORMAT_UNSUPPORTED'
  | 'SOURCE_ENCODING_UNSUPPORTED'
  | 'SOURCE_PARSE_FAILED'
  | 'SOURCE_EMPTY'
  | 'SOURCE_EXCERPT_MARKER_MISSING'
  | 'SOURCE_UNSUPPORTED_STRUCTURE'
  | 'SOURCE_PATH_UNSAFE'
  | 'SOURCE_DUPLICATE'
  | 'SOURCE_CANDIDATE_INVALID'
  | 'SOURCE_ALIGNMENT_FAILED'
  | 'SOURCE_BODY_TOO_LONG';

export class CuratorError extends Error {
  readonly code: CuratorErrorCode;
  readonly detail?: string;

  constructor(code: CuratorErrorCode, message: string, detail?: string) {
    super(message);
    this.name = 'CuratorError';
    this.code = code;
    if (detail !== undefined) {
      this.detail = detail;
    }
  }
}

export function isCuratorError(error: unknown): error is CuratorError {
  return error instanceof CuratorError;
}

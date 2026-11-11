/** 审批 / 撤回工具的稳定错误码；消息中不出现正文。 */
export type ApprovalErrorCode =
  | 'APPROVAL_CANDIDATE_MISSING'
  | 'APPROVAL_SOURCE_RECORD_MISSING'
  | 'APPROVAL_CANDIDATE_MODIFIED'
  | 'APPROVAL_METADATA_INVALID'
  | 'APPROVAL_RIGHTS_MISSING'
  | 'APPROVAL_RIGHTS_EXPIRED'
  | 'APPROVAL_RIGHTS_MISMATCH'
  | 'APPROVAL_ALREADY_APPROVED'
  | 'APPROVAL_REPLACE_REQUIRED'
  | 'APPROVAL_ALREADY_WITHDRAWN'
  | 'APPROVAL_NOT_APPROVED'
  | 'APPROVAL_WITHDRAW_REASON_REQUIRED'
  | 'APPROVAL_PATH_UNSAFE'
  | 'APPROVAL_LOCKED'
  | 'APPROVAL_DB_FAILED'
  | 'APPROVAL_LOCAL_WRITE_FAILED'
  | 'APPROVAL_ARCHIVE_FAILED'
  | 'APPROVAL_APPROVER_REQUIRED';

export class ApprovalError extends Error {
  readonly code: ApprovalErrorCode;
  readonly detail?: string;
  /** 撤回时用于说明数据库是否已被阻断。 */
  readonly dbBlocked?: boolean;

  constructor(
    code: ApprovalErrorCode,
    message: string,
    options: { detail?: string; dbBlocked?: boolean } = {},
  ) {
    super(message);
    this.name = 'ApprovalError';
    this.code = code;
    if (options.detail !== undefined) {
      this.detail = options.detail;
    }
    if (options.dbBlocked !== undefined) {
      this.dbBlocked = options.dbBlocked;
    }
  }
}

export function isApprovalError(error: unknown): error is ApprovalError {
  return error instanceof ApprovalError;
}

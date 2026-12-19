export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'REGISTRATION_CONFLICT'
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_REQUIRED'
  | 'ACCOUNT_TOKEN_INVALID'
  | 'FORBIDDEN'
  | 'ORIGIN_NOT_ALLOWED'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'RESOURCE_NOT_ACCESSIBLE'
  | 'STORY_STATE_CONFLICT'
  | 'PASSAGE_STATE_CONFLICT'
  | 'PASSAGE_NOT_COMPLETABLE'
  | 'POSTCARD_ALREADY_REPLIED'
  | 'DRAFT_ESCROWED'
  | 'INVITATION_NOT_ALLOWED'
  | 'INVITATION_ALREADY_PENDING'
  | 'INVITATION_STATE_CONFLICT'
  | 'INVITATION_COOLDOWN'
  | 'PASSAGE_ACTIVE_LIMIT_REACHED'
  | 'SHARED_SPACE_CONFLICT'
  | 'SHARED_SPACE_ENDED'
  | 'ANNUAL_VOLUME_CONFLICT'
  | 'ANNUAL_VOLUME_LOCKED'
  | 'ANNUAL_VOLUME_SEALED'
  | 'SEAL_VERSION_CHANGED'
  | 'NOTEBOOK_ENTRY_CONFLICT'
  | 'NOTEBOOK_ENTRY_WITHDRAWN'
  | 'NOTEBOOK_SURPRISE_CONFLICT'
  | 'NOTEBOOK_SURPRISE_FROZEN'
  | 'REPORT_ALREADY_OPEN'
  | 'REPORT_STATE_CONFLICT'
  | 'LITERATURE_STATE_CONFLICT'
  | 'EVIDENCE_EXPIRED'
  | 'POSTCARD_STATE_CONFLICT'
  | 'ROLE_CHANGE_CONFLICT'
  | 'TAXONOMY_CODE_CONFLICT'
  | 'ACCOUNT_RESTRICTED'
  | 'RESTRICTION_STATE_CONFLICT'
  | 'CONTACT_BLOCKED'
  | 'RECIPIENT_UNAVAILABLE'
  | 'MEDIA_UPLOAD_DISABLED'
  | 'PAYLOAD_TOO_LARGE'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

/**
 * 业务错误：只携带对外安全的 code / message / 字段名，绝不放入密码、邮箱或会话值。
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: string[];

  constructor(code: ErrorCode, status: number, message: string, details?: string[]) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    if (details !== undefined) {
      this.details = details;
    }
  }

  static validation(details: string[]): AppError {
    return new AppError('VALIDATION_ERROR', 422, '提交的内容不符合要求', details);
  }

  static registrationConflict(): AppError {
    return new AppError('REGISTRATION_CONFLICT', 409, '无法完成注册，请检查填写内容或直接登录');
  }

  static invalidCredentials(): AppError {
    return new AppError('AUTH_INVALID_CREDENTIALS', 401, '邮箱或密码不正确');
  }

  static authRequired(): AppError {
    return new AppError('AUTH_REQUIRED', 401, '需要登录后才能访问');
  }

  /** 过期、已消费与伪造令牌返回完全一致的响应，不区分失效原因。 */
  static accountTokenInvalid(): AppError {
    return new AppError('ACCOUNT_TOKEN_INVALID', 400, '链接无效或已过期，请重新申请');
  }

  static forbidden(message = '没有权限执行此操作'): AppError {
    return new AppError('FORBIDDEN', 403, message);
  }

  static storyStateConflict(message = '故事当前状态不允许此操作'): AppError {
    return new AppError('STORY_STATE_CONFLICT', 409, message);
  }

  static storySubmissionLimitReached(): AppError {
    return new AppError(
      'RATE_LIMITED',
      429,
      '这段时间写下的故事已经够多了，请让它们先被读完',
    );
  }

  static passageStateConflict(message = '共途当前状态不允许此操作'): AppError {
    return new AppError('PASSAGE_STATE_CONFLICT', 409, message);
  }

  static passageNotCompletable(message = '当前共途尚不满足手动完成条件'): AppError {
    return new AppError('PASSAGE_NOT_COMPLETABLE', 409, message);
  }

  static postcardAlreadyReplied(): AppError {
    return new AppError('POSTCARD_ALREADY_REPLIED', 409, '这封信已经回过一次了');
  }

  static draftEscrowed(
    message = '这封明信片正随共途邀请托管中，暂时不能修改、删除或手动寄出',
  ): AppError {
    return new AppError('DRAFT_ESCROWED', 409, message);
  }

  static invitationNotAllowed(message = '当前不能发出或接受这段共途邀请'): AppError {
    return new AppError('INVITATION_NOT_ALLOWED', 403, message);
  }

  static invitationAlreadyPending(): AppError {
    return new AppError(
      'INVITATION_ALREADY_PENDING',
      409,
      '你们之间已经有一段等待回应的共途邀请',
    );
  }

  static invitationStateConflict(message = '这段邀请的状态已经变化'): AppError {
    return new AppError('INVITATION_STATE_CONFLICT', 409, message);
  }

  /** 全来源邀请被拒后的 30 天定向冷却；文案不透露对方身份或拒绝时间。 */
  static invitationCooldown(): AppError {
    return new AppError(
      'INVITATION_COOLDOWN',
      403,
      '这段邀请最近被婉拒了，请给彼此留出三十天的安静时间',
    );
  }

  /** 同对信友的进行中共途已达上限；只计 ACTIVE，不含已完成或已结束。 */
  static passageActiveLimitReached(): AppError {
    return new AppError(
      'PASSAGE_ACTIVE_LIMIT_REACHED',
      409,
      '你们同时进行中的共途已经够多了，先走完一段再开启新的旅程',
    );
  }

  /** 书房已有成员、邀请已消费 / 过期 / 撤回等状态冲突；文案不泄露书房内容。 */
  static sharedSpaceConflict(message = '这间书房的状态不允许此操作'): AppError {
    return new AppError('SHARED_SPACE_CONFLICT', 409, message);
  }

  /** 书房关系已结束：不再产生新内容或新合册确认；读取保留。 */
  static sharedSpaceEnded(message = '共同书写已经结束，这里只保留只读历史'): AppError {
    return new AppError('SHARED_SPACE_ENDED', 409, message);
  }

  /** 同一书房同一年已存在年册；并发创建由唯一约束兜底，文案不含书册内容。 */
  static annualVolumeConflict(message = '这一年已经有一本年册'): AppError {
    return new AppError('ANNUAL_VOLUME_CONFLICT', 409, message);
  }

  /** 年册已到时间边界：正文、标题、媒体与珍藏都不能再写；读取保留。 */
  static annualVolumeLocked(message = '这一年册已经冻结，不能再修改'): AppError {
    return new AppError('ANNUAL_VOLUME_LOCKED', 409, message);
  }

  /** 年册已完成双人合册：写关闭优先于时间阶段；读取与安全处置仍动态判定。 */
  static annualVolumeSealed(message = '这本书已经合册，不能再修改'): AppError {
    return new AppError('ANNUAL_VOLUME_SEALED', 409, message);
  }

  /** 客户端确认的是旧 manifest；不封存，要求重新读取当前版本。 */
  static sealVersionChanged(message = '这一版内容已经变化，请重新读取后再确认'): AppError {
    return new AppError('SEAL_VERSION_CHANGED', 409, message);
  }

  /** 作者已撤回这一页：不能再编辑、不能再发布；撤回本身是幂等的。 */
  static notebookEntryWithdrawn(message = '这一页已被作者撤回，不能再修改或重新发布'): AppError {
    return new AppError('NOTEBOOK_ENTRY_WITHDRAWN', 409, message);
  }

  /** 书页 revision 不匹配或重复发布；文案不回显正文，客户端可保留未提交文字。 */
  static notebookEntryConflict(message = '这页已经在别处被修改'): AppError {
    return new AppError('NOTEBOOK_ENTRY_CONFLICT', 409, message);
  }

  /** 同一书页已有 active 附页，或附页版本已经变化；文案不泄露载荷。 */
  static notebookSurpriseConflict(message = '这一页的附页状态已经变化，请重新读取'): AppError {
    return new AppError('NOTEBOOK_SURPRISE_CONFLICT', 409, message);
  }

  /** 服务端时间已到 unlockAt：载荷、媒体、接收人与解锁计划全部冻结。 */
  static notebookSurpriseFrozen(message = '附页已经到期，秘密内容不能再修改'): AppError {
    return new AppError('NOTEBOOK_SURPRISE_FROZEN', 409, message);
  }

  static invitationLimitReached(): AppError {
    return new AppError(
      'RATE_LIMITED',
      429,
      '这段时间发出的邀请已经够多了，请让它们先被看见',
    );
  }

  /** U-07 防二分枚举探测：偏好当日实际修改次数已达上限；文案不暴露配额数值。 */
  static encounterPreferenceChangeLimitReached(): AppError {
    return new AppError(
      'RATE_LIMITED',
      429,
      '今天调整相遇偏好的次数已经够多了，明天再来慢慢调整吧',
    );
  }

  static reportAlreadyOpen(): AppError {
    return new AppError(
      'REPORT_ALREADY_OPEN',
      409,
      '你已经举报过这篇故事，我们还在处理中',
    );
  }

  static reportStateConflict(message = '这条举报已经处理过了'): AppError {
    return new AppError('REPORT_STATE_CONFLICT', 409, message);
  }

  /** A-04 世界来信上下架：重复下架 / 重复恢复等状态冲突。 */
  static literatureStateConflict(message = '这篇作品的上下架状态已经变化'): AppError {
    return new AppError('LITERATURE_STATE_CONFLICT', 409, message);
  }

  static roleChangeConflict(message = '不能降级最后一名管理员'): AppError {
    return new AppError('ROLE_CHANGE_CONFLICT', 409, message);
  }

  /** A-07 平台动态词表：同类别下 code 唯一约束冲突。 */
  static taxonomyCodeConflict(message = '同类别下已存在相同代码的词条'): AppError {
    return new AppError('TAXONOMY_CODE_CONFLICT', 409, message);
  }

  /** 能力限制单实时拦截（A-01）：只说明受限状态，不泄露原因码或内部备注。 */
  static accountRestricted(message = '账号当前处于受限状态，暂时无法进行此操作'): AppError {
    return new AppError('ACCOUNT_RESTRICTED', 403, message);
  }

  /** 限制单已解除 / 已到期 / 未生效，不能再提前解除。 */
  static restrictionStateConflict(message = '这张限制单的状态已经变化，请重新读取'): AppError {
    return new AppError('RESTRICTION_STATE_CONFLICT', 409, message);
  }

  /** 证据过期后语义是“不再存在”，用 410 明确告知，不返回任何片段。 */
  static evidenceExpired(): AppError {
    return new AppError('EVIDENCE_EXPIRED', 410, '这条举报的证据已经超过保留期限');
  }

  static postcardStateConflict(message = '这封信当前状态不允许该操作'): AppError {
    return new AppError('POSTCARD_STATE_CONFLICT', 409, message);
  }

  static reportLimitReached(): AppError {
    return new AppError(
      'RATE_LIMITED',
      429,
      '这段时间提交的举报已经够多了，请过一会儿再试',
    );
  }

  static contactBlocked(): AppError {
    return new AppError('CONTACT_BLOCKED', 403, '当前无法与这位用户联系');
  }

  /** U-04 抗探测：单向封锁与对方不接信返回完全一致的中性不可达响应。 */
  static recipientUnavailable(): AppError {
    return new AppError('RECIPIENT_UNAVAILABLE', 409, '当前暂时无法向这位收件人寄出明信片');
  }

  /** RELEASE-01：服务端上传闸门关闭时的权威拒绝；读取历史媒体不受影响。 */
  static mediaUploadDisabled(): AppError {
    return new AppError(
      'MEDIA_UPLOAD_DISABLED',
      403,
      '媒体上传当前未开放；已获授权的历史媒体仍可读取',
    );
  }

  static originNotAllowed(): AppError {
    return new AppError('ORIGIN_NOT_ALLOWED', 403, '请求来源不被允许');
  }

  static rateLimited(): AppError {
    return new AppError('RATE_LIMITED', 429, '请求过于频繁，请稍后再试');
  }

  /** 在途上传已满：与 429 同码，但提示「正在处理其它上传」，不暴露并发闸门的内部数值。 */
  static uploadBusy(): AppError {
    return new AppError('RATE_LIMITED', 429, '已有上传正在处理，请稍后再试');
  }

  /** 上传体超过显式上限：只返回安全文案，不回显字节数、配置名或文件路径。 */
  static payloadTooLarge(): AppError {
    return new AppError('PAYLOAD_TOO_LARGE', 413, '上传内容超过大小限制');
  }

  static notFound(): AppError {
    return new AppError('NOT_FOUND', 404, '请求的资源不存在');
  }

  /** 私有资源统一用不可访问响应，避免通过 403/404 差异枚举他人内容。 */
  static resourceNotAccessible(): AppError {
    return new AppError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问');
  }

  static postcardLimitReached(): AppError {
    return new AppError(
      'RATE_LIMITED',
      429,
      '今天寄出的信已经够多了，请让它们先在路上走一会儿',
    );
  }

  static serviceUnavailable(): AppError {
    return new AppError('SERVICE_UNAVAILABLE', 503, '服务暂时不可用');
  }
}

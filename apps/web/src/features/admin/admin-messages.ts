import { ApiError } from '../../shared/api/client';

/** 后台错误文案只解释状态，不回显目标账号是否存在之外的细节。 */
export function toFriendlyAdminMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'AUTH_INVALID_CREDENTIALS':
        return '邮箱或密码不正确。';
      case 'AUTH_REQUIRED':
        return '登录状态已失效，请重新登录。';
      case 'FORBIDDEN':
        return '没有权限执行这个操作；不能停用或降级自己。';
      case 'NOT_FOUND':
        return '没有找到这个账号。';
      case 'REGISTRATION_CONFLICT':
        return '这个邮箱已有管理员账号。';
      case 'ROLE_CHANGE_CONFLICT':
        return '不能降级最后一名活跃的超级管理员。';
      case 'TAXONOMY_CODE_CONFLICT':
        return '同类别下已存在相同代码的词条。';
      case 'ACCOUNT_RESTRICTED':
        return '该账号当前处于受限状态。';
      case 'RESTRICTION_STATE_CONFLICT':
        return '这张限制单的状态已经变化（已解除或已失效），请重新读取。';
      case 'VALIDATION_ERROR':
        return '提交的内容不被接受，请检查后重试。';
      case 'RATE_LIMITED':
        return '尝试次数过多，请稍后再试。';
      default:
        break;
    }
  }
  return '操作没有完成，请稍后再试。';
}

export function roleLabel(role: string): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return '超级管理员';
    case 'CONTENT_MODERATOR':
      return '内容审核员';
    default:
      return '未知角色';
  }
}

export function restrictionTypeLabel(type: string): string {
  switch (type) {
    case 'POSTING_RESTRICTED':
      return '限制发布（寄信 / 故事投稿）';
    case 'INVITE_RESTRICTED':
      return '限制发起共途邀请';
    case 'LOGIN_SUSPENDED':
      return '暂停登录';
    default:
      return '未知限制类型';
  }
}

export function restrictionReasonLabel(reasonCode: string): string {
  switch (reasonCode) {
    case 'SPAM':
      return '垃圾信息';
    case 'HARASSMENT':
      return '骚扰';
    case 'PRIVACY':
      return '隐私侵害';
    case 'ILLEGAL':
      return '违法违规';
    case 'OTHER':
      return '其他';
    default:
      return reasonCode;
  }
}
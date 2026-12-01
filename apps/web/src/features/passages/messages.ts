import { ApiError } from '../../shared/api/client';
import { toFriendlyAuthMessage } from '../../shared/api/error-message';

/** 共途页面专用提示；不改变全局认证与故事文案。 */
/** 共途详情页的信友入口提示；与独立信友页保持同一语义。 */
export function toFriendlyPenpalActionMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'RESOURCE_NOT_ACCESSIBLE') {
    return '当前无法建立这段信友关系，可能缺少已完成的共途。';
  }
  return toFriendlyAuthMessage(error);
}

export function toFriendlyPassageMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这段共途现在不可访问，可能不在你的参与范围内。';
      case 'PASSAGE_STATE_CONFLICT':
        return '共途状态已经变化，请刷新后重试。';
      case 'PASSAGE_NOT_COMPLETABLE':
        return '只有双方各自至少送达一封明信片的持续共途，才能手动完成这一程。';
      case 'FORBIDDEN':
        return '你没有执行这个操作的权限。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

function sharedInviteError(error: ApiError): string | null {
  switch (error.code) {
    case 'INVITATION_ALREADY_PENDING':
      return '你们之间已经有一段等待回应的邀请。';
    case 'INVITATION_STATE_CONFLICT':
      return '邀请或共途状态已经变化，请刷新后重试。';
    case 'CONTACT_BLOCKED':
      return '当前无法与这位用户联系。';
    case 'RATE_LIMITED':
      return '这段时间发出的邀请已经够多了，请过一会儿再试。';
    case 'VALIDATION_ERROR':
      return error.details?.some((item) => item.startsWith('firstLetterBody'))
        ? '请检查首封明信片（1–2000 字，非全空白）。'
        : '请检查主题（1–80 字，非全空白）。';
    default:
      return null;
  }
}

/** 续程提示；旧共途状态与主题不会被改写。 */
export function toFriendlyContinuationMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const shared = sharedInviteError(error);
    if (shared) return shared;
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这段共途现在不可访问，可能不在你的参与范围内。';
      case 'PASSAGE_STATE_CONFLICT':
        return '这段共途还在进行中，或你们已有一段新的共途；完成或提前结束后才能开启下一程。';
      case 'INVITATION_NOT_ALLOWED':
        return '对方当前不接收新的共途邀请。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

/** 邀请相关提示；不把对方的接信设置或账号是否存在暴露给第三人。 */
export function toFriendlyInvitationMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const shared = sharedInviteError(error);
    if (shared) return shared;
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这段邀请或故事现在不可访问。';
      case 'INVITATION_NOT_ALLOWED':
        return '作者当前没有开放共途邀请，或对方暂时不接收新的相遇。';
      case 'PASSAGE_STATE_CONFLICT':
        return '邀请或共途状态已经变化，请刷新后重试。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

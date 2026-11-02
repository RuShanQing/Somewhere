import { ApiError } from '../../shared/api/client';
import { toFriendlyAuthMessage } from '../../shared/api/error-message';

/** 信友页面专用提示；不改变全局认证与共途文案。 */
export function toFriendlyPenpalMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '当前无法建立这段信友关系，可能缺少已完成的共途。';
      case 'CONTACT_BLOCKED':
        return '当前无法与这位用户联系。';
      case 'FORBIDDEN':
        return '你没有执行这个操作的权限。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

/** 信友发起新共途提示；不显示对方是否已读或催促回应。 */
export function toFriendlyPenpalPassageMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这段信友关系现在不可用，或你们还没有一段已结束的共途。';
      case 'INVITATION_NOT_ALLOWED':
        return '对方当前不接收新的共途邀请。';
      case 'INVITATION_ALREADY_PENDING':
        return '你们之间已经有一段等待回应的邀请。';
      case 'INVITATION_STATE_CONFLICT':
        return '你们已有一段尚未归档的共途，先完成或归档后再开始新一程。';
      case 'CONTACT_BLOCKED':
        return '当前无法与这位用户联系。';
      case 'RATE_LIMITED':
        return '这段时间发出的邀请已经够多了，请过一会儿再试。';
      case 'VALIDATION_ERROR':
        return '请检查主题：1–80 个字符，且不能全是空白。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

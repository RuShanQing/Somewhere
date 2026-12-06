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

/** 信友直开新共途提示；不显示对方是否已读或催促回应。 */
export function toFriendlyPenpalPassageMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这段信友关系现在不可用，或上一程不在你们的共同经历里。';
      case 'INVITATION_NOT_ALLOWED':
        return '对方当前不接收新的共途邀请。';
      case 'PASSAGE_ACTIVE_LIMIT_REACHED':
        return '你们同时进行中的共途已经够多了，先走完一段再开启新的旅程。';
      case 'VALIDATION_ERROR':
        return '请检查主题与首封信：主题 1–80 字，首封信 1–2000 字，且不能全是空白。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

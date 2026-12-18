import { ApiError } from '../api/client';
import { toFriendlyAuthMessage } from '../api/error-message';

/** 举报提交提示：不向作者或公众披露举报人、原因或处理状态。 */
export function toFriendlyReportMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这篇故事现在不可举报，可能已经被撤回或下架。';
      case 'REPORT_ALREADY_OPEN':
        return '你已经举报过这篇故事，我们还在处理中。';
      case 'RATE_LIMITED':
        return '这段时间提交的举报已经够多了，请过一会儿再试。';
      case 'VALIDATION_ERROR':
        return error.details?.includes('targetId:self')
          ? '不能举报自己的故事。'
          : '请检查举报原因或补充说明（最多 500 个字符）。';
      case 'FORBIDDEN':
        return '你没有执行这个操作的权限。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

/** 管理端裁决提示：不返回举报人或作者的敏感字段。 */
export function toFriendlyReportDecisionMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这条举报或对应故事现在不可访问。';
      case 'REPORT_STATE_CONFLICT':
        return '这条举报已经处理过了，请刷新后再看。';
      case 'STORY_STATE_CONFLICT':
        return '故事已经不在公开状态，可以改为驳回举报。';
      case 'POSTCARD_STATE_CONFLICT':
        return '这封信已不在可处置状态，可以改为驳回举报。';
      case 'FORBIDDEN':
        return '不能处理针对自己故事的举报，或你没有这个权限。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

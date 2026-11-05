import { ApiError } from '../../shared/api/client';

/** 只对已实现的通知类型给出固定文案；未知类型保持中性，不臆造业务含义。 */
export function notificationLabel(kind: string): string {
  if (kind === 'POSTCARD_DELIVERED') {
    return '有一封信到了';
  }
  if (kind === 'STORY_REVIEW_DECIDED') {
    return '你的城市故事有了结果';
  }
  if (kind === 'ACCOUNT_SECURITY') {
    return '你的账号在别处登录';
  }
  if (kind === 'POSTCARD_RESTRICTED') {
    return '一张明信片因安全处理已受限';
  }
  return '有新的消息';
}

export function toFriendlyNotificationMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return '需要登录后才能查看通知。';
    }
    if (error.code === 'RESOURCE_NOT_ACCESSIBLE' || error.status === 404) {
      return '这条通知不存在，或不属于你。';
    }
    if (error.status === 422) {
      return '通知列表参数不正确，请刷新后再试。';
    }
  }
  return '通知暂时读取不到，请稍后再试。';
}

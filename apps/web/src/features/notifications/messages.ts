import type { RouteLocationRaw } from 'vue-router';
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
  if (kind === 'PASSAGE_INVITATION_RECEIVED') {
    return '你收到一封共途邀请';
  }
  if (kind === 'PASSAGE_INVITATION_RESPONDED') {
    return '你的共途邀请有了回应';
  }
  if (kind === 'INVITATION_CANCELLED_SOURCE_INVALID') {
    return '一封共途邀请因来源失效已取消';
  }
  if (kind === 'PENPAL_CONSENT_REQUESTED') {
    return '有人希望与你成为信友';
  }
  if (kind === 'SHARED_SPACE_INVITED') {
    return '你收到一间共同书房的邀请';
  }
  if (kind === 'VOLUME_SEAL_INVALIDATED') {
    return '年册内容有变化，合册确认需要重新核对';
  }
  if (kind === 'DIARY_PAGE_CREATED') {
    return '你们的双城日记添了新一页';
  }
  if (kind === 'REPORT_RESOLVED') {
    return '你提交的举报有了处理结果';
  }
  if (kind === 'NOTEBOOK_SURPRISE_UNLOCKED') {
    return '共同手帐里有一页隐藏附页已到开启时间';
  }
  return '有新的消息';
}

/**
 * 安全路由映射：只跳转到既有页面，不携带任何正文或对方身份。
 * SYSTEM 与未知类型返回 null，渲染为纯文本，不跳转；
 * NOTEBOOK_ENTRY 仅在成员关系有效、服务端附带 spaceId 时跳转，否则降级纯文本。
 */
export function notificationTargetRoute(target: {
  type: string;
  id: string;
  spaceId?: string | null;
  volumeId?: string | null;
}): RouteLocationRaw | null {
  switch (target.type) {
    case 'POSTCARD':
      return { name: 'postcard-detail', params: { id: target.id } };
    case 'STORY':
      return { name: 'my-stories' };
    case 'ACCOUNT':
      return { name: 'settings' };
    case 'PASSAGE':
      return { name: 'passage-detail', params: { id: target.id } };
    case 'INVITATION':
      return { name: 'passages' };
    case 'PENPAL':
      return { name: 'penpals' };
    case 'SHARED_SPACE':
      return { name: 'notebook-space', params: { id: target.id } };
    case 'ANNUAL_VOLUME':
      return { name: 'memories' };
    case 'DIARY':
      return { name: 'diary-detail', params: { id: target.id } };
    case 'REPORT':
      return { name: 'settings' };
    case 'NOTEBOOK_ENTRY':
      return target.spaceId
        ? {
            name: 'notebook-space',
            params: { id: target.spaceId },
            query: {
              entry: target.id,
              ...(target.volumeId ? { volume: target.volumeId } : {}),
            },
          }
        : null;
    default:
      return null;
  }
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

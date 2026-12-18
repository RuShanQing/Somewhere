import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/shared/api/client';
import { formatUnreadBadge } from '../src/shared/notifications/badge';
import {
  notificationLabel,
  notificationTargetRoute,
  toFriendlyNotificationMessage,
} from '../src/features/notifications/messages';

describe('通知展示与提示', () => {
  it('全部 13 种通知类型都有中性文案，未知类型保持中性', () => {
    expect(notificationLabel('POSTCARD_DELIVERED')).toBe('有一封信到了');
    expect(notificationLabel('STORY_REVIEW_DECIDED')).toBe('你的城市故事有了结果');
    expect(notificationLabel('ACCOUNT_SECURITY')).toBe('你的账号在别处登录');
    expect(notificationLabel('POSTCARD_RESTRICTED')).toBe('一张明信片因安全处理已受限');
    expect(notificationLabel('PASSAGE_INVITATION_RECEIVED')).toBe('你收到一封共途邀请');
    expect(notificationLabel('PASSAGE_INVITATION_RESPONDED')).toBe('你的共途邀请有了回应');
    expect(notificationLabel('INVITATION_CANCELLED_SOURCE_INVALID')).toBe(
      '一封共途邀请因来源失效已取消',
    );
    expect(notificationLabel('PENPAL_CONSENT_REQUESTED')).toBe('有人希望与你成为信友');
    expect(notificationLabel('SHARED_SPACE_INVITED')).toBe('你收到一间共同书房的邀请');
    expect(notificationLabel('VOLUME_SEAL_INVALIDATED')).toBe(
      '年册内容有变化，合册确认需要重新核对',
    );
    expect(notificationLabel('DIARY_PAGE_CREATED')).toBe('你们的双城日记添了新一页');
    expect(notificationLabel('REPORT_RESOLVED')).toBe('你提交的举报有了处理结果');
    expect(notificationLabel('NOTEBOOK_SURPRISE_UNLOCKED')).toBe(
      '共同手帐里有一页隐藏附页已到开启时间',
    );
    expect(notificationLabel('UNKNOWN')).toBe('有新的消息');
  });

  it('安全路由映射覆盖全部目标类型；SYSTEM 与缺 spaceId 的 NOTEBOOK_ENTRY 不跳转', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const spaceId = '22222222-2222-4222-8222-222222222222';
    const volumeId = '33333333-3333-4333-8333-333333333333';
    expect(notificationTargetRoute({ type: 'POSTCARD', id })).toEqual({
      name: 'postcard-detail',
      params: { id },
    });
    expect(notificationTargetRoute({ type: 'STORY', id })).toEqual({ name: 'my-stories' });
    expect(notificationTargetRoute({ type: 'ACCOUNT', id })).toEqual({ name: 'settings' });
    expect(notificationTargetRoute({ type: 'PASSAGE', id })).toEqual({
      name: 'passage-detail',
      params: { id },
    });
    expect(notificationTargetRoute({ type: 'INVITATION', id })).toEqual({ name: 'passages' });
    expect(notificationTargetRoute({ type: 'PENPAL', id })).toEqual({ name: 'penpals' });
    expect(notificationTargetRoute({ type: 'SHARED_SPACE', id })).toEqual({
      name: 'notebook-space',
      params: { id },
    });
    expect(notificationTargetRoute({ type: 'ANNUAL_VOLUME', id })).toEqual({ name: 'memories' });
    expect(notificationTargetRoute({ type: 'DIARY', id })).toEqual({
      name: 'diary-detail',
      params: { id },
    });
    expect(notificationTargetRoute({ type: 'REPORT', id })).toEqual({ name: 'settings' });
    expect(notificationTargetRoute({ type: 'NOTEBOOK_ENTRY', id, spaceId, volumeId })).toEqual({
      name: 'notebook-space',
      params: { id: spaceId },
      query: { entry: id, volume: volumeId },
    });
    expect(notificationTargetRoute({ type: 'NOTEBOOK_ENTRY', id, spaceId })).toEqual({
      name: 'notebook-space',
      params: { id: spaceId },
      query: { entry: id },
    });
    expect(notificationTargetRoute({ type: 'NOTEBOOK_ENTRY', id })).toBeNull();
    expect(notificationTargetRoute({ type: 'SYSTEM', id })).toBeNull();
    expect(notificationTargetRoute({ type: 'UNKNOWN', id })).toBeNull();
  });

  it('未读红点显示数字，超过 99 折叠为 99+，0 不显示', () => {
    expect(formatUnreadBadge(0)).toBe('');
    expect(formatUnreadBadge(-3)).toBe('');
    expect(formatUnreadBadge(1)).toBe('1');
    expect(formatUnreadBadge(99)).toBe('99');
    expect(formatUnreadBadge(120)).toBe('99+');
    expect(formatUnreadBadge(Number.NaN)).toBe('');
  });

  it('错误提示区分未登录、通知不存在与通用失败', () => {
    expect(
      toFriendlyNotificationMessage(new ApiError('AUTH_REQUIRED', 401, '需要登录')),
    ).toContain('登录');
    expect(
      toFriendlyNotificationMessage(
        new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问'),
      ),
    ).toContain('不存在');
    expect(toFriendlyNotificationMessage(new ApiError('INTERNAL_ERROR', 500, '服务异常'))).toContain(
      '稍后再试',
    );
    expect(toFriendlyNotificationMessage(new Error('boom'))).toContain('稍后再试');
  });
});

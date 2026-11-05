import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/shared/api/client';
import { formatUnreadBadge } from '../src/shared/notifications/badge';
import {
  notificationLabel,
  toFriendlyNotificationMessage,
} from '../src/features/notifications/messages';

describe('通知展示与提示', () => {
  it('只对已实现的通知类型给出固定文案，未知类型保持中性', () => {
    expect(notificationLabel('POSTCARD_DELIVERED')).toBe('有一封信到了');
    expect(notificationLabel('STORY_REVIEW_DECIDED')).toBe('你的城市故事有了结果');
    expect(notificationLabel('ACCOUNT_SECURITY')).toBe('你的账号在别处登录');
    expect(notificationLabel('POSTCARD_RESTRICTED')).toBe('一张明信片因安全处理已受限');
    expect(notificationLabel('UNKNOWN')).toBe('有新的消息');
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

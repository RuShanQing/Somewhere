import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_SECURITY_EVENT_PREFIX,
  NOTIFICATION_EVENT_KEY_MAX_LENGTH,
  NOTIFICATION_KINDS,
  NOTIFICATION_TARGET_TYPES,
  accountSecuritySessionReplacedEventKey,
} from '../../src/modules/notification/domain/notification';

describe('ACCOUNT_SECURITY 通知领域规则', () => {
  it('通知类型与目标类型包含账号安全', () => {
    expect(NOTIFICATION_KINDS).toContain('ACCOUNT_SECURITY');
    expect(NOTIFICATION_TARGET_TYPES).toContain('ACCOUNT');
  });

  it('事件键按新会话 ID 生成，且长度不超过列宽', () => {
    const sessionId = '6f1d0c1e-6a57-4a4a-9b0e-0d1f4f3d2c11';
    const key = accountSecuritySessionReplacedEventKey(sessionId);

    expect(key).toBe(`${ACCOUNT_SECURITY_EVENT_PREFIX}:${sessionId}`);
    expect(key.length).toBeLessThanOrEqual(NOTIFICATION_EVENT_KEY_MAX_LENGTH);
  });

  it('不同登录会话产生不同事件键，同一会话可重复写入由唯一键去重', () => {
    const first = accountSecuritySessionReplacedEventKey('session-a');
    const second = accountSecuritySessionReplacedEventKey('session-b');

    expect(first).not.toBe(second);
    expect(accountSecuritySessionReplacedEventKey('session-a')).toBe(first);
  });
});

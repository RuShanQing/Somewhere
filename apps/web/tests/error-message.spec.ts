import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/shared/api/client';
import { toFriendlyAuthMessage } from '../src/shared/api/error-message';

describe('认证错误文案', () => {
  it('凭据错误不区分账号是否存在', () => {
    expect(toFriendlyAuthMessage(new ApiError('AUTH_INVALID_CREDENTIALS', 401, '邮箱或密码不正确'))).toBe(
      '邮箱或密码不正确。',
    );
  });

  it('重复注册提示不指认邮箱是否已存在', () => {
    const message = toFriendlyAuthMessage(new ApiError('REGISTRATION_CONFLICT', 409, 'conflict'));
    expect(message).toContain('无法完成注册');
    expect(message).not.toContain('邮箱已');
  });

  it('校验错误只展示字段名，不回显输入值', () => {
    const message = toFriendlyAuthMessage(
      new ApiError('VALIDATION_ERROR', 422, 'invalid', 'req_1', ['password:length', 'email:isEmail']),
    );
    expect(message).toContain('密码');
    expect(message).toContain('邮箱');
    expect(message).not.toContain('length');
  });

  it('限流与服务不可用有独立提示', () => {
    expect(toFriendlyAuthMessage(new ApiError('RATE_LIMITED', 429, 'too many'))).toContain('尝试次数过多');
    expect(toFriendlyAuthMessage(new ApiError('SERVICE_UNAVAILABLE', 503, 'down'))).toContain('服务暂时不可用');
  });

  it('非 API 错误统一提示网络问题', () => {
    expect(toFriendlyAuthMessage(new Error('boom'))).toContain('网络');
  });

  it('DRAFT_ESCROWED 与 firstLetterBody 校验均有清晰中文提示', () => {
    expect(toFriendlyAuthMessage(new ApiError('DRAFT_ESCROWED', 409, 'escrowed'))).toContain('托管');
    const msg = toFriendlyAuthMessage(
      new ApiError('VALIDATION_ERROR', 422, 'invalid', 'req_2', ['firstLetterBody:blank']),
    );
    expect(msg).toContain('首封明信片正文');
  });

  it('U-04 RECIPIENT_UNAVAILABLE 是中性不可达提示，不暴露封锁或接信状态', () => {
    const message = toFriendlyAuthMessage(
      new ApiError('RECIPIENT_UNAVAILABLE', 409, '当前暂时无法向这位收件人寄出明信片'),
    );
    expect(message).toBe('当前暂时无法向这位收件人寄出明信片。');
    expect(message).not.toContain('封锁');
    expect(message).not.toContain('休息');
  });
});

import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/shared/api/client';
import { toFriendlyMediaUploadMessage } from '../src/features/memories/messages';

describe('媒体上传错误文案', () => {
  it('413 提示换更小的文件，不回显内部限制或路径', () => {
    const message = toFriendlyMediaUploadMessage(
      new ApiError('PAYLOAD_TOO_LARGE', 413, '上传内容超过大小限制'),
    );
    expect(message).toContain('太大');
    expect(message).not.toContain('MEDIA_MAX');
    expect(message).not.toContain('413');
    expect(message).not.toContain('字节');
  });

  it('429 区分「正在处理其它上传」而不是暴露并发闸门', () => {
    const message = toFriendlyMediaUploadMessage(
      new ApiError('RATE_LIMITED', 429, '已有上传正在处理，请稍后再试'),
    );
    expect(message).toContain('稍后再试');
    expect(message).not.toContain('并发');
  });

  it('会话过期与未知错误都有安全兜底', () => {
    expect(
      toFriendlyMediaUploadMessage(new ApiError('AUTH_REQUIRED', 401, 'need login')),
    ).toContain('登录');
    expect(toFriendlyMediaUploadMessage(new Error('network boom'))).not.toContain('boom');
  });
});

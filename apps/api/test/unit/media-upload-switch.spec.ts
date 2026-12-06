import { describe, expect, it } from 'vitest';
import { readMediaReadinessConfig } from '../../src/common/media-readiness';
import { loadConfig } from '../../src/config/app-config';
import { AppError } from '../../src/common/errors/app-error';

const BASE_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://example.invalid/somewhere_test',
};

describe('RELEASE-01 · 上传硬闸门与媒体目录安全配置', () => {
  it('缺省 fail-closed：未配置 MEDIA_UPLOAD_ENABLED 时上传关闭', () => {
    expect(readMediaReadinessConfig({}).uploadEnabled).toBe(false);
    expect(loadConfig(BASE_ENV).mediaUploadEnabled).toBe(false);
  });

  it('只有显式 true 才开启，且大小写不敏感', () => {
    expect(readMediaReadinessConfig({ MEDIA_UPLOAD_ENABLED: 'true' }).uploadEnabled).toBe(true);
    expect(loadConfig({ ...BASE_ENV, MEDIA_UPLOAD_ENABLED: 'TRUE' }).mediaUploadEnabled).toBe(true);
  });

  it('非法取值按关闭处理，不静默打开', () => {
    for (const value of ['yes', '1', 'on', 'enabled', '']) {
      expect(loadConfig({ ...BASE_ENV, MEDIA_UPLOAD_ENABLED: value }).mediaUploadEnabled).toBe(
        false,
      );
    }
  });

  it('生产环境未显式配置 MEDIA_STORAGE_DIR 时拒绝启动', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://example.invalid/somewhere',
      }),
    ).toThrow(/MEDIA_STORAGE_DIR/);
  });

  it('生产环境显式配置媒体目录后可启动，且不会回落系统临时目录', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://example.invalid/somewhere',
      MEDIA_STORAGE_DIR: '/var/lib/somewhere/media',
      USER_JWT_SECRET: 'fictional-production-user-secret-0123456789',
      ADMIN_JWT_SECRET: 'fictional-production-admin-secret-0123456789',
    });
    expect(config.mediaStorageDir).toBe('/var/lib/somewhere/media');
  });

  it('关闭上传使用独立错误码与 403，便于前端与运维识别', () => {
    const error = AppError.mediaUploadDisabled();
    expect(error.status).toBe(403);
    expect(error.code).toBe('MEDIA_UPLOAD_DISABLED');
  });
});

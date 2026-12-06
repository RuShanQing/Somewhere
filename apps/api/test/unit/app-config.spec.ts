import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/app-config';

const BASE_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://example.invalid/somewhere_test',
};

const PROD_ENV = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://example.invalid/somewhere',
  MEDIA_STORAGE_DIR: '/var/lib/somewhere/media',
};

describe('ROLES-P0-02 · 双认证域 Secret 配置', () => {
  it('开发/测试缺省回落为两个不同的本地专用 Secret', () => {
    const config = loadConfig(BASE_ENV);
    expect(config.userJwtSecret).toContain('user_jwt_secret');
    expect(config.adminJwtSecret).toContain('admin_jwt_secret');
    expect(config.userJwtSecret).not.toBe(config.adminJwtSecret);
  });

  it('显式配置时按域读取，且 Cookie 名固定为 user_token / admin_token', () => {
    const config = loadConfig({
      ...BASE_ENV,
      USER_JWT_SECRET: 'fictional-user-secret',
      ADMIN_JWT_SECRET: 'fictional-admin-secret',
    });
    expect(config.userJwtSecret).toBe('fictional-user-secret');
    expect(config.adminJwtSecret).toBe('fictional-admin-secret');
    expect(config.userCookieName).toBe('user_token');
    expect(config.adminCookieName).toBe('admin_token');
  });

  it('两个 Secret 相同（含显式配置）时拒绝启动', () => {
    expect(() =>
      loadConfig({
        ...BASE_ENV,
        USER_JWT_SECRET: 'same-fictional-secret',
        ADMIN_JWT_SECRET: 'same-fictional-secret',
      }),
    ).toThrow(/必须不同/);
  });

  it('生产环境必须显式配置两个 Secret，且长度不少于 32 字符', () => {
    expect(() => loadConfig(PROD_ENV)).toThrow(/USER_JWT_SECRET/);
    expect(() =>
      loadConfig({
        ...PROD_ENV,
        USER_JWT_SECRET: 'short',
        ADMIN_JWT_SECRET: 'fictional-production-admin-secret-0123456789',
      }),
    ).toThrow(/USER_JWT_SECRET/);
    expect(() =>
      loadConfig({
        ...PROD_ENV,
        USER_JWT_SECRET: 'fictional-production-user-secret-0123456789',
      }),
    ).toThrow(/ADMIN_JWT_SECRET/);
  });
});
describe('PASS3-04A · 受限通知随机延迟窗口配置', () => {
  it('缺省最小 30 分钟、最大 6 小时', () => {
    const config = loadConfig(BASE_ENV);
    expect(config.postcardRestrictedNoticeMinDelayMs).toBe(30 * 60 * 1000);
    expect(config.postcardRestrictedNoticeMaxDelayMs).toBe(6 * 60 * 60 * 1000);
  });

  it('环境变量可覆盖，允许 0/0 立即释放（测试专用）', () => {
    const config = loadConfig({
      ...BASE_ENV,
      POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS: '0',
      POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS: '0',
    });
    expect(config.postcardRestrictedNoticeMinDelayMs).toBe(0);
    expect(config.postcardRestrictedNoticeMaxDelayMs).toBe(0);
  });

  it('负数或 max < min 拒绝启动', () => {
    expect(() =>
      loadConfig({ ...BASE_ENV, POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS: '-1' }),
    ).toThrow(/非负整数/);
    expect(() =>
      loadConfig({
        ...BASE_ENV,
        POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS: '60000',
        POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS: '1000',
      }),
    ).toThrow(/必须不小于/);
  });
});

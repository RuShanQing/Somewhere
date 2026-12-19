import { defineConfig } from '@playwright/test';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { TASK_ID } from './task';

const root = resolve(__dirname, '../..');
const apiRoot = resolve(root, 'apps/api');
const artifacts = resolve(root, 'artifacts/verification', TASK_ID);

loadDotenv({ path: resolve(apiRoot, '.env') });

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error('E2E 需要 TEST_DATABASE_URL（apps/api/.env），并指向隔离测试库');
}

// 端口可用环境变量override：本机开发进程占用默认端口时，验收走备用端口（UI-TW-01）。
const API_PORT = Number(process.env.E2E_API_PORT ?? 4301);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5273);
const apiUrl = `http://127.0.0.1:${API_PORT}`;
const webUrl = `http://127.0.0.1:${WEB_PORT}`;
process.env.E2E_API_URL = apiUrl;
const runStamp = new Date().toISOString().replace(/[:.]/g, '-');
// 固定虚构邮箱：每次 E2E 启动前都会迁移并清空测试库，避免配置在多个进程里生成不同时间戳。
const demoRecipientEmail = 'postcard.recipient.e2e@example.test';
process.env.E2E_DEMO_RECIPIENT_EMAIL = demoRecipientEmail;
process.env.E2E_TEST_DATABASE_URL = testDatabaseUrl;

export default defineConfig({
  testDir: __dirname,
  testMatch: /.*\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // 每次运行使用独立目录，避免历史失败附件累积后触发本机批量删除保护
  outputDir: resolve(artifacts, 'test-results', runStamp),
  reporter: [
    ['list'],
    ['html', { outputFolder: resolve(artifacts, 'playwright-report'), open: 'never' }],
  ],
  use: {
    baseURL: webUrl,
    // 默认本机 Chrome；Linux CI 可设 PLAYWRIGHT_CHANNEL=none 使用 Playwright 自带 Chromium。
    ...(process.env.PLAYWRIGHT_CHANNEL === 'none'
      ? {}
      : { channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' }),
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // 视觉基线单独成组：`pnpm test:e2e` 只跑 default，`pnpm test:visual` 只跑 visual。
  projects: [
    { name: 'default', testIgnore: /visual\.spec\.ts/ },
    { name: 'visual', testMatch: /visual\.spec\.ts/ },
  ],
  webServer: [
    {
      command: 'node scripts/prepare-test-db.mjs && node scripts/reset-test-db.mjs && node dist/main.js',
      cwd: apiRoot,
      url: `${apiUrl}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 90_000,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(API_PORT),
        DATABASE_URL: testDatabaseUrl,
        TEST_DATABASE_URL: testDatabaseUrl,
        WEB_ORIGINS: `${webUrl},http://localhost:${WEB_PORT}`,
        SESSION_TTL_HOURS: '168',
        AUTH_REGISTER_MAX_PER_IP: '1000',
        AUTH_LOGIN_MAX_PER_IP: '1000',
        AUTH_LOGIN_MAX_PER_IDENTITY: '1000',
        POSTCARD_DEMO_RECIPIENT_EMAILS: demoRecipientEmail,
        POSTCARD_MAX_SENDS_PER_DAY: '10',
        // PASS3-04A：E2E 把受限通知延迟窗口设为 0/0（立即释放）；
        // 随机延迟行为由 API 集成测试用独立配置应用验证。
        POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS: '0',
        POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS: '0',
        // RELEASE-01：上传闸门缺省关闭，E2E 必须显式开启才能覆盖真实上传链路。
        MEDIA_UPLOAD_ENABLED: 'true',
        STORY_MAX_SUBMISSIONS_PER_WINDOW: '3',
        STORY_SUBMISSION_WINDOW_DAYS: '7',
        // ROLES-P0-09：E2E 固定 700 天整理期，使「退 1 年 → GRACE、退 3 年 → LOCKED」
        // 在任意运行日期都成立；确认合册只允许 GRACE（U-16）。
        NOTEBOOK_VOLUME_GRACE_DAYS: '700',
      },
    },
    {
      command: `pnpm --filter @somewhere/web dev --host 127.0.0.1 --port ${WEB_PORT}`,
      cwd: root,
      url: webUrl,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        VITE_API_PROXY_TARGET: apiUrl,
      },
    },
  ],
});

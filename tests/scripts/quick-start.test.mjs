import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertSafeLocalDevEnv,
  buildRuntimeEnv,
  ensureEnvFiles,
  formatSummary,
  isNodeVersionSupported,
  parseArgs,
  parseEnvFile,
} from '../../scripts/quick-start.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const scriptPath = join(root, 'scripts/quick-start.mjs');

describe('quick-start: parseArgs', () => {
  it('使用默认选项解析空参数', () => {
    const parsed = parseArgs([]);
    assert.deepEqual(parsed, {
      help: false,
      checkOnly: false,
      noInstall: false,
      noDb: false,
      noSeed: false,
      noWorker: false,
      open: false,
      apiPort: null,
      webPort: null,
    });
  });

  it('正确解析开关与端口参数（空格与等号两种写法）', () => {
    const parsed = parseArgs([
      '--check-only',
      '--no-install',
      '--no-db',
      '--no-seed',
      '--no-worker',
      '--open',
      '--api-port',
      '4319',
      '--web-port=5291',
    ]);
    assert.deepEqual(parsed, {
      help: false,
      checkOnly: true,
      noInstall: true,
      noDb: true,
      noSeed: true,
      noWorker: true,
      open: true,
      apiPort: 4319,
      webPort: 5291,
    });
  });

  it('支持 -h、--help 与 pnpm 透传的 -- 分隔符', () => {
    assert.equal(parseArgs(['-h']).help, true);
    assert.equal(parseArgs(['--help']).help, true);
    assert.equal(parseArgs(['--', '--check-only']).checkOnly, true);
  });

  it('拒绝未知参数、非法端口与前后端端口冲突', () => {
    assert.throws(() => parseArgs(['--unknown-flag']), /未知参数/);
    assert.throws(() => parseArgs(['--api-port']), /端口/);
    assert.throws(() => parseArgs(['--api-port', '0']), /端口/);
    assert.throws(() => parseArgs(['--web-port=70000']), /端口/);
    assert.throws(() => parseArgs(['--web-port', 'abc']), /端口/);
    assert.throws(() => parseArgs(['--api-port', '5000', '--web-port', '5000']), /不能相同/);
  });
});

describe('quick-start: parseEnvFile', () => {
  it('零依赖解析注释、引号、export 与行内注释', () => {
    const parsed = parseEnvFile(`
      # comment
      PORT=4301
      export NODE_ENV=development
      QUOTED="http://localhost:5273,http://127.0.0.1:5273"
      SINGLE='hello world'
      INLINE=value # trailing comment
      HASH_IN_URL=postgresql://u:p@localhost:5432/db?schema=public
    `);
    assert.deepEqual(parsed, {
      PORT: '4301',
      NODE_ENV: 'development',
      QUOTED: 'http://localhost:5273,http://127.0.0.1:5273',
      SINGLE: 'hello world',
      INLINE: 'value',
      HASH_IN_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    });
  });
});

describe('quick-start: isNodeVersionSupported', () => {
  it('严格校验 Node >= 22.12.0', () => {
    assert.equal(isNodeVersionSupported('v22.12.0'), true);
    assert.equal(isNodeVersionSupported('22.13.1'), true);
    assert.equal(isNodeVersionSupported('v24.20.0'), true);
    assert.equal(isNodeVersionSupported('v22.11.9'), false);
    assert.equal(isNodeVersionSupported('v20.18.0'), false);
    assert.equal(isNodeVersionSupported('invalid'), false);
  });
});

describe('quick-start: assertSafeLocalDevEnv', () => {
  it('接受本机开发 DATABASE_URL 且不暴露密码', () => {
    const info = assertSafeLocalDevEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://somewhere:super_secret_pw@localhost:5432/somewhere_dev?schema=public',
    });
    assert.deepEqual(info, {
      host: 'localhost',
      port: 5432,
      databaseName: 'somewhere_dev',
      username: 'somewhere',
    });
    assert.equal(JSON.stringify(info).includes('super_secret_pw'), false);
  });

  it('支持 127.0.0.1 与自定义本机端口', () => {
    const info = assertSafeLocalDevEnv({
      DATABASE_URL: 'postgres://dev:pw@127.0.0.1:5433/somewhere_local',
    });
    assert.equal(info.host, '127.0.0.1');
    assert.equal(info.port, 5433);
    assert.equal(info.databaseName, 'somewhere_local');
  });

  it('拒绝生产环境、远端数据库、含 prod 的库名或缺失配置', () => {
    assert.throws(
      () =>
        assertSafeLocalDevEnv({
          NODE_ENV: 'production',
          DATABASE_URL: 'postgresql://somewhere:pw@localhost:5432/somewhere_dev',
        }),
      /production/,
    );
    assert.throws(() => assertSafeLocalDevEnv({ NODE_ENV: 'development' }), /DATABASE_URL/);
    assert.throws(
      () =>
        assertSafeLocalDevEnv({
          DATABASE_URL: 'postgresql://somewhere:pw@db.example.com:5432/somewhere_dev',
        }),
      /本机/,
    );
    assert.throws(
      () =>
        assertSafeLocalDevEnv({
          DATABASE_URL: 'postgresql://somewhere:pw@localhost:5432/somewhere_prod',
        }),
      /生产/,
    );
    assert.throws(
      () =>
        assertSafeLocalDevEnv({
          DATABASE_URL: 'mysql://somewhere:pw@localhost:3306/somewhere_dev',
        }),
      /PostgreSQL/,
    );
  });
});

describe('quick-start: ensureEnvFiles', () => {
  it('缺失时从示例模板复制，且不覆盖已有环境文件', () => {
    const dir = mkdtempSync(join(tmpdir(), 'somewhere-quickstart-'));
    try {
      mkdirSync(join(dir, 'apps/api'), { recursive: true });
      mkdirSync(join(dir, 'apps/web'), { recursive: true });
      writeFileSync(join(dir, 'apps/api/.env.example'), 'PORT=4301\nDATABASE_URL=postgresql://a:b@localhost:5432/d\n');
      writeFileSync(join(dir, 'apps/web/.env.example'), 'VITE_API_PROXY_TARGET=http://localhost:4301\n');

      const checkResult = ensureEnvFiles(dir, { checkOnly: true });
      assert.deepEqual(checkResult.created, []);
      assert.equal(checkResult.missing.length, 2);

      const createdResult = ensureEnvFiles(dir, { checkOnly: false });
      assert.equal(createdResult.created.length, 2);
      assert.equal(createdResult.missing.length, 0);

      writeFileSync(join(dir, 'apps/api/.env'), 'PORT=4999\n');
      const secondRun = ensureEnvFiles(dir, { checkOnly: false });
      assert.deepEqual(secondRun.created, []);
      assert.equal(readFileSync(join(dir, 'apps/api/.env'), 'utf8'), 'PORT=4999\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('quick-start: buildRuntimeEnv & formatSummary', () => {
  it('覆盖端口时自动保持 WEB_ORIGINS 与 VITE_API_PROXY_TARGET 一致', () => {
    const runtime = buildRuntimeEnv({
      baseEnv: { PATH: '/usr/bin' },
      apiEnv: { WEB_ORIGINS: 'http://localhost:5273,http://127.0.0.1:5273' },
      apiPort: 4319,
      webPort: 5291,
    });
    assert.equal(runtime.api.PORT, '4319');
    assert.equal(runtime.web.VITE_API_PROXY_TARGET, 'http://localhost:4319');
    assert.ok(runtime.api.WEB_ORIGINS.includes('http://localhost:5291'));
    assert.ok(runtime.api.WEB_ORIGINS.includes('http://127.0.0.1:5291'));
    assert.ok(runtime.api.WEB_ORIGINS.includes('http://localhost:5273'));
  });

  it('就绪摘要包含访问地址且绝不输出明文密码', () => {
    const summary = formatSummary({
      apiPort: 4301,
      webPort: 5273,
      workerEnabled: true,
      pollIntervalMs: 60000,
      seedEmail: 'demo@example.test',
      mediaUploadEnabled: false,
    });
    assert.ok(summary.includes('http://localhost:5273'));
    assert.ok(summary.includes('http://localhost:4301/api/v1/health'));
    assert.ok(summary.includes('http://localhost:4301/api/docs'));
    assert.ok(summary.includes('demo@example.test'));
    assert.equal(summary.includes('demo-somewhere-2026'), false);
  });
});

describe('quick-start: CLI 行为', () => {
  it('--help 输出使用说明并以 0 退出', () => {
    const result = spawnSync(process.execPath, [scriptPath, '--help'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0);
    assert.ok(result.stdout.includes('pnpm dev:quick'));
    assert.ok(result.stdout.includes('--check-only'));
    assert.ok(result.stdout.includes('--no-worker'));
  });

  it('未知参数以非 0 退出并给出错误提示', () => {
    const result = spawnSync(process.execPath, [scriptPath, '--definitely-invalid'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes('未知参数'));
  });
});

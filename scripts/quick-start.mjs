#!/usr/bin/env node
/**
 * Somewhere · 本地开发一键快速启动脚本。
 *
 * 覆盖：环境检查 → .env 模板初始化 → 依赖安装 → 本机 PostgreSQL / 迁移 / 种子 →
 * 并行启动 API、Web 与投递 Worker → 健康检查就绪提示 → Ctrl+C 全进程树清理。
 *
 * 仅限本地开发使用：显式拒绝 NODE_ENV=production、远端数据库或库名含 prod 的连接，
 * 且绝不输出明文密码或数据库凭据。
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, realpathSync } from 'node:fs';
import net from 'node:net';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_NODE_VERSION = [22, 12, 0];
const DEFAULT_API_PORT = 4301;
const DEFAULT_WEB_PORT = 5273;
const SHUTDOWN_GRACE_MS = 5_000;

const USAGE_TEXT = `Somewhere 本地快速启动脚本（仅限本地开发）

用法：
  pnpm dev:quick [选项]
  ./scripts/quick-start.mjs [选项]

选项：
  -h, --help            显示此帮助信息
  --check-only          仅检查环境、配置文件、数据库与端口，不修改文件也不启动服务
  --no-install          跳过缺失 node_modules 时的自动 pnpm install
  --no-db               跳过数据库建库、迁移与种子（仍检查 PostgreSQL 连通性）
  --no-seed             执行建库与迁移，但跳过 pnpm db:seed
  --no-worker           仅启动 API 与 Web，不启动投递 Worker
  --open                服务就绪后自动在浏览器打开前端地址
  --api-port <port>     覆盖 API 端口（默认读取 apps/api/.env 的 PORT 或 4301）
  --web-port <port>     覆盖 Web 端口（默认 5273）

说明：
  - 缺失 apps/api/.env 或 apps/web/.env.local 时自动从 .env.example 复制，不覆盖已有文件。
  - 仅允许连接本机非生产 PostgreSQL（localhost / 127.0.0.1 / ::1）。
  - 退出请按 Ctrl+C，脚本会回收 API、Web 与 Worker 全部子进程。
`;

function parsePositivePort(raw, label = '端口') {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) {
    throw new Error(`${label}必须是 1–65535 之间的整数，收到：${String(raw)}`);
  }
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${label}超出合法范围（1–65535）：${raw}`);
  }
  return value;
}

export function parseArgs(argv) {
  const options = {
    help: false,
    checkOnly: false,
    noInstall: false,
    noDb: false,
    noSeed: false,
    noWorker: false,
    open: false,
    apiPort: null,
    webPort: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--') {
      continue;
    }
    if (arg === '-h' || arg === '--help') {
      options.help = true;
    } else if (arg === '--check-only') {
      options.checkOnly = true;
    } else if (arg === '--no-install') {
      options.noInstall = true;
    } else if (arg === '--no-db') {
      options.noDb = true;
    } else if (arg === '--no-seed') {
      options.noSeed = true;
    } else if (arg === '--no-worker') {
      options.noWorker = true;
    } else if (arg === '--open') {
      options.open = true;
    } else if (arg === '--api-port') {
      const next = argv[index + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('--api-port 缺少端口号参数');
      }
      options.apiPort = parsePositivePort(next, 'API 端口');
      index += 1;
    } else if (arg.startsWith('--api-port=')) {
      options.apiPort = parsePositivePort(arg.slice('--api-port='.length), 'API 端口');
    } else if (arg === '--web-port') {
      const next = argv[index + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('--web-port 缺少端口号参数');
      }
      options.webPort = parsePositivePort(next, 'Web 端口');
      index += 1;
    } else if (arg.startsWith('--web-port=')) {
      options.webPort = parsePositivePort(arg.slice('--web-port='.length), 'Web 端口');
    } else {
      throw new Error(`未知参数：${arg}（运行 --help 查看可用选项）`);
    }
  }

  if (options.apiPort !== null && options.webPort !== null && options.apiPort === options.webPort) {
    throw new Error(`API 端口与 Web 端口不能相同（均为 ${options.apiPort}）`);
  }

  return options;
}

export function isNodeVersionSupported(versionString, minVersion = MIN_NODE_VERSION) {
  const match = String(versionString).trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!match) {
    return false;
  }
  const current = [Number(match[1]), Number(match[2]), Number(match[3])];
  for (let index = 0; index < 3; index += 1) {
    if (current[index] > minVersion[index]) {
      return true;
    }
    if (current[index] < minVersion[index]) {
      return false;
    }
  }
  return true;
}

/**
 * 零第三方依赖解析 .env 文件，确保在尚未执行 pnpm install 的干净仓库中也可运行。
 */
export function parseEnvFile(content) {
  const result = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const line = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else {
      const commentIndex = value.indexOf(' #');
      if (commentIndex !== -1) {
        value = value.slice(0, commentIndex).trim();
      }
    }
    result[key] = value;
  }
  return result;
}

export function assertSafeLocalDevEnv(envMap) {
  const nodeEnv = (envMap.NODE_ENV ?? 'development').trim().toLowerCase();
  if (nodeEnv === 'production') {
    throw new Error('拒绝在 NODE_ENV=production 下执行本地快速启动脚本');
  }

  const databaseUrl = (envMap.DATABASE_URL ?? '').trim();
  if (!databaseUrl) {
    throw new Error('apps/api/.env 缺少 DATABASE_URL，请参考 apps/api/.env.example');
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL 格式无效，请检查 apps/api/.env');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(`DATABASE_URL 必须为 PostgreSQL 连接串，当前协议：${parsed.protocol}`);
  }

  const host = parsed.hostname.toLowerCase();
  const allowedHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  if (!allowedHosts.has(host)) {
    throw new Error(`快速启动仅允许连接本机 PostgreSQL，当前主机为 ${parsed.hostname}`);
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!databaseName) {
    throw new Error('DATABASE_URL 缺少数据库名');
  }
  if (databaseName.toLowerCase().includes('prod')) {
    throw new Error(`拒绝操作疑似生产数据库：${databaseName}`);
  }

  const port = parsed.port ? parsePositivePort(parsed.port, '数据库端口') : 5432;
  return {
    host: host === '[::1]' ? '::1' : host,
    port,
    databaseName,
    username: decodeURIComponent(parsed.username || ''),
  };
}

export function ensureEnvFiles(rootDir, { checkOnly = false } = {}) {
  const pairs = [
    {
      target: join(rootDir, 'apps/api/.env'),
      template: join(rootDir, 'apps/api/.env.example'),
      label: 'apps/api/.env',
    },
    {
      target: join(rootDir, 'apps/web/.env.local'),
      template: join(rootDir, 'apps/web/.env.example'),
      label: 'apps/web/.env.local',
    },
  ];

  const created = [];
  const existing = [];
  const missing = [];

  for (const pair of pairs) {
    if (existsSync(pair.target)) {
      existing.push(pair.label);
      continue;
    }
    if (!existsSync(pair.template)) {
      throw new Error(`缺少环境示例模板：${pair.template}`);
    }
    if (checkOnly) {
      missing.push(pair.label);
    } else {
      copyFileSync(pair.template, pair.target);
      created.push(pair.label);
    }
  }

  return { created, existing, missing };
}

export function buildRuntimeEnv({ baseEnv, apiEnv, apiPort, webPort }) {
  const rawOrigins = apiEnv.WEB_ORIGINS ?? 'http://localhost:5273,http://127.0.0.1:5273';
  const origins = new Set(
    rawOrigins
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );
  origins.add(`http://localhost:${webPort}`);
  origins.add(`http://127.0.0.1:${webPort}`);

  const sharedBase = { ...baseEnv };
  return {
    api: {
      ...sharedBase,
      PORT: String(apiPort),
      WEB_ORIGINS: Array.from(origins).join(','),
    },
    web: {
      ...sharedBase,
      VITE_API_PROXY_TARGET: `http://localhost:${apiPort}`,
    },
  };
}

export function formatSummary({
  apiPort,
  webPort,
  workerEnabled,
  pollIntervalMs,
  seedEmail,
  mediaUploadEnabled,
}) {
  const lines = [
    '',
    '============================================================',
    'Somewhere 本地开发环境已就绪',
    `  Web 前端：     http://localhost:${webPort}`,
    `  API 健康检查： http://localhost:${apiPort}/api/v1/health`,
    `  Swagger 文档： http://localhost:${apiPort}/api/docs`,
    workerEnabled
      ? `  投递 Worker：  运行中（轮询间隔 ${pollIntervalMs} ms）`
      : '  投递 Worker：  已跳过（--no-worker）',
  ];

  if (seedEmail) {
    lines.push(`  演示账号：     ${seedEmail}（密码见本地 apps/api/.env）`);
  }

  lines.push(
    mediaUploadEnabled
      ? '  本地媒体上传： 已开启（MEDIA_UPLOAD_ENABLED=true）'
      : '  本地媒体上传： 默认关闭（如需启用请在 apps/api/.env 设置 MEDIA_UPLOAD_ENABLED=true）',
    '按 Ctrl+C 停止全部服务',
    '============================================================',
    '',
  );

  return lines.join('\n');
}

function log(message) {
  process.stdout.write(`[quick-start] ${message}\n`);
}

function warn(message) {
  process.stderr.write(`[quick-start] WARN: ${message}\n`);
}

function fail(message) {
  process.stderr.write(`[quick-start] ERROR: ${message}\n`);
}

function commandExists(command, env = process.env) {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  const result = spawnSync(checker, [command], { env, stdio: 'ignore' });
  return result.status === 0;
}

function augmentPostgresPath(baseEnv) {
  if (commandExists('psql', baseEnv)) {
    return baseEnv;
  }
  const candidates = [
    '/opt/homebrew/opt/postgresql@17/bin',
    '/usr/local/opt/postgresql@17/bin',
    '/opt/homebrew/opt/postgresql/bin',
    '/usr/local/opt/postgresql/bin',
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, 'psql'))) {
      return {
        ...baseEnv,
        PATH: `${dir}${delimiter}${baseEnv.PATH ?? ''}`,
      };
    }
  }
  return baseEnv;
}

function checkTcpHostPort(host, port, timeoutMs = 500) {
  return new Promise((resolveProbe) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (open) => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      resolveProbe(open);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function isTcpReachable(host, port) {
  if (host === 'localhost') {
    const [ipv4, ipv6] = await Promise.all([
      checkTcpHostPort('127.0.0.1', port),
      checkTcpHostPort('::1', port),
    ]);
    return ipv4 || ipv6;
  }
  return checkTcpHostPort(host, port);
}

function sleep(ms) {
  return new Promise((resolveTimer) => setTimeout(resolveTimer, ms));
}

function runSyncStep(label, command, args, { cwd, env }) {
  log(`▶ ${label}`);
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) {
    throw new Error(`${label} 执行失败：${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} 失败（exit ${result.status ?? 1}）`);
  }
}

function detectHomebrewPostgresFormula() {
  if (process.platform !== 'darwin') {
    return null;
  }
  const formulas = ['postgresql@17', 'postgresql'];
  const prefixes = ['/opt/homebrew/opt', '/usr/local/opt'];
  for (const formula of formulas) {
    for (const prefix of prefixes) {
      if (existsSync(join(prefix, formula))) {
        return formula;
      }
    }
  }
  return null;
}

async function ensurePostgresRunning(dbInfo, { checkOnly, noDb, env }) {
  if (await isTcpReachable(dbInfo.host, dbInfo.port)) {
    log(`PostgreSQL 已就绪（${dbInfo.host}:${dbInfo.port} / ${dbInfo.databaseName}）`);
    return true;
  }

  const formula = detectHomebrewPostgresFormula();
  const startHint =
    process.platform === 'darwin'
      ? `brew services start ${formula ?? 'postgresql@17'}`
      : 'sudo systemctl start postgresql';

  if (checkOnly || noDb) {
    fail(`PostgreSQL 未在 ${dbInfo.host}:${dbInfo.port} 响应；请先启动数据库（例如：${startHint}）`);
    return false;
  }

  if (formula && dbInfo.port === 5432 && commandExists('brew', env)) {
    log(`本机 PostgreSQL 未运行，尝试启动 Homebrew 服务 ${formula} ...`);
    const started = spawnSync('brew', ['services', 'start', formula], {
      env,
      stdio: 'inherit',
    });
    if (started.status === 0) {
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if (await isTcpReachable(dbInfo.host, dbInfo.port)) {
          log(`PostgreSQL 已启动（${dbInfo.host}:${dbInfo.port}）`);
          return true;
        }
        await sleep(500);
      }
    }
  }

  fail(
    `PostgreSQL 未在 ${dbInfo.host}:${dbInfo.port} 响应。请先启动本机 PostgreSQL 17（例如：${startHint}）后重试。`,
  );
  return false;
}

function attachPrefixedStream(stream, prefix, target, onLine) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let newlineIndex = buffer.indexOf('\n');
    while (newlineIndex !== -1) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      target.write(`${prefix} ${line}\n`);
      if (onLine) {
        onLine(line);
      }
      newlineIndex = buffer.indexOf('\n');
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      target.write(`${prefix} ${buffer}\n`);
      if (onLine) {
        onLine(buffer);
      }
      buffer = '';
    }
  });
}

function signalProcessGroup(child, signal) {
  if (!child || child.exitCode !== null || child.signalCode !== null || !child.pid) {
    return;
  }
  try {
    if (process.platform !== 'win32') {
      process.kill(-child.pid, signal);
    } else {
      child.kill(signal);
    }
  } catch {
    // 进程已结束
  }
}

async function waitForHttpReady(name, urls, { timeoutMs, isExited }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (isExited()) {
      throw new Error(`${name} 在就绪前提前退出`);
    }
    for (const url of urls) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2_000);
        const response = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (response.ok) {
          return;
        }
      } catch {
        // 服务仍在启动中
      }
    }
    await sleep(500);
  }
  throw new Error(`${name} 未在 ${Math.round(timeoutMs / 1000)} 秒内就绪（${urls[0]}）`);
}

function openBrowser(url) {
  const opener =
    process.platform === 'darwin'
      ? { cmd: 'open', args: [url] }
      : process.platform === 'win32'
        ? { cmd: 'cmd', args: ['/c', 'start', '', url] }
        : { cmd: 'xdg-open', args: [url] };
  try {
    const child = spawn(opener.cmd, opener.args, { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {
    warn(`无法自动打开浏览器，请手动访问 ${url}`);
  }
}

async function main() {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const apiDir = join(rootDir, 'apps/api');

  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  if (options.help) {
    process.stdout.write(USAGE_TEXT);
    return;
  }

  // 1. 工具链检查
  if (!isNodeVersionSupported(process.versions.node)) {
    fail(`需要 Node >= 22.12.0，当前版本为 ${process.versions.node}`);
    process.exit(1);
  }

  const baseEnv = augmentPostgresPath(process.env);
  if (!commandExists('pnpm', baseEnv)) {
    fail('未找到 pnpm（项目要求 pnpm 12.15.0）。请先启用 corepack 或安装 pnpm。');
    process.exit(1);
  }
  const pnpmVersion = spawnSync('pnpm', ['-v'], { env: baseEnv, encoding: 'utf8' }).stdout?.trim();
  log(`环境检查：Node ${process.versions.node} / pnpm ${pnpmVersion || 'unknown'}`);

  // 2. 环境文件初始化（幂等，绝不覆盖已有文件）
  const envFileStatus = ensureEnvFiles(rootDir, { checkOnly: options.checkOnly });
  for (const created of envFileStatus.created) {
    log(`已从示例模板生成 ${created}`);
  }

  const apiEnvPath = join(rootDir, 'apps/api/.env');
  const apiEnvTemplatePath = join(rootDir, 'apps/api/.env.example');
  const parsedApiEnv = existsSync(apiEnvPath)
    ? parseEnvFile(readFileSync(apiEnvPath, 'utf8'))
    : parseEnvFile(readFileSync(apiEnvTemplatePath, 'utf8'));

  if (options.checkOnly && envFileStatus.missing.length > 0) {
    warn(`缺少本地环境文件：${envFileStatus.missing.join('、')}（直接运行 pnpm dev:quick 会自动从模板复制）`);
  }

  // 3. 安全校验与端口解析
  let dbInfo;
  try {
    dbInfo = assertSafeLocalDevEnv({
      ...parsedApiEnv,
      NODE_ENV: process.env.NODE_ENV ?? parsedApiEnv.NODE_ENV,
      DATABASE_URL: process.env.DATABASE_URL ?? parsedApiEnv.DATABASE_URL,
    });
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const apiPort =
    options.apiPort ?? (parsedApiEnv.PORT ? parsePositivePort(parsedApiEnv.PORT, 'apps/api/.env PORT') : DEFAULT_API_PORT);
  const webPort = options.webPort ?? DEFAULT_WEB_PORT;
  if (apiPort === webPort) {
    fail(`API 端口与 Web 端口冲突（均为 ${apiPort}），请调整 --api-port 或 --web-port`);
    process.exit(1);
  }

  const mediaUploadEnabled = (parsedApiEnv.MEDIA_UPLOAD_ENABLED ?? '').trim().toLowerCase() === 'true';
  if (mediaUploadEnabled && (!commandExists('ffmpeg', baseEnv) || !commandExists('ffprobe', baseEnv))) {
    warn('已开启 MEDIA_UPLOAD_ENABLED=true，但未在 PATH 中检测到 ffmpeg / ffprobe，媒体上传将不可用');
  }

  // 4. 依赖检查 / 安装
  const hasDependencies =
    existsSync(join(rootDir, 'node_modules')) &&
    existsSync(join(rootDir, 'apps/api/node_modules/@prisma/client')) &&
    existsSync(join(rootDir, 'apps/web/node_modules/vite'));

  let checkHasFailure = false;
  if (!hasDependencies) {
    if (options.checkOnly || options.noInstall) {
      fail('缺少依赖（node_modules 不完整），请先执行 pnpm install --frozen-lockfile');
      checkHasFailure = true;
    } else {
      runSyncStep('安装依赖（pnpm install --frozen-lockfile）', 'pnpm', ['install', '--frozen-lockfile'], {
        cwd: rootDir,
        env: baseEnv,
      });
    }
  } else {
    log('依赖检查：node_modules 已就绪');
  }

  // 5. PostgreSQL 检查与准备
  const pgReady = await ensurePostgresRunning(dbInfo, {
    checkOnly: options.checkOnly,
    noDb: options.noDb,
    env: baseEnv,
  });
  if (!pgReady) {
    checkHasFailure = true;
    if (!options.checkOnly) {
      process.exit(1);
    }
  }

  // 6. 端口占用检查
  const [apiPortBusy, webPortBusy] = await Promise.all([
    isTcpReachable('localhost', apiPort),
    isTcpReachable('localhost', webPort),
  ]);
  if (apiPortBusy) {
    fail(`API 端口 ${apiPort} 已被占用；请先停止占用进程，或使用 --api-port <端口>`);
    checkHasFailure = true;
  }
  if (webPortBusy) {
    fail(`Web 端口 ${webPort} 已被占用；请先停止占用进程，或使用 --web-port <端口>`);
    checkHasFailure = true;
  }

  if (options.checkOnly) {
    if (envFileStatus.missing.length > 0) {
      checkHasFailure = true;
    }
    if (checkHasFailure) {
      fail('环境预检未通过（--check-only）');
      process.exit(1);
    }
    log(`环境预检通过：API(${apiPort}) / Web(${webPort}) / PostgreSQL(${dbInfo.host}:${dbInfo.port}/${dbInfo.databaseName})`);
    return;
  }

  if (checkHasFailure) {
    process.exit(1);
  }

  // 7. 建库、迁移、种子（幂等）
  if (!options.noDb) {
    if (commandExists('psql', baseEnv)) {
      log('▶ 初始化本机数据库（pnpm db:setup）');
      const setupResult = spawnSync('pnpm', ['db:setup'], {
        cwd: rootDir,
        env: baseEnv,
        stdio: 'inherit',
      });
      if (setupResult.status !== 0) {
        warn('db:setup 未能自动建库（若使用 Docker 或已手工建库可忽略），继续校验数据库迁移...');
      }
    } else {
      warn('未检测到 psql，跳过 db:setup，直接执行迁移校验');
    }

    runSyncStep('应用数据库迁移（pnpm db:deploy）', 'pnpm', ['db:deploy'], {
      cwd: rootDir,
      env: baseEnv,
    });

    if (!options.noSeed) {
      runSyncStep('写入开发种子数据（pnpm db:seed）', 'pnpm', ['db:seed'], {
        cwd: rootDir,
        env: baseEnv,
      });
    } else {
      log('已跳过种子数据（--no-seed）');
    }
  } else {
    log('已跳过数据库初始化、迁移与种子（--no-db）');
  }

  // 8. 并行拉起 API、Web，并在 API 编译就绪后拉起投递 Worker
  const runtimeEnv = buildRuntimeEnv({
    baseEnv,
    apiEnv: parsedApiEnv,
    apiPort,
    webPort,
  });

  const children = new Map();
  let shutdownPromise = null;

  function shutdown(code) {
    if (shutdownPromise) {
      return shutdownPromise;
    }
    shutdownPromise = (async () => {
      log('正在停止全部本地服务...');

      for (const entry of children.values()) {
        signalProcessGroup(entry.child, 'SIGTERM');
      }

      const waitAll = Promise.all(
        Array.from(children.values()).map(
          (entry) =>
            new Promise((resolveWait) => {
              if (entry.exited) {
                resolveWait();
                return;
              }
              entry.child.once('close', () => resolveWait());
            }),
        ),
      );

      const timeout = sleep(SHUTDOWN_GRACE_MS).then(() => 'timeout');
      const outcome = await Promise.race([waitAll, timeout]);
      if (outcome === 'timeout') {
        for (const entry of children.values()) {
          signalProcessGroup(entry.child, 'SIGKILL');
        }
      }

      log('所有本地服务已停止');
      process.exit(code);
    })();
    return shutdownPromise;
  }

  process.on('SIGINT', () => {
    void shutdown(0);
  });
  process.on('SIGTERM', () => {
    void shutdown(0);
  });

  function spawnService(name, prefix, command, args, { cwd, env, onStdoutLine }) {
    const child = spawn(command, args, {
      cwd,
      env,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const entry = { name, child, exited: false, code: null };
    children.set(name, entry);

    attachPrefixedStream(child.stdout, prefix, process.stdout, onStdoutLine);
    attachPrefixedStream(child.stderr, prefix, process.stderr);

    child.on('error', (error) => {
      entry.exited = true;
      if (!shutdownPromise) {
        fail(`启动服务 ${name} 失败：${error.message}`);
        void shutdown(1);
      }
    });

    child.on('close', (code, signal) => {
      entry.exited = true;
      entry.code = code;
      if (!shutdownPromise) {
        fail(`服务 ${name} 意外退出（code=${code ?? 'null'}, signal=${signal ?? 'none'}）`);
        void shutdown(code && code !== 0 ? code : 1);
      }
    });

    return entry;
  }

  log(`正在启动 API（端口 ${apiPort}）与 Web（端口 ${webPort}）...`);
  const apiEntry = spawnService('api', '[api]   ', 'pnpm', ['--filter', '@somewhere/api', 'dev'], {
    cwd: rootDir,
    env: runtimeEnv.api,
  });
  const webEntry = spawnService(
    'web',
    '[web]   ',
    'pnpm',
    ['--filter', '@somewhere/web', 'dev', '--port', String(webPort)],
    {
      cwd: rootDir,
      env: runtimeEnv.web,
    },
  );

  try {
    await Promise.all([
      waitForHttpReady(
        'API',
        [`http://127.0.0.1:${apiPort}/api/v1/health`, `http://localhost:${apiPort}/api/v1/health`],
        { timeoutMs: 90_000, isExited: () => apiEntry.exited },
      ),
      waitForHttpReady('Web', [`http://localhost:${webPort}/`, `http://127.0.0.1:${webPort}/`], {
        timeoutMs: 90_000,
        isExited: () => webEntry.exited,
      }),
    ]);

    if (!options.noWorker) {
      const workerBundle = join(apiDir, 'dist/worker/main.js');
      if (!existsSync(workerBundle)) {
        runSyncStep('构建 API Worker 产物（pnpm --filter @somewhere/api build）', 'pnpm', [
          '--filter',
          '@somewhere/api',
          'build',
        ], {
          cwd: rootDir,
          env: runtimeEnv.api,
        });
      }

      log('正在启动投递 Worker...');
      let resolveWorkerReady;
      const workerReadyPromise = new Promise((resolveReady) => {
        resolveWorkerReady = resolveReady;
      });
      const workerEntry = spawnService(
        'worker',
        '[worker]',
        'pnpm',
        ['--filter', '@somewhere/api', 'worker'],
        {
          cwd: rootDir,
          env: runtimeEnv.api,
          onStdoutLine: (line) => {
            if (line.includes('delivery_worker_started')) {
              resolveWorkerReady(true);
            }
          },
        },
      );

      const workerOutcome = await Promise.race([
        workerReadyPromise,
        new Promise((resolveExit) => {
          workerEntry.child.once('close', () => resolveExit('exited'));
        }),
        sleep(30_000).then(() => 'timeout'),
      ]);

      if (workerOutcome === 'exited') {
        throw new Error('投递 Worker 在启动阶段退出');
      }
      if (workerOutcome === 'timeout') {
        warn('投递 Worker 30 秒内未输出就绪日志，进程仍在后台运行，请留意 [worker] 日志');
      }
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    await shutdown(1);
    return;
  }

  const pollIntervalMs = Number.parseInt(parsedApiEnv.DELIVERY_POLL_INTERVAL_MS ?? '60000', 10) || 60000;
  process.stdout.write(
    formatSummary({
      apiPort,
      webPort,
      workerEnabled: !options.noWorker,
      pollIntervalMs,
      seedEmail: (parsedApiEnv.SEED_USER_EMAIL ?? '').trim(),
      mediaUploadEnabled,
    }),
  );

  if (options.open) {
    openBrowser(`http://localhost:${webPort}`);
  }
}

function isExecutedDirectly() {
  if (!process.argv[1]) {
    return false;
  }
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isExecutedDirectly()) {
  main().catch((error) => {
    fail(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}

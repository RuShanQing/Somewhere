/**
 * L3 大样本延迟与 Worker 吞吐基准脚本（默认仅操作本机隔离测试库）。
 *
 * 覆盖场景：
 * 1. 1 个双人书房 + 1 本年册 + 150 条含结构化富文本（及少量附页）的已发布书页，
 *    测量无分页条目列表与筛选/目录接口的延迟与响应字节数；
 * 2. 1000 封明信片（含到期 IN_TRANSIT、未到期 IN_TRANSIT 与历史 DELIVERED）及多城市分布，
 *    测量邮局摘要、收件箱、在途与档案 keyset 分页接口，以及真实 Worker 单轮扫描与聚合耗时。
 *
 * 安全约束：
 * - 复用 apps/api/scripts/test-db-safety.mjs 校验目标库，并额外用 current_database() 复核身份；
 * - 仅使用纯虚构夹具，报告与日志中绝不输出正文、邮箱、密码、Cookie、游标或连接串；
 * - 默认结束时执行 reset-test-db.mjs 清理恢复（传 --keep-data 可保留用于排查）。
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import {
  assertSafeTestDatabaseUrl,
  readTestDatabaseUrl,
} from '../apps/api/scripts/test-db-safety.mjs';
import {
  formatSummaryTable,
  parseCliArgs,
  printHelp,
  readIntOption,
} from './bench-l3/config.mjs';
import { seedFixture } from './bench-l3/fixtures.mjs';
import {
  measureEndpoint,
  registerBenchmarkUser,
  runTestDbScript,
  runWorkerOnce,
  stopChild,
  waitForHealth,
} from './bench-l3/runner.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiRoot = join(root, 'apps/api');

loadDotenv({ path: join(apiRoot, '.env') });

function gitText(args) {
  const res = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return res.status === 0 ? (res.stdout ?? '').trim() : 'unavailable';
}

function buildBaseEndpoints(apiBase, seeded, thresholds, archiveFrom, archiveTo) {
  return [
    {
      name: 'notebook_entries_list_all',
      url: `${apiBase}/api/v1/memories/notebooks/spaces/${seeded.spaceId}/volumes/${seeded.volumeId}/entries?state=ALL`,
      routeTemplate:
        '/api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/entries?state=ALL',
      thresholdMs: thresholds.entriesP95Ms,
      maxBytes: thresholds.entriesMaxBytes,
    },
    {
      name: 'notebook_entries_list_chapter',
      url: `${apiBase}/api/v1/memories/notebooks/spaces/${seeded.spaceId}/volumes/${seeded.volumeId}/entries?state=PUBLISHED&chapterId=${seeded.chapterId}`,
      routeTemplate:
        '/api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/entries?state=PUBLISHED&chapterId=:chapterId',
      thresholdMs: thresholds.apiP95Ms,
      maxBytes: null,
    },
    {
      name: 'notebook_volume_detail',
      url: `${apiBase}/api/v1/memories/notebooks/spaces/${seeded.spaceId}/volumes/${seeded.volumeId}`,
      routeTemplate: '/api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId',
      thresholdMs: thresholds.apiP95Ms,
      maxBytes: null,
    },
    {
      name: 'post_office_summary',
      url: `${apiBase}/api/v1/post-office/summary`,
      routeTemplate: '/api/v1/post-office/summary',
      thresholdMs: thresholds.apiP95Ms,
      maxBytes: null,
    },
    {
      name: 'postcards_inbox_limit50',
      url: `${apiBase}/api/v1/postcards/inbox?limit=50&offset=0`,
      routeTemplate: '/api/v1/postcards/inbox?limit=50&offset=0',
      thresholdMs: thresholds.apiP95Ms,
      maxBytes: null,
    },
    {
      name: 'postcards_transit_limit50',
      url: `${apiBase}/api/v1/postcards/transit?limit=50&offset=0`,
      routeTemplate: '/api/v1/postcards/transit?limit=50&offset=0',
      thresholdMs: thresholds.apiP95Ms,
      maxBytes: null,
    },
    {
      name: 'postcards_archive_received_p1',
      url: `${apiBase}/api/v1/postcards/archive?direction=received&from=${encodeURIComponent(archiveFrom)}&to=${encodeURIComponent(archiveTo)}&limit=50`,
      routeTemplate: '/api/v1/postcards/archive?direction=received&from=:from&to=:to&limit=50',
      thresholdMs: thresholds.apiP95Ms,
      maxBytes: null,
    },
    {
      name: 'postcards_archive_sent_p1',
      url: `${apiBase}/api/v1/postcards/archive?direction=sent&from=${encodeURIComponent(archiveFrom)}&to=${encodeURIComponent(archiveTo)}&limit=50`,
      routeTemplate: '/api/v1/postcards/archive?direction=sent&from=:from&to=:to&limit=50',
      thresholdMs: thresholds.apiP95Ms,
      maxBytes: null,
    },
  ];
}

async function main() {
  const { flags, booleans } = parseCliArgs(process.argv.slice(2));
  if (booleans.has('help')) {
    printHelp();
    return;
  }

  const keepData = booleans.has('keep-data');
  const config = {
    port: readIntOption(flags, 'port', 'BENCH_API_PORT', 4322, 1024),
    samples: readIntOption(flags, 'samples', 'BENCH_SAMPLES', 20, 1),
    warmup: readIntOption(flags, 'warmup', 'BENCH_WARMUP', 5, 0),
    entryCount: readIntOption(flags, 'entries', 'BENCH_ENTRY_COUNT', 150, 1),
    surpriseCount: readIntOption(flags, 'surprises', 'BENCH_SURPRISE_COUNT', 10, 0),
    postcardCount: readIntOption(flags, 'postcards', 'BENCH_POSTCARD_COUNT', 1000, 1),
    duePostcardCount: readIntOption(flags, 'due-postcards', 'BENCH_DUE_POSTCARD_COUNT', 80, 1),
    outDir: resolve(root, flags.get('out-dir') ?? 'artifacts/verification/L3-BENCH'),
    thresholds: {
      entriesP95Ms: readIntOption(flags, 'max-entries-p95-ms', 'BENCH_MAX_ENTRIES_P95_MS', 500, 1),
      apiP95Ms: readIntOption(flags, 'max-api-p95-ms', 'BENCH_MAX_API_P95_MS', 250, 1),
      entriesMaxBytes: readIntOption(
        flags,
        'max-entries-bytes',
        'BENCH_MAX_ENTRIES_BYTES',
        2 * 1024 * 1024,
        1024,
      ),
      workerDeliverMs: readIntOption(
        flags,
        'max-worker-deliver-ms',
        'BENCH_MAX_WORKER_DELIVER_MS',
        1000,
        1,
      ),
      workerMetricsMs: readIntOption(
        flags,
        'max-worker-metrics-ms',
        'BENCH_MAX_WORKER_METRICS_MS',
        1500,
        1,
      ),
      workerScanMs: readIntOption(
        flags,
        'max-worker-scan-ms',
        'BENCH_MAX_WORKER_SCAN_MS',
        3000,
        1,
      ),
    },
  };

  if (config.surpriseCount > config.entryCount) {
    throw new Error('surprises 不能大于 entries');
  }
  if (!existsSync(join(apiRoot, 'dist/main.js'))) {
    throw new Error('缺少 apps/api/dist/main.js，请先运行 pnpm build');
  }
  if (!existsSync(join(apiRoot, 'dist/worker/main.js'))) {
    throw new Error('缺少 apps/api/dist/worker/main.js，请先运行 pnpm build');
  }

  const testUrl = readTestDatabaseUrl(process.env);
  const expectedDatabaseName = assertSafeTestDatabaseUrl(
    testUrl,
    process.env.NODE_ENV ?? 'development',
  );

  const webOrigin = `http://127.0.0.1:${config.port}`;
  const apiBase = `http://127.0.0.1:${config.port}`;
  const childEnv = {
    ...process.env,
    NODE_ENV: 'test',
    PORT: String(config.port),
    DATABASE_URL: testUrl,
    TEST_DATABASE_URL: testUrl,
    WEB_ORIGINS: webOrigin,
    MEDIA_UPLOAD_ENABLED: 'false',
    AUTH_REGISTER_MAX_PER_IP: '1000',
    AUTH_LOGIN_MAX_PER_IP: '1000',
    AUTH_LOGIN_MAX_PER_IDENTITY: '1000',
  };

  process.stdout.write(`[bench:l3] 准备隔离测试库 ${expectedDatabaseName}（端口 ${config.port}）\n`);
  runTestDbScript('prepare-test-db.mjs', childEnv, apiRoot);
  runTestDbScript('reset-test-db.mjs', childEnv, apiRoot);

  const apiRequire = createRequire(join(apiRoot, 'package.json'));
  const { PrismaClient } = apiRequire('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });

  let apiProcess = null;
  let apiExited = false;
  let verifiedDatabaseName = '';
  const startedAt = new Date().toISOString();

  try {
    const dbCheck = await prisma.$queryRawUnsafe('SELECT current_database() AS db');
    verifiedDatabaseName = String(dbCheck?.[0]?.db ?? '');
    const lowered = verifiedDatabaseName.toLowerCase();
    if (verifiedDatabaseName !== expectedDatabaseName || !lowered.includes('test') || lowered.includes('prod')) {
      throw new Error(
        `current_database() 核验失败：实际=${verifiedDatabaseName || 'empty'}，预期=${expectedDatabaseName}`,
      );
    }
    process.stdout.write(`[bench:l3] current_database() 核验通过：${verifiedDatabaseName}\n`);

    const cities = await prisma.city.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
    if (cities.length < 2) {
      throw new Error(`cities 表记录不足（当前 ${cities.length}）`);
    }

    apiProcess = spawn(process.execPath, ['dist/main.js'], {
      cwd: apiRoot,
      env: childEnv,
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    apiProcess.on('close', () => {
      apiExited = true;
    });

    await waitForHealth(apiBase, () => apiExited);
    process.stdout.write(`[bench:l3] API 进程已就绪（${apiBase}），正在构造纯虚构夹具...\n`);

    const userA = await registerBenchmarkUser(apiBase, webOrigin, '基准旅人甲', cities[0].id);
    const userB = await registerBenchmarkUser(apiBase, webOrigin, '基准旅人乙', cities[1].id);
    const seeded = await seedFixture({
      prisma,
      userAId: userA.id,
      userBId: userB.id,
      cities,
      config,
    });

    const now = new Date();
    const archiveFrom = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const archiveTo = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    const baseEndpoints = buildBaseEndpoints(apiBase, seeded, config.thresholds, archiveFrom, archiveTo);
    const endpointResults = [];
    let archiveCursor = null;
    for (const spec of baseEndpoints) {
      const measured = await measureEndpoint(spec, userA.cookie, config.warmup, config.samples);
      endpointResults.push(measured.metrics);
      if (spec.name === 'postcards_archive_received_p1') {
        archiveCursor = measured.extractedCursor;
      }
    }

    if (archiveCursor) {
      const page2 = await measureEndpoint(
        {
          name: 'postcards_archive_received_p2',
          url: `${apiBase}/api/v1/postcards/archive?direction=received&from=${encodeURIComponent(archiveFrom)}&to=${encodeURIComponent(archiveTo)}&limit=50&cursor=${encodeURIComponent(archiveCursor)}`,
          routeTemplate:
            '/api/v1/postcards/archive?direction=received&from=:from&to=:to&limit=50&cursor=:cursor',
          thresholdMs: config.thresholds.apiP95Ms,
          maxBytes: null,
        },
        userA.cookie,
        config.warmup,
        config.samples,
      );
      endpointResults.push(page2.metrics);
    }

    // 停掉 API 进程后再启动一次性 Worker，避免两者争抢本机 CPU/连接干扰 Worker 耗时。
    await stopChild(apiProcess);
    apiProcess = null;

    process.stdout.write('[bench:l3] 正在运行真实 Worker 单轮扫描与聚合...\n');
    const workerResult = await runWorkerOnce(childEnv, config.thresholds, apiRoot);

    const violations = [
      ...endpointResults.flatMap((item) => item.failures),
      ...workerResult.failures,
    ];
    if (!archiveCursor) {
      violations.push('postcards_archive_received_p1 未返回 nextCursor，无法验证第二页游标分页');
    }

    const report = {
      kind: 'l3-latency-bench',
      startedAt,
      finishedAt: new Date().toISOString(),
      result: violations.length === 0 ? 'PASS' : 'FAIL',
      environment: {
        platform: process.platform,
        arch: process.arch,
        node: process.version,
        databaseName: verifiedDatabaseName,
        apiPort: config.port,
        cityCount: cities.length,
      },
      git: {
        branch: gitText(['rev-parse', '--abbrev-ref', 'HEAD']),
        head: gitText(['rev-parse', '--short', 'HEAD']),
      },
      fixture: {
        ...seeded.fixtureSummary,
        keptData: keepData,
      },
      sampling: {
        warmup: config.warmup,
        samples: config.samples,
      },
      thresholds: config.thresholds,
      endpoints: endpointResults,
      worker: workerResult,
      violations,
    };

    mkdirSync(config.outDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outPath = join(config.outDir, `bench-${stamp}.json`);
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    process.stdout.write(`${formatSummaryTable(report)}\n`);
    process.stdout.write(`\n[bench:l3] 报告已写入：${outPath}\n`);
    if (violations.length > 0) {
      process.stderr.write(`[bench:l3] FAIL（${violations.length} 项超阈值或异常）：\n`);
      for (const item of violations) {
        process.stderr.write(`  - ${item}\n`);
      }
      process.exitCode = 1;
    }
  } finally {
    await stopChild(apiProcess);
    await prisma.$disconnect();
    if (!keepData) {
      process.stdout.write('[bench:l3] 清理恢复测试库...\n');
      runTestDbScript('reset-test-db.mjs', childEnv, apiRoot);
    } else {
      process.stdout.write('[bench:l3] 已传 --keep-data，保留当前测试库夹具。\n');
    }
  }
}

main().catch((error) => {
  process.stderr.write(
    `[bench:l3] ERROR: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});

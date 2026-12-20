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
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import {
  assertSafeTestDatabaseUrl,
  readTestDatabaseUrl,
} from '../apps/api/scripts/test-db-safety.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiRoot = join(root, 'apps/api');

loadDotenv({ path: join(apiRoot, '.env') });

function printHelp() {
  process.stdout.write(`用法：node scripts/bench-l3.mjs [选项]

选项（均可通过环境变量覆盖）：
  --port <num>                  API 备用端口（BENCH_API_PORT，默认 4322）
  --samples <num>               每个端点的正式采样次数（BENCH_SAMPLES，默认 20）
  --warmup <num>                每个端点的预热次数（BENCH_WARMUP，默认 5）
  --entries <num>               已发布富文本书页数量（BENCH_ENTRY_COUNT，默认 150）
  --surprises <num>             挂载到书页的隐藏附页数量（BENCH_SURPRISE_COUNT，默认 10）
  --postcards <num>             明信片总数（BENCH_POSTCARD_COUNT，默认 1000）
  --due-postcards <num>         到期 IN_TRANSIT 明信片数量（BENCH_DUE_POSTCARD_COUNT，默认 80）
  --max-entries-p95-ms <num>    全册条目列表 p95 阈值 ms（BENCH_MAX_ENTRIES_P95_MS，默认 500）
  --max-api-p95-ms <num>        其余列表/摘要端点 p95 阈值 ms（BENCH_MAX_API_P95_MS，默认 250）
  --max-entries-bytes <num>     全册条目列表单次响应上限字节（BENCH_MAX_ENTRIES_BYTES，默认 2097152）
  --max-worker-deliver-ms <num> postcards_delivered durationMs 阈值（BENCH_MAX_WORKER_DELIVER_MS，默认 1000）
  --max-worker-metrics-ms <num> operational_metrics_refreshed 阈值（BENCH_MAX_WORKER_METRICS_MS，默认 1500）
  --max-worker-scan-ms <num>    worker_scan_completed 阈值（BENCH_MAX_WORKER_SCAN_MS，默认 3000）
  --out-dir <path>              报告输出目录（默认 artifacts/verification/L3-BENCH）
  --keep-data                   跑完后保留测试库夹具，不执行 reset-test-db.mjs
  --help                        显示本帮助
`);
}

function parseCliArgs(argv) {
  const flags = new Map();
  const booleans = new Set();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') {
      continue;
    }
    if (!token.startsWith('--')) {
      throw new Error(`未知参数：${token}`);
    }
    const eqIndex = token.indexOf('=');
    if (eqIndex !== -1) {
      flags.set(token.slice(2, eqIndex), token.slice(eqIndex + 1));
      continue;
    }
    const key = token.slice(2);
    if (key === 'keep-data' || key === 'help') {
      booleans.add(key);
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new Error(`参数 --${key} 缺少取值`);
    }
    flags.set(key, next);
    i += 1;
  }
  return { flags, booleans };
}

function readIntOption(flags, cliKey, envKey, fallback, min) {
  const raw = flags.has(cliKey) ? flags.get(cliKey) : process.env[envKey];
  if (raw === undefined || raw === '') {
    return fallback;
  }
  if (!/^\d+$/.test(String(raw))) {
    throw new Error(`参数 ${cliKey} / ${envKey} 必须为非负整数`);
  }
  const value = Number.parseInt(String(raw), 10);
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`参数 ${cliKey} / ${envKey} 必须 >= ${min}`);
  }
  return value;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function elapsedMs(startedAt) {
  return round1(Number(process.hrtime.bigint() - startedAt) / 1e6);
}

function percentile(sorted, p) {
  if (sorted.length === 0) {
    return 0;
  }
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

function gitText(args) {
  const res = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return res.status === 0 ? (res.stdout ?? '').trim() : 'unavailable';
}

function buildRichEntryContent(index, surpriseRef) {
  const chapterHint = (index % 4) + 1;
  const content = [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: `虚构书页第 ${index + 1} 节（季度 ${chapterHint}）` }],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: '这是一段仅用于隔离测试库延迟评估的结构化富文本内容，不包含任何真实用户记录或私人通信。',
        },
        {
          type: 'text',
          marks: [{ type: 'bold' }],
          text: '加粗摘要片段用来模拟真实书页中的多节点文本结构与序列化开销。',
        },
        {
          type: 'text',
          marks: [{ type: 'italic' }],
          text: '斜体注记补充了季度归章、放置排序与编辑器节点白名单校验的典型载荷规模。',
        },
        {
          type: 'text',
          text: '在没有分页的条目列表接口里，每增加一百条这样的已发布记录，响应字节数与 JSON 序列化时间都会线性上升。'.repeat(2),
        },
      ],
    },
    {
      type: 'blockquote',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: '引用段落用于还原纪念册年册阅读器中的多层嵌套结构，帮助观测后端读取、DTO 映射与网络传输的真实耗时。',
            },
          ],
        },
      ],
    },
    {
      type: 'bulletList',
      content: [1, 2, 3].map((itemNo) => ({
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `清单条目 ${itemNo}：虚构城市往来记录与时间轴节点占位文本，用于保持与常规长篇共同手帐条目相近的 JSON 体积。`,
              },
            ],
          },
        ],
      })),
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: '末尾段落汇总本页的虚构占位记录，确保单条正文保持在一千字符左右，便于在多次运行之间做可比对的延迟基线复测。'.repeat(2),
        },
      ],
    },
  ];
  if (surpriseRef) {
    content.push({
      type: 'surpriseRef',
      attrs: surpriseRef,
      content: [],
    });
  }
  return { schemaVersion: 1, type: 'doc', content };
}

function extractPlainText(node) {
  if (!node || typeof node !== 'object') {
    return '';
  }
  if (typeof node.text === 'string') {
    return node.text;
  }
  if (!Array.isArray(node.content)) {
    return '';
  }
  return node.content.map(extractPlainText).filter(Boolean).join('\n');
}

function sessionCookiePair(response, label) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  const match = cookies.find((item) => item.startsWith('user_token='));
  if (!match) {
    throw new Error(`${label} 未返回 user_token Cookie`);
  }
  return match.split(';')[0];
}

async function waitForHealth(apiBase, isExited, attempts = 60) {
  for (let i = 0; i < attempts; i += 1) {
    if (isExited()) {
      throw new Error('API 进程在就绪前提前退出');
    }
    try {
      const response = await fetch(`${apiBase}/api/v1/health`);
      if (response.ok) {
        const body = await response.json();
        if (body.status === 'ok' && body.database === 'up') {
          return;
        }
      }
    } catch {
      // 服务仍在监听启动阶段，短暂重试等待健康检查就绪。
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  }
  throw new Error('API 未在 30 秒内通过健康检查');
}

async function stopChild(child, timeoutMs = 5000) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  await new Promise((resolveClose) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // 进程可能已在定时器触发前退出。
      }
    }, timeoutMs);
    child.once('close', () => {
      clearTimeout(timer);
      resolveClose();
    });
    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(timer);
      resolveClose();
    }
  });
}

function runTestDbScript(scriptName, env) {
  const result = spawnSync(process.execPath, [`scripts/${scriptName}`], {
    cwd: apiRoot,
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(`${scriptName} 执行失败（exit ${result.status ?? 'null'}）`);
  }
}

async function registerBenchmarkUser(apiBase, origin, nickname, cityId) {
  const suffix = `${Date.now()}.${randomBytes(4).toString('hex')}`;
  const email = `bench.${suffix}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const regRes = await fetch(`${apiBase}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ email, password, nickname, adultConfirmed: true }),
  });
  if (regRes.status !== 201) {
    throw new Error(`注册虚构基准账号失败（HTTP ${regRes.status}）`);
  }
  const userBody = await regRes.json();
  const cookie = sessionCookiePair(regRes, 'register');
  const profileRes = await fetch(`${apiBase}/api/v1/profile/me`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin, cookie },
    body: JSON.stringify({ nickname, cityId, receptionMode: 'OPEN' }),
  });
  if (profileRes.status !== 200) {
    throw new Error(`更新虚构基准账号城市失败（HTTP ${profileRes.status}）`);
  }
  return { id: userBody.id, cookie };
}

async function measureEndpoint(spec, cookie, warmup, samples) {
  const headers = { cookie };
  for (let i = 0; i < warmup; i += 1) {
    const res = await fetch(spec.url, { headers });
    await res.arrayBuffer();
  }

  const latencies = [];
  const byteSizes = [];
  const statusCodes = {};
  let non2xxCount = 0;
  let itemCount = null;
  let extractedCursor = null;

  for (let i = 0; i < samples; i += 1) {
    const startedAt = process.hrtime.bigint();
    const res = await fetch(spec.url, { headers });
    const rawBuffer = Buffer.from(await res.arrayBuffer());
    const durationMs = elapsedMs(startedAt);

    latencies.push(durationMs);
    byteSizes.push(rawBuffer.byteLength);
    const codeKey = String(res.status);
    statusCodes[codeKey] = (statusCodes[codeKey] ?? 0) + 1;
    if (!res.ok) {
      non2xxCount += 1;
    } else if (i === samples - 1) {
      try {
        const parsed = JSON.parse(rawBuffer.toString('utf8'));
        if (Array.isArray(parsed)) {
          itemCount = parsed.length;
        } else if (Array.isArray(parsed.items)) {
          itemCount = parsed.items.length;
          if (typeof parsed.nextCursor === 'string' && parsed.nextCursor.length > 0) {
            extractedCursor = parsed.nextCursor;
          }
        } else if (parsed.incoming && parsed.inTransit && parsed.drafts) {
          itemCount = {
            incoming: parsed.incoming.length,
            inTransit: parsed.inTransit.length,
            drafts: parsed.drafts.length,
          };
        } else if (Array.isArray(parsed.chapters)) {
          itemCount = parsed.chapters.length;
        }
      } catch {
        // 响应若非 JSON 则保留 itemCount 为 null，不记录原始响应文本。
      }
    }
  }

  const sortedLat = [...latencies].sort((a, b) => a - b);
  const sortedBytes = [...byteSizes].sort((a, b) => a - b);
  const avgMs = round1(latencies.reduce((sum, item) => sum + item, 0) / latencies.length);
  const p50Ms = percentile(sortedLat, 50);
  const p95Ms = percentile(sortedLat, 95);
  const maxBytes = sortedBytes[sortedBytes.length - 1] ?? 0;

  const failures = [];
  if (non2xxCount > 0) {
    failures.push(`${spec.name} 存在 ${non2xxCount} 次非 2xx 响应`);
  }
  if (p95Ms > spec.thresholdMs) {
    failures.push(`${spec.name} p95 ${p95Ms}ms 超过阈值 ${spec.thresholdMs}ms`);
  }
  if (spec.maxBytes !== null && maxBytes > spec.maxBytes) {
    failures.push(`${spec.name} 响应字节 ${maxBytes} 超过阈值 ${spec.maxBytes}`);
  }

  return {
    metrics: {
      name: spec.name,
      method: 'GET',
      routeTemplate: spec.routeTemplate,
      statusCodes,
      non2xxCount,
      itemCount,
      responseBytes: {
        min: sortedBytes[0] ?? 0,
        median: percentile(sortedBytes, 50),
        max: maxBytes,
      },
      latencyMs: {
        min: sortedLat[0] ?? 0,
        p50: p50Ms,
        p95: p95Ms,
        max: sortedLat[sortedLat.length - 1] ?? 0,
        avg: avgMs,
      },
      thresholdMs: spec.thresholdMs,
      maxBytes: spec.maxBytes,
      pass: failures.length === 0,
      failures,
    },
    extractedCursor,
  };
}

async function runWorkerOnce(env, thresholds) {
  const startedAt = process.hrtime.bigint();
  const events = {
    operationalMetricsRefreshed: null,
    postcardsDelivered: null,
    workerScanCompleted: null,
    notificationsCreated: null,
    diaryPagesCreated: null,
    notebookSurprisesSynced: null,
    runOnceCompleted: false,
    errorEvents: [],
  };

  const exitCode = await new Promise((resolveExit, rejectExit) => {
    const child = spawn(process.execPath, ['dist/worker/main.js'], {
      cwd: apiRoot,
      env: { ...env, WORKER_RUN_ONCE: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      void stopChild(child, 2000).finally(() => rejectExit(new Error('Worker 单轮运行超时（60s）')));
    }, 60_000);

    let remainder = '';
    const handleLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line.startsWith('{')) {
        return;
      }
      let record;
      try {
        record = JSON.parse(line);
      } catch {
        // 非 JSON 控制台行直接忽略，不落盘原始文本。
        return;
      }
      if (record.level === 'error' && typeof record.msg === 'string') {
        events.errorEvents.push(record.msg);
      }
      if (record.msg === 'operational_metrics_refreshed') {
        events.operationalMetricsRefreshed = {
          durationMs: typeof record.durationMs === 'number' ? record.durationMs : null,
          granularity: typeof record.granularity === 'string' ? record.granularity : null,
          cityBucketRows: typeof record.cityBucketRows === 'number' ? record.cityBucketRows : null,
        };
      } else if (record.msg === 'postcards_delivered') {
        events.postcardsDelivered = {
          count: typeof record.count === 'number' ? record.count : null,
          durationMs: typeof record.durationMs === 'number' ? record.durationMs : null,
        };
      } else if (record.msg === 'worker_scan_completed') {
        events.workerScanCompleted = {
          level: typeof record.level === 'string' ? record.level : null,
          durationMs: typeof record.durationMs === 'number' ? record.durationMs : null,
          jobDurationsMs:
            record.jobDurationsMs && typeof record.jobDurationsMs === 'object'
              ? record.jobDurationsMs
              : null,
        };
      } else if (record.msg === 'notifications_created') {
        events.notificationsCreated = {
          count: typeof record.count === 'number' ? record.count : null,
          durationMs: typeof record.durationMs === 'number' ? record.durationMs : null,
        };
      } else if (record.msg === 'diary_pages_created') {
        events.diaryPagesCreated = {
          count: typeof record.count === 'number' ? record.count : null,
          durationMs: typeof record.durationMs === 'number' ? record.durationMs : null,
        };
      } else if (record.msg === 'notebook_surprises_synced') {
        events.notebookSurprisesSynced = {
          woken: typeof record.woken === 'number' ? record.woken : null,
          sealInvalidated:
            typeof record.sealInvalidated === 'number' ? record.sealInvalidated : null,
          durationMs: typeof record.durationMs === 'number' ? record.durationMs : null,
        };
      } else if (record.msg === 'worker_run_once_completed') {
        events.runOnceCompleted = true;
      }
    };

    child.stdout.on('data', (chunk) => {
      remainder += chunk.toString('utf8');
      const lines = remainder.split('\n');
      remainder = lines.pop() ?? '';
      for (const line of lines) {
        handleLine(line);
      }
    });
    // 消费 stderr 避免缓冲区阻塞，但绝不将原始文本写入报告。
    child.stderr.on('data', () => {});
    child.on('error', (error) => {
      clearTimeout(timer);
      rejectExit(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (remainder.trim()) {
        handleLine(remainder);
      }
      resolveExit(code ?? 1);
    });
  });

  const wallDurationMs = elapsedMs(startedAt);
  const failures = [];
  if (exitCode !== 0) {
    failures.push(`Worker 退出码非 0（exit ${exitCode}）`);
  }
  if (!events.runOnceCompleted) {
    failures.push('缺少 worker_run_once_completed 日志事件');
  }
  if (!events.operationalMetricsRefreshed || events.operationalMetricsRefreshed.durationMs === null) {
    failures.push('缺少 operational_metrics_refreshed.durationMs');
  } else if (events.operationalMetricsRefreshed.durationMs > thresholds.workerMetricsMs) {
    failures.push(
      `operational_metrics_refreshed durationMs ${events.operationalMetricsRefreshed.durationMs}ms 超过阈值 ${thresholds.workerMetricsMs}ms`,
    );
  }
  if (!events.postcardsDelivered || events.postcardsDelivered.durationMs === null) {
    failures.push('缺少 postcards_delivered.durationMs');
  } else {
    if ((events.postcardsDelivered.count ?? 0) <= 0) {
      failures.push('postcards_delivered.count 应 > 0');
    }
    if (events.postcardsDelivered.durationMs > thresholds.workerDeliverMs) {
      failures.push(
        `postcards_delivered durationMs ${events.postcardsDelivered.durationMs}ms 超过阈值 ${thresholds.workerDeliverMs}ms`,
      );
    }
  }
  if (!events.workerScanCompleted || events.workerScanCompleted.durationMs === null) {
    failures.push('缺少 worker_scan_completed.durationMs');
  } else if (events.workerScanCompleted.durationMs > thresholds.workerScanMs) {
    failures.push(
      `worker_scan_completed durationMs ${events.workerScanCompleted.durationMs}ms 超过阈值 ${thresholds.workerScanMs}ms`,
    );
  }
  if (events.errorEvents.length > 0) {
    failures.push(`Worker 输出错误事件：${events.errorEvents.join(', ')}`);
  }

  return {
    exitCode,
    wallDurationMs,
    events,
    thresholdsMs: {
      operationalMetricsRefreshed: thresholds.workerMetricsMs,
      postcardsDelivered: thresholds.workerDeliverMs,
      workerScanCompleted: thresholds.workerScanMs,
    },
    pass: failures.length === 0,
    failures,
  };
}

async function seedFixture({ prisma, userAId, userBId, cities, config }) {
  const seedStartedAt = process.hrtime.bigint();
  const now = new Date();
  const year = now.getUTCFullYear();

  const space = await prisma.sharedSpace.create({
    data: {
      ownerId: userAId,
      partnerId: userBId,
      state: 'ACTIVE',
      createdAt: new Date(Date.UTC(year, 0, 1, 0, 0, 0)),
      acceptedAt: new Date(Date.UTC(year, 0, 1, 0, 5, 0)),
    },
  });
  await prisma.sharedSpaceMembership.createMany({
    data: [
      { spaceId: space.id, userId: userAId, role: 'OWNER', acceptedAt: space.acceptedAt },
      { spaceId: space.id, userId: userBId, role: 'PARTNER', acceptedAt: space.acceptedAt },
    ],
  });

  const volume = await prisma.annualVolume.create({
    data: {
      spaceId: space.id,
      year,
      coverPreset: 'ivory',
      coverTitle: '虚构基准年册',
      createdAt: space.acceptedAt,
    },
  });
  const chapterByQuarter = new Map();
  for (const quarter of [1, 2, 3, 4]) {
    const chapter = await prisma.volumeChapter.create({
      data: { volumeId: volume.id, quarter },
    });
    chapterByQuarter.set(quarter, chapter.id);
  }

  const yearStartMs = Date.UTC(year, 0, 2, 0, 0, 0);
  const yearLatestMs = Math.max(yearStartMs + 60_000, now.getTime() - 60 * 60 * 1000);
  const spanMs = Math.max(1, yearLatestMs - yearStartMs);
  const diaryCutoff = Math.floor(config.entryCount * 0.4);
  const noteCutoff = Math.floor(config.entryCount * 0.8);

  const entryIds = [];
  const surpriseCandidates = [];
  const entryRows = [];

  for (let i = 0; i < config.entryCount; i += 1) {
    const entryId = randomUUID();
    entryIds.push(entryId);
    const authorId = i % 2 === 0 ? userAId : userBId;
    const recipientId = authorId === userAId ? userBId : userAId;
    const kind = i < diaryCutoff ? 'DIARY' : i < noteCutoff ? 'NOTE' : 'ECHO';
    const parentEntryId = kind === 'ECHO' && diaryCutoff > 0 ? entryIds[i % diaryCutoff] : null;
    const placedAt = new Date(yearStartMs + Math.floor((spanMs * i) / Math.max(1, config.entryCount)));
    const quarter = Math.floor(placedAt.getUTCMonth() / 3) + 1;
    const chapterId = chapterByQuarter.get(quarter) ?? null;

    let surpriseRef = null;
    if (i < config.surpriseCount) {
      const surpriseId = randomUUID();
      surpriseRef = {
        surpriseId,
        style: i % 2 === 0 ? 'ENVELOPE' : 'FOLD',
        genericLabel: '留给未来的小折页',
        showUnlockDate: i % 2 === 0,
      };
      surpriseCandidates.push({
        id: surpriseId,
        entryId,
        authorId,
        recipientId,
        index: i,
      });
    }

    const contentJson = buildRichEntryContent(i, surpriseRef);
    const body = extractPlainText(contentJson);
    entryRows.push({
      id: entryId,
      spaceId: space.id,
      volumeId: volume.id,
      chapterId,
      authorId,
      kind,
      state: 'PUBLISHED',
      title: `虚构基准书页 #${String(i + 1).padStart(3, '0')}`,
      contentJson,
      body,
      parentEntryId,
      revision: 1,
      placedAt,
      placementKey: randomUUID(),
      createdAt: placedAt,
      updatedAt: placedAt,
      publishedAt: placedAt,
    });
  }

  const baseEntryRows = entryRows.filter((row) => row.kind !== 'ECHO');
  const echoEntryRows = entryRows.filter((row) => row.kind === 'ECHO');
  await prisma.notebookEntry.createMany({ data: baseEntryRows });
  if (echoEntryRows.length > 0) {
    await prisma.notebookEntry.createMany({ data: echoEntryRows });
  }

  if (surpriseCandidates.length > 0) {
    const surpriseRows = surpriseCandidates.map((item) => {
      const unlockedUnnotified = item.index < 2;
      const unlockedNotified = item.index >= 2 && item.index < 4;
      const unlockAt = unlockedUnnotified
        ? new Date(now.getTime() - 60 * 60 * 1000)
        : unlockedNotified
          ? new Date(now.getTime() - 48 * 60 * 60 * 1000)
          : new Date(now.getTime() + (item.index + 5) * 24 * 60 * 60 * 1000);
      return {
        id: item.id,
        spaceId: space.id,
        volumeId: volume.id,
        entryId: item.entryId,
        authorId: item.authorId,
        recipientId: item.recipientId,
        unlockAt,
        timezone: 'Asia/Shanghai',
        payloadJson: {
          schemaVersion: 1,
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: '仅用于隔离测试基准的虚构附页载荷。' }],
            },
          ],
        },
        payloadVersion: 1,
        notifiedAt: unlockedNotified ? new Date(now.getTime() - 47 * 60 * 60 * 1000) : null,
      };
    });
    await prisma.notebookSurprise.createMany({ data: surpriseRows });
  }

  const dueCount = Math.min(config.duePostcardCount, config.postcardCount);
  const futureCount = Math.floor((config.postcardCount - dueCount) * 0.12);
  const deliveredCount = config.postcardCount - dueCount - futureCount;
  const postcardRows = [];
  const usedCityIds = new Set();
  const baseBody =
    '这是一封仅用于隔离测试库延迟基准评估的虚构明信片正文，不包含任何真实用户地址、邮箱或私人经历。';

  for (let i = 0; i < config.postcardCount; i += 1) {
    const originCity = cities[i % cities.length];
    let destIndex = (i * 7 + 3) % cities.length;
    if (cities.length > 1 && destIndex === i % cities.length) {
      destIndex = (destIndex + 1) % cities.length;
    }
    const destinationCity = cities[destIndex];
    usedCityIds.add(originCity.id);
    usedCityIds.add(destinationCity.id);

    const aToB = i % 2 === 0;
    const senderId = aToB ? userAId : userBId;
    const receiverId = aToB ? userBId : userAId;

    if (i < dueCount) {
      const deliverAt = new Date(now.getTime() - (120 + (i % 60)) * 60 * 1000);
      const sentAt = new Date(deliverAt.getTime() - (12 + (i % 24)) * 60 * 60 * 1000);
      postcardRows.push({
        id: randomUUID(),
        senderId,
        receiverId,
        body: baseBody,
        status: 'IN_TRANSIT',
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        sentAt,
        deliverAt,
        deliveredAt: null,
        createdAt: sentAt,
        updatedAt: sentAt,
      });
    } else if (i < dueCount + futureCount) {
      const idx = i - dueCount;
      const deliverAt = new Date(now.getTime() + (18 + (idx % 78)) * 60 * 60 * 1000);
      const sentAt = new Date(now.getTime() - (1 + (idx % 6)) * 60 * 60 * 1000);
      postcardRows.push({
        id: randomUUID(),
        senderId,
        receiverId,
        body: baseBody,
        status: 'IN_TRANSIT',
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        sentAt,
        deliverAt,
        deliveredAt: null,
        createdAt: sentAt,
        updatedAt: sentAt,
      });
    } else {
      const idx = i - dueCount - futureCount;
      const minutesBack = 120 + Math.floor((idx * 27 * 24 * 60) / Math.max(1, deliveredCount));
      const deliveredAt = new Date(now.getTime() - minutesBack * 60 * 1000);
      const transitHours = 12 + (idx % 60);
      const deliverAt = new Date(deliveredAt.getTime() - 15 * 60 * 1000);
      const sentAt = new Date(deliverAt.getTime() - transitHours * 60 * 60 * 1000);
      postcardRows.push({
        id: randomUUID(),
        senderId,
        receiverId,
        body: baseBody,
        status: 'DELIVERED',
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        sentAt,
        deliverAt,
        deliveredAt,
        createdAt: sentAt,
        updatedAt: deliveredAt,
      });
    }
  }

  const batchSize = 500;
  for (let offset = 0; offset < postcardRows.length; offset += batchSize) {
    await prisma.postcard.createMany({ data: postcardRows.slice(offset, offset + batchSize) });
  }

  const firstQuarterChapterId =
    entryRows.find((row) => row.chapterId !== null)?.chapterId ?? chapterByQuarter.get(1);

  return {
    spaceId: space.id,
    volumeId: volume.id,
    chapterId: firstQuarterChapterId,
    fixtureSummary: {
      users: 2,
      spaces: 1,
      volumes: 1,
      chapters: 4,
      entriesPublished: entryRows.length,
      entriesWithRichText: entryRows.length,
      entriesWithSurpriseRef: surpriseCandidates.length,
      surprises: surpriseCandidates.length,
      postcardsTotal: postcardRows.length,
      postcardsDueInTransit: dueCount,
      postcardsFutureInTransit: futureCount,
      postcardsDelivered: deliveredCount,
      citiesUsed: usedCityIds.size,
      seedDurationMs: elapsedMs(seedStartedAt),
    },
  };
}

function formatSummaryTable(report) {
  const lines = [
    '',
    `[bench:l3] 基准结果：${report.result}（目标库 ${report.environment.databaseName}，端口 ${report.environment.apiPort}）`,
    `[bench:l3] 夹具：书页 ${report.fixture.entriesPublished}（含附页 ${report.fixture.entriesWithSurpriseRef}），明信片 ${report.fixture.postcardsTotal}（到期 ${report.fixture.postcardsDueInTransit} / 在途 ${report.fixture.postcardsFutureInTransit} / 已送达 ${report.fixture.postcardsDelivered}，城市 ${report.fixture.citiesUsed}）`,
    '',
    '  端点                                 p50(ms)  p95(ms)  max(B)    阈值(ms)  结果',
    '  -----------------------------------  -------  -------  --------  --------  ----',
  ];
  for (const ep of report.endpoints) {
    lines.push(
      `  ${ep.name.padEnd(35, ' ')}  ${String(ep.latencyMs.p50).padStart(7, ' ')}  ${String(ep.latencyMs.p95).padStart(7, ' ')}  ${String(ep.responseBytes.max).padStart(8, ' ')}  ${String(ep.thresholdMs).padStart(8, ' ')}  ${ep.pass ? 'PASS' : 'FAIL'}`,
    );
  }
  const ev = report.worker.events;
  lines.push('');
  lines.push(
    `  Worker postcards_delivered:           ${ev.postcardsDelivered?.durationMs ?? 'MISSING'} ms (count=${ev.postcardsDelivered?.count ?? 'n/a'}, 阈值 ${report.worker.thresholdsMs.postcardsDelivered} ms)`,
  );
  lines.push(
    `  Worker operational_metrics_refreshed: ${ev.operationalMetricsRefreshed?.durationMs ?? 'MISSING'} ms (cityBuckets=${ev.operationalMetricsRefreshed?.cityBucketRows ?? 'n/a'}, 阈值 ${report.worker.thresholdsMs.operationalMetricsRefreshed} ms)`,
  );
  lines.push(
    `  Worker worker_scan_completed:         ${ev.workerScanCompleted?.durationMs ?? 'MISSING'} ms (阈值 ${report.worker.thresholdsMs.workerScanCompleted} ms)`,
  );
  return lines.join('\n');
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
  runTestDbScript('prepare-test-db.mjs', childEnv);
  runTestDbScript('reset-test-db.mjs', childEnv);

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

    const baseEndpoints = [
      {
        name: 'notebook_entries_list_all',
        url: `${apiBase}/api/v1/memories/notebooks/spaces/${seeded.spaceId}/volumes/${seeded.volumeId}/entries?state=ALL`,
        routeTemplate:
          '/api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/entries?state=ALL',
        thresholdMs: config.thresholds.entriesP95Ms,
        maxBytes: config.thresholds.entriesMaxBytes,
      },
      {
        name: 'notebook_entries_list_chapter',
        url: `${apiBase}/api/v1/memories/notebooks/spaces/${seeded.spaceId}/volumes/${seeded.volumeId}/entries?state=PUBLISHED&chapterId=${seeded.chapterId}`,
        routeTemplate:
          '/api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId/entries?state=PUBLISHED&chapterId=:chapterId',
        thresholdMs: config.thresholds.apiP95Ms,
        maxBytes: null,
      },
      {
        name: 'notebook_volume_detail',
        url: `${apiBase}/api/v1/memories/notebooks/spaces/${seeded.spaceId}/volumes/${seeded.volumeId}`,
        routeTemplate: '/api/v1/memories/notebooks/spaces/:spaceId/volumes/:volumeId',
        thresholdMs: config.thresholds.apiP95Ms,
        maxBytes: null,
      },
      {
        name: 'post_office_summary',
        url: `${apiBase}/api/v1/post-office/summary`,
        routeTemplate: '/api/v1/post-office/summary',
        thresholdMs: config.thresholds.apiP95Ms,
        maxBytes: null,
      },
      {
        name: 'postcards_inbox_limit50',
        url: `${apiBase}/api/v1/postcards/inbox?limit=50&offset=0`,
        routeTemplate: '/api/v1/postcards/inbox?limit=50&offset=0',
        thresholdMs: config.thresholds.apiP95Ms,
        maxBytes: null,
      },
      {
        name: 'postcards_transit_limit50',
        url: `${apiBase}/api/v1/postcards/transit?limit=50&offset=0`,
        routeTemplate: '/api/v1/postcards/transit?limit=50&offset=0',
        thresholdMs: config.thresholds.apiP95Ms,
        maxBytes: null,
      },
      {
        name: 'postcards_archive_received_p1',
        url: `${apiBase}/api/v1/postcards/archive?direction=received&from=${encodeURIComponent(archiveFrom)}&to=${encodeURIComponent(archiveTo)}&limit=50`,
        routeTemplate: '/api/v1/postcards/archive?direction=received&from=:from&to=:to&limit=50',
        thresholdMs: config.thresholds.apiP95Ms,
        maxBytes: null,
      },
      {
        name: 'postcards_archive_sent_p1',
        url: `${apiBase}/api/v1/postcards/archive?direction=sent&from=${encodeURIComponent(archiveFrom)}&to=${encodeURIComponent(archiveTo)}&limit=50`,
        routeTemplate: '/api/v1/postcards/archive?direction=sent&from=:from&to=:to&limit=50',
        thresholdMs: config.thresholds.apiP95Ms,
        maxBytes: null,
      },
    ];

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
    const workerResult = await runWorkerOnce(childEnv, config.thresholds);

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
      runTestDbScript('reset-test-db.mjs', childEnv);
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

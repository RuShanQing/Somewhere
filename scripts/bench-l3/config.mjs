export function printHelp() {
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

export function parseCliArgs(argv) {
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

export function readIntOption(flags, cliKey, envKey, fallback, min) {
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

export function round1(value) {
  return Math.round(value * 10) / 10;
}

export function elapsedMs(startedAt) {
  return round1(Number(process.hrtime.bigint() - startedAt) / 1e6);
}

export function percentile(sorted, p) {
  if (sorted.length === 0) {
    return 0;
  }
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

export function formatSummaryTable(report) {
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

import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { elapsedMs, percentile, round1 } from './config.mjs';

export function sessionCookiePair(response, label) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  const match = cookies.find((item) => item.startsWith('user_token='));
  if (!match) {
    throw new Error(`${label} 未返回 user_token Cookie`);
  }
  return match.split(';')[0];
}

export async function waitForHealth(apiBase, isExited, attempts = 60) {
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

export async function stopChild(child, timeoutMs = 5000) {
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

export function runTestDbScript(scriptName, env, apiRoot) {
  const result = spawnSync(process.execPath, [`scripts/${scriptName}`], {
    cwd: apiRoot,
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(`${scriptName} 执行失败（exit ${result.status ?? 'null'}）`);
  }
}

export async function registerBenchmarkUser(apiBase, origin, nickname, cityId) {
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

export async function measureEndpoint(spec, cookie, warmup, samples) {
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

export async function runWorkerOnce(env, thresholds, apiRoot) {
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

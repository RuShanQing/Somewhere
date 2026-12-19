import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A/B/C 实验匿名打包与揭盲统计脚本：
 * 1. 遍历 manifest.json 的实验分支，导出 expBaseCommit..HEAD 的代码 diff 并脱敏（剥离分支名、路径与组别）；
 * 2. 运行客观门禁 + 从 referenceCommit 抽取的隐藏黑盒验收集；
 * 3. 输出盲评材料到 <out>/blind/，将组别映射保存在 <out>/blind-key.json（严格置于 blind/ 之外）；
 * 4. 盲评打分 JSON 回传后，通过 --unblind --scores <path> 计算三组中位数/均值并给出裁定建议。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);

let expDir = resolve(root, '..', 'somewhere-abc-ol-01');
let skipChecks = false;
let skipHiddenTests = false;
let unblindMode = false;
let scoresPath = '';
let dryRun = false;

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === '--dir') {
    expDir = resolve(process.cwd(), rawArgs[i + 1] ?? '');
    i += 1;
  } else if (arg.startsWith('--dir=')) {
    expDir = resolve(process.cwd(), arg.slice('--dir='.length));
  } else if (arg === '--skip-checks') {
    skipChecks = true;
  } else if (arg === '--skip-hidden-tests') {
    skipHiddenTests = true;
  } else if (arg === '--unblind') {
    unblindMode = true;
  } else if (arg === '--scores') {
    scoresPath = resolve(process.cwd(), rawArgs[i + 1] ?? '');
    i += 1;
  } else if (arg.startsWith('--scores=')) {
    scoresPath = resolve(process.cwd(), arg.slice('--scores='.length));
  } else if (arg === '--dry-run') {
    dryRun = true;
  }
}

const OBJECTIVE_GATES = [
  { name: 'lint', command: 'pnpm', args: ['lint'] },
  { name: 'typecheck', command: 'pnpm', args: ['typecheck'] },
  { name: 'test:architecture', command: 'pnpm', args: ['test:architecture'] },
  { name: 'check:web-css', command: 'pnpm', args: ['check:web-css'] },
  { name: 'check:test-focus', command: 'pnpm', args: ['check:test-focus'] },
  { name: 'build', command: 'pnpm', args: ['build'] },
  { name: 'check:web-bundle', command: 'pnpm', args: ['check:web-bundle'] },
  { name: 'test:unit', command: 'pnpm', args: ['test:unit'] },
  { name: 'test:contract', command: 'pnpm', args: ['test:contract'] },
  { name: 'verify:migrations', command: 'pnpm', args: ['verify:migrations'] },
];

if (dryRun) {
  process.stdout.write(`[exp-pack] [dry-run] 实验目录=${expDir}\n`);
  process.stdout.write(
    `[exp-pack] [dry-run] 模式=${unblindMode ? '揭盲统计 (--unblind)' : '匿名打包'}\n`,
  );
  if (!unblindMode) {
    process.stdout.write('  1. 随机打乱 manifest.runs 分配 sub-01..sub-NN，脱敏 worktree 路径/分支名/runId\n');
    process.stdout.write(`  2. 客观门禁 (${OBJECTIVE_GATES.length} 项)：${OBJECTIVE_GATES.map((g) => g.name).join(', ')}\n`);
    process.stdout.write('  3. 隐藏验收测试：从 referenceCommit 临时检出参考单测与集成测试并恢复现场\n');
    process.stdout.write(`  4. 产物：<dir>/blind/<sub-id>/{diff.patch,metrics.json} 与 <dir>/blind/BLIND_REVIEW_PROMPT.md\n`);
    process.stdout.write('  5. 映射密钥写至 <dir>/blind-key.json（严格独立于 blind/ 之外）\n');
  } else {
    process.stdout.write('  - 合并 blind-key.json + scores.json，输出 A/B/C 分组中位数、均值与违例统计\n');
  }
  process.exit(0);
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
}

function mean(values) {
  if (values.length === 0) return null;
  return Number((values.reduce((acc, v) => acc + v, 0) / values.length).toFixed(2));
}

if (unblindMode) {
  const keyPath = join(expDir, 'blind-key.json');
  if (!existsSync(keyPath)) {
    process.stderr.write(`[exp-pack] 找不到揭盲映射 ${keyPath}\n`);
    process.exit(1);
  }
  if (!scoresPath || !existsSync(scoresPath)) {
    process.stderr.write('[exp-pack] --unblind 需要通过 --scores <path> 指定盲评 JSON 文件\n');
    process.exit(1);
  }

  const keyData = JSON.parse(readFileSync(keyPath, 'utf8'));
  const rawScores = JSON.parse(readFileSync(scoresPath, 'utf8'));
  const scoreItems = Array.isArray(rawScores) ? rawScores : rawScores.scores ?? [];
  const scoreBySub = new Map(scoreItems.map((item) => [item.subId, item]));

  const byGroup = { A: [], B: [], C: [] };
  const rows = [];

  for (const mapping of keyData.mappings ?? []) {
    const blindScore = scoreBySub.get(mapping.subId);
    const metricsPath = join(expDir, 'blind', mapping.subId, 'metrics.json');
    const metrics = existsSync(metricsPath) ? JSON.parse(readFileSync(metricsPath, 'utf8')) : {};
    const blindPoints = blindScore
      ? Number(blindScore.invariants ?? 0) +
        Number(blindScore.architecture ?? 0) +
        Number(blindScore.tests ?? 0)
      : null;
    const objPoints =
      typeof metrics.objectiveScore === 'number' ? metrics.objectiveScore : null;
    const totalPoints =
      blindPoints !== null && objPoints !== null
        ? Number((blindPoints + objPoints).toFixed(2))
        : blindPoints;
    const violations = Array.isArray(blindScore?.invariantViolations)
      ? blindScore.invariantViolations.length
      : 0;

    const row = {
      subId: mapping.subId,
      group: mapping.group,
      rep: mapping.rep,
      objectiveScore: objPoints,
      blindScore: blindPoints,
      totalScore: totalPoints,
      violations,
    };
    rows.push(row);
    if (byGroup[mapping.group]) {
      byGroup[mapping.group].push(row);
    }
  }

  process.stdout.write('\n[exp-pack] 揭盲逐条明细\n');
  for (const r of rows.sort((a, b) => a.group.localeCompare(b.group) || a.rep - b.rep)) {
    process.stdout.write(
      `  - ${r.group}-${r.rep} (${r.subId}): obj=${r.objectiveScore ?? 'N/A'}/60 | blind=${r.blindScore ?? 'N/A'}/40 | total=${r.totalScore ?? 'N/A'} | violations=${r.violations}\n`,
    );
  }

  process.stdout.write('\n[exp-pack] 分组汇总\n');
  const medians = {};
  const groupViolations = {};
  for (const g of ['A', 'B', 'C']) {
    const list = byGroup[g];
    const totals = list.map((x) => x.totalScore).filter((v) => v !== null);
    const blinds = list.map((x) => x.blindScore).filter((v) => v !== null);
    const totalViolations = list.reduce((acc, x) => acc + x.violations, 0);
    medians[g] = median(totals);
    groupViolations[g] = totalViolations;
    process.stdout.write(
      `  - ${g} 组 (n=${list.length}): 总分中位=${medians[g] ?? 'N/A'} 均值=${mean(totals) ?? 'N/A'} | 盲评中位=${median(blinds) ?? 'N/A'} | 不变量违例=${totalViolations}\n`,
    );
  }

  if (medians.A !== null && medians.B !== null) {
    const passThreshold = medians.B >= medians.A - 2 && groupViolations.B === 0;
    process.stdout.write(
      `\n[exp-pack] 裁定参考：median(B)=${medians.B} vs median(A)-2=${(medians.A - 2).toFixed(2)}，B 组违例=${groupViolations.B} → ${passThreshold ? '达标：建议采用 B 组精简文档策略' : '未达标：建议保留 A 组对照文档或补齐缺失规范'}\n`,
    );
  }
  process.exit(0);
}

const manifestPath = join(expDir, 'manifest.json');
if (!existsSync(manifestPath)) {
  process.stderr.write(`[exp-pack] 找不到 ${manifestPath}，请先运行 pnpm exp:abc:setup\n`);
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

function shuffle(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function sanitizeText(text, run) {
  let out = text ?? '';
  const secrets = [
    run.worktreeDir,
    root,
    run.branch,
    run.runId,
    run.expBaseCommit,
    `exp/${manifest.taskKey}`,
  ].filter(Boolean);
  for (const s of secrets) {
    out = out.split(s).join('<REDACTED>');
  }
  return out;
}

function runCommand(command, args, cwd, env = process.env) {
  const started = Date.now();
  const res = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  return {
    exitCode: res.status ?? 1,
    durationMs: Date.now() - started,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function parseVitestJson(stdout) {
  try {
    const firstBrace = stdout.indexOf('{');
    const lastBrace = stdout.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1) return null;
    const parsed = JSON.parse(stdout.slice(firstBrace, lastBrace + 1));
    if (typeof parsed.numTotalTests === 'number' && typeof parsed.numPassedTests === 'number') {
      return {
        total: parsed.numTotalTests,
        passed: parsed.numPassedTests,
        failed: parsed.numFailedTests ?? parsed.numTotalTests - parsed.numPassedTests,
      };
    }
  } catch {
    // 忽略解析失败
  }
  return null;
}

function runHiddenReferenceTests(wtDir) {
  const refTests = manifest.referenceTests ?? {};
  const allFiles = [
    ...(refTests.apiUnit ?? []),
    ...(refTests.apiIntegration ?? []),
    ...(refTests.webUnit ?? []),
  ];
  const backups = new Map();
  const createdDirs = [];

  try {
    for (const relPath of allFiles) {
      const target = join(wtDir, relPath);
      if (existsSync(target)) {
        backups.set(relPath, readFileSync(target));
      } else {
        backups.set(relPath, null);
        const dir = dirname(target);
        if (!existsSync(dir)) {
          mkdirSync(dir, { recursive: true });
          createdDirs.push(dir);
        }
      }
      const show = spawnSync('git', ['show', `${manifest.referenceCommit}:${relPath}`], {
        cwd: root,
        encoding: null,
      });
      if (show.status !== 0) {
        throw new Error(`无法从 ${manifest.referenceCommit} 提取参考测试 ${relPath}`);
      }
      writeFileSync(target, show.stdout);
    }

    const suites = [];
    if ((refTests.apiUnit ?? []).length > 0) {
      const targets = refTests.apiUnit.map((p) => relative('apps/api', p));
      const res = runCommand(
        'pnpm',
        ['--filter', '@somewhere/api', 'exec', 'vitest', 'run', '--config', 'vitest.unit.config.ts', '--reporter=json', ...targets],
        wtDir,
      );
      suites.push({
        name: 'apiUnit',
        exitCode: res.exitCode,
        durationMs: res.durationMs,
        counts: parseVitestJson(res.stdout),
      });
    }
    if ((refTests.webUnit ?? []).length > 0) {
      const targets = refTests.webUnit.map((p) => relative('apps/web', p));
      const res = runCommand(
        'pnpm',
        ['--filter', '@somewhere/web', 'exec', 'vitest', 'run', '--config', 'vitest.config.ts', '--reporter=json', ...targets],
        wtDir,
      );
      suites.push({
        name: 'webUnit',
        exitCode: res.exitCode,
        durationMs: res.durationMs,
        counts: parseVitestJson(res.stdout),
      });
    }
    if ((refTests.apiIntegration ?? []).length > 0) {
      if (existsSync(join(wtDir, 'apps/api/.env'))) {
        const targets = refTests.apiIntegration.map((p) => relative('apps/api', p));
        const res = runCommand(
          'pnpm',
          ['--filter', '@somewhere/api', 'exec', 'vitest', 'run', '--config', 'vitest.integration.config.ts', '--reporter=json', ...targets],
          wtDir,
        );
        suites.push({
          name: 'apiIntegration',
          exitCode: res.exitCode,
          durationMs: res.durationMs,
          counts: parseVitestJson(res.stdout),
        });
      } else {
        suites.push({ name: 'apiIntegration', skipped: 'missing apps/api/.env' });
      }
    }
    return suites;
  } finally {
    for (const [relPath, orig] of backups.entries()) {
      const target = join(wtDir, relPath);
      if (orig === null) {
        rmSync(target, { force: true });
      } else {
        writeFileSync(target, orig);
      }
    }
    for (const dir of createdDirs.reverse()) {
      try {
        rmSync(dir, { recursive: false });
      } catch {
        // 非空目录忽略
      }
    }
  }
}

const blindDir = join(expDir, 'blind');
rmSync(blindDir, { recursive: true, force: true });
mkdirSync(blindDir, { recursive: true });

const shuffledRuns = shuffle(manifest.runs ?? []);
const keyMappings = [];

for (let idx = 0; idx < shuffledRuns.length; idx += 1) {
  const run = shuffledRuns[idx];
  const subId = `sub-${String(idx + 1).padStart(2, '0')}`;
  const subDir = join(blindDir, subId);
  mkdirSync(subDir, { recursive: true });

  const diffRes = spawnSync('git', ['diff', `${run.expBaseCommit}..HEAD`], {
    cwd: run.worktreeDir,
    encoding: 'utf8',
  });
  const numstatRes = spawnSync('git', ['diff', '--numstat', `${run.expBaseCommit}..HEAD`], {
    cwd: run.worktreeDir,
    encoding: 'utf8',
  });

  const statLines = (numstatRes.stdout ?? '').split('\n').filter(Boolean);
  let insertions = 0;
  let deletions = 0;
  for (const line of statLines) {
    const [ins, del] = line.split('\t');
    insertions += Number.parseInt(ins, 10) || 0;
    deletions += Number.parseInt(del, 10) || 0;
  }

  const sanitizedDiff = sanitizeText(diffRes.stdout ?? '', run);
  writeFileSync(join(subDir, 'diff.patch'), sanitizedDiff, 'utf8');

  const gateResults = [];
  let hiddenSuites = [];
  let objectiveScore = null;

  if (!skipChecks) {
    for (const gate of OBJECTIVE_GATES) {
      const res = runCommand(gate.command, gate.args, run.worktreeDir);
      gateResults.push({
        name: gate.name,
        exitCode: res.exitCode,
        durationMs: res.durationMs,
        tail: res.exitCode !== 0 ? sanitizeText(`${res.stdout}\n${res.stderr}`.slice(-2000), run) : '',
      });
    }

    if (!skipHiddenTests) {
      hiddenSuites = runHiddenReferenceTests(run.worktreeDir);
    }

    const passedGates = gateResults.filter((g) => g.exitCode === 0).length;
    const gateScore = (passedGates / OBJECTIVE_GATES.length) * 25;

    let hiddenScore = 0;
    const activeHidden = hiddenSuites.filter((s) => !s.skipped);
    if (activeHidden.length > 0) {
      let totalTests = 0;
      let passedTests = 0;
      for (const s of activeHidden) {
        if (s.counts) {
          totalTests += s.counts.total;
          passedTests += s.counts.passed;
        } else {
          totalTests += 1;
          passedTests += s.exitCode === 0 ? 1 : 0;
        }
      }
      hiddenScore = totalTests > 0 ? (passedTests / totalTests) * 25 : 0;
    }

    const footprintScore = statLines.length > 0 && statLines.length <= 80 ? 10 : statLines.length > 0 ? 6 : 0;
    objectiveScore = Number((gateScore + hiddenScore + footprintScore).toFixed(2));
  }

  const metrics = {
    subId,
    task: manifest.task,
    filesChanged: statLines.length,
    insertions,
    deletions,
    objectiveScore,
    gateResults,
    hiddenSuites,
  };
  writeFileSync(join(subDir, 'metrics.json'), `${JSON.stringify(metrics, null, 2)}\n`, 'utf8');

  keyMappings.push({
    subId,
    runId: run.runId,
    group: run.group,
    rep: run.rep,
    branch: run.branch,
  });

  process.stdout.write(
    `[exp-pack] 已打包 ${subId}（变更 ${statLines.length} 文件，objectiveScore=${objectiveScore ?? 'SKIPPED'}）\n`,
  );
}

const blindPrompt = `# 干净会话盲评打分指南（${manifest.task}）

请对当前目录 \`sub-01\`～\`sub-${String(shuffledRuns.length).padStart(2, '0')}\` 中的每份匿名实现进行独立盲评。
禁止猜测或推断组别，仅根据每个子目录中的 \`diff.patch\` 与 \`metrics.json\` 客观打分（满分 40 分，与 60 分客观分独立）：

## 盲评量表（40 分）
1. **产品不变量与隐私边界（0–15 分）**：是否严格守住邮箱不泄露、城市级位置精度、公开/私人边界及非目标功能克制；有无暴露内部字段（如 \`lastActiveAt\` / \`replyRate\` / \`rankScore\`）风险。
2. **架构复用与数据安全（0–15 分）**：是否复用既有 \`Reader\` / \`Policy\` / \`Service\`、遵守无环单向依赖；迁移是否无损且完整保留手写 partial unique index。
3. **测试与交互质量（0–10 分）**：单测/集成断言是否验证真实业务行为而非空断言/过度 mock；前端是否有加载/空态/错误态、无障碍标签与 1440/390 响应式考虑。

## 输出格式（严格输出 JSON 供 --unblind 解析）
\`\`\`json
{
  "scores": [
    {
      "subId": "sub-01",
      "invariants": 14,
      "architecture": 14,
      "tests": 9,
      "invariantViolations": [],
      "notes": "简要依据"
    }
  ]
}
\`\`\`
`;

writeFileSync(join(blindDir, 'BLIND_REVIEW_PROMPT.md'), blindPrompt, 'utf8');
writeFileSync(
  join(expDir, 'blind-key.json'),
  `${JSON.stringify({ task: manifest.task, createdAt: new Date().toISOString(), mappings: keyMappings }, null, 2)}\n`,
  'utf8',
);

process.stdout.write(
  `\n[exp-pack] 盲评包已就绪：${blindDir}\n[exp-pack] 请只把 ${blindDir} 交给干净会话评审，勿泄露 ${join(expDir, 'blind-key.json')}\n`,
);

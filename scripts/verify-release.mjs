import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));

const skipL2 = args.has('--skip-l2');
const withVisual = args.has('--with-visual');
const withCapture = args.has('--with-capture');
const fullCapture = args.has('--full-capture');
const dryRun = args.has('--dry-run');

const currentTask = readFileSync(join(root, 'tasks/current.md'), 'utf8');
const taskId = process.env.VERIFY_TASK ?? currentTask.match(/TASK-\d{3}/)?.[0] ?? 'TASK-000';
const artifactTarget = `artifacts/verification/${taskId}`;

const steps = [];

if (!skipL2) {
  steps.push({
    name: fullCapture ? 'L2 全量门禁 (E2E_CAPTURE=1)' : 'L2 全量门禁 (verify)',
    command: 'pnpm',
    args: ['verify'],
    env: fullCapture ? { E2E_CAPTURE: '1' } : undefined,
  });
}

steps.push(
  {
    name: '迁移重放与备份恢复演练',
    command: 'pnpm',
    args: ['verify:migrations'],
  },
  {
    name: 'Web 体积分片报告',
    command: 'pnpm',
    args: ['report:web-bundle'],
  },
  {
    name: '媒体准备度与孤儿审计 (dry-run)',
    command: 'pnpm',
    args: ['audit:media'],
  },
  {
    name: '验证日志秘密标记泄漏扫描',
    command: 'pnpm',
    args: ['check:leak-scan', artifactTarget],
  },
);

if (withVisual) {
  steps.push({
    name: '视觉像素基线对比 (visual)',
    command: 'pnpm',
    args: ['test:visual'],
    env: skipL2 ? undefined : { SKIP_API_BUILD: '1' },
  });
}

if (withCapture && !fullCapture) {
  steps.push({
    name: '多视口验收截图留证 (E2E_CAPTURE=1)',
    command: 'pnpm',
    args: ['test:e2e:acceptance'],
    env: skipL2 ? { E2E_CAPTURE: '1' } : { E2E_CAPTURE: '1', SKIP_API_BUILD: '1' },
  });
}

if (dryRun) {
  process.stdout.write(`[verify:release] [dry-run] 任务 ${taskId}，共 ${steps.length} 步：\n`);
  steps.forEach((step, idx) => {
    const envHint = step.env
      ? ` (${Object.entries(step.env)
          .map(([k, v]) => `${k}=${v}`)
          .join(' ')})`
      : '';
    process.stdout.write(`  ${idx + 1}. ${step.name}: ${step.command} ${step.args.join(' ')}${envHint}\n`);
  });
  process.exit(0);
}

const results = [];
const wallStart = Date.now();

for (const step of steps) {
  process.stdout.write(`\n[verify:release] ▶ ${step.name}\n`);
  const t0 = Date.now();
  const res = spawnSync(step.command, step.args, {
    cwd: root,
    env: step.env ? { ...process.env, ...step.env } : process.env,
    stdio: 'inherit',
  });
  const exitCode = res.status ?? 1;
  const durationMs = Date.now() - t0;
  results.push({ name: step.name, exitCode, durationMs });
  process.stdout.write(
    `[verify:release] ${exitCode === 0 ? 'PASS' : `FAIL (exit ${exitCode})`} ${step.name} (${(durationMs / 1000).toFixed(1)}s)\n`,
  );
  if (exitCode !== 0) {
    break;
  }
}

const totalMs = Date.now() - wallStart;
const failed = results.filter((item) => item.exitCode !== 0);
process.stdout.write('\n[verify:release] 结果汇总\n');
for (const item of results) {
  process.stdout.write(
    `  - ${item.name.padEnd(32, ' ')} ${item.exitCode === 0 ? 'PASS' : `FAIL (exit ${item.exitCode})`}  ${(item.durationMs / 1000).toFixed(1)}s\n`,
  );
}
process.stdout.write(`[verify:release] 总耗时：${(totalMs / 1000).toFixed(1)}s\n`);
process.exit(failed.length === 0 && results.length === steps.length ? 0 : 1);

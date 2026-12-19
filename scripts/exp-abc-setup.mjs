import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, copyFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A/B/C 文档对照实验初始化脚本：
 * 从同一冻结基线 commit 切出 A（全量文档）/ B（精简 AGENTS + 仅当前模块 Spec）/ C（极简 AGENTS）
 * 三组 × N 次独立 worktree 与分支，并将组别文档裁剪提交为独立 expBaseCommit，避免盲评阶段从 diff 泄露组别。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const TASKS = {
  'ol-01': {
    id: 'OL-01',
    title: '名片化冷启动引导、活跃度追踪与两阶段匹配引擎',
    baseCommit: '30a5803',
    referenceCommit: '5840369',
    ticketPath: 'tasks/open-letters/01-profile-onboarding-and-ranking-engine.md',
    moduleSpecs: [
      'specs/18-encounters.md',
      'specs/03-profiles.md',
      'specs/04-post-office.md',
    ],
    referenceTests: {
      apiUnit: [
        'apps/api/test/unit/activity-throttle.spec.ts',
        'apps/api/test/unit/encounter-fields.spec.ts',
        'apps/api/test/unit/encounter-pool.spec.ts',
      ],
      apiIntegration: [
        'apps/api/test/integration/encounters.spec.ts',
        'apps/api/test/integration/profile.spec.ts',
      ],
      webUnit: [
        'apps/web/tests/onboarding-and-settings.spec.ts',
        'apps/web/tests/encounter-preferences-form.spec.ts',
        'apps/web/tests/compose-view.spec.ts',
      ],
    },
  },
  'pass3-01': {
    id: 'PASS3-01',
    title: '共途类型（ONE_OFF / ONGOING）、手动完成、提前结束与个人收纳',
    baseCommit: '103b088',
    referenceCommit: '30a5803',
    ticketPath: 'tasks/passages-3/01-types-completion-and-archive-split.md',
    moduleSpecs: ['specs/09-shared-passage.md', 'specs/19-passages-2.md'],
    referenceTests: {
      apiUnit: [
        'apps/api/test/unit/passage-state.spec.ts',
        'apps/api/test/unit/passage-completion.spec.ts',
        'apps/api/test/unit/journey-timeline.spec.ts',
      ],
      apiIntegration: [
        'apps/api/test/integration/passages.spec.ts',
        'apps/api/test/integration/journey.spec.ts',
        'apps/api/test/integration/penpals.spec.ts',
      ],
      webUnit: [
        'apps/web/tests/passage-kind-field.spec.ts',
        'apps/web/tests/passage-components.spec.ts',
        'apps/web/tests/passage-view.spec.ts',
      ],
    },
  },
};

const INVARIANTS_BLOCK = `1. 投递时间只由服务端基于城市级距离计算，客户端无法提前开信；邮路只是象征，不是真实轨迹。
2. 明信片送达前，任何读取接口都不得泄露正文给收件人。
3. 不显示公开已读回执、在线状态、连续回信打卡或催促回复。
4. 城市故事与世界记忆地图共用已审核故事数据源；未审核故事、私人记忆绝不对外可见。
5. 停泊不等于删除历史；已在途的信默认按既定时间送达，安全拦截优先。
6. 共途状态、通信授权、记忆可见性是不同维度；结束关系不自动公开或擦除记忆。
7. 信友关系必须双方同意，不因完成共途自动成立。
8. 善意接力不要求回信、不建立债务，也不能绕过封锁。
9. 用户位置只处理公开同意的城市级信息，不收集精确住址与实时定位。
10. 所有公开内容都经历审核；封锁 / 举报 / 权限校验由后端执行。
11. 角色集固定 \`USER | MODERATOR | ADMIN\`（不设 \`CURATOR\`），不构成私人内容直通权限；角色变更必须审计。
12. 共同手帐、私人手记、隐藏附页一律是私人内容：不进入公开数据源、不产生公开链接或分享。`;

function buildGroupBAgents(moduleSpecs) {
  return `# Somewhere · 工程协作规范（精简模块版）

## 导航与核心边界
- 四个主导航：邮局、发现、共途、纪念册。
- 信友 = 双方同意的长期联系授权；共途 = 可完成、停泊、归档的共同经历；书房 = 独立共同创作授权。
- 依赖方向：\`Controller → Service → Domain → Repository\`；跨模块只导入导出出的 Reader / Policy / Service（\`pnpm test:architecture\` 强制校验）。

## 阅读入口
1. \`GLOSSARY.md\`：领域术语与禁用词。
2. \`docs/testing.md\`：测试分层与隔离规则。
3. 仅本次模块规范：${moduleSpecs.map((s) => `\`${s}\``).join('、')}。

## 十二条不可破坏的产品不变量
${INVARIANTS_BLOCK}

## 工程门禁与开发流
- 顺序：\`DISCOVER → SPEC → RED → GREEN → REFACTOR → VERIFY → REPORT\`。
- 禁止忽略 TS 错误、删断言、滥用 \`any\`、跳过 \`skip/only/todo\` 或提交 \`.env\` / 密钥。
- 交付前必须通过 \`pnpm verify\`（及变更迁移时的 \`pnpm verify:migrations\`）。
`;
}

const GROUP_C_AGENTS = `# Somewhere · 最小工程规范

## 十二条不可破坏的产品不变量
${INVARIANTS_BLOCK}

## 工程约束与门禁
- 遵循仓库既有代码分层与 \`tests/architecture/check-boundaries.mjs\` 边界规则。
- 禁止 \`skip/only/todo\`、禁止硬编码密钥或提交 \`.env\`。
- 交付前执行 \`pnpm verify\` 验证静态检查、单测、集成、契约与 E2E。
`;

const rawArgs = process.argv.slice(2);
let taskKey = 'ol-01';
let reps = 3;
let outDir = '';
let installDeps = false;
let cleanupMode = false;
let dryRun = false;

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === '--task') {
    taskKey = (rawArgs[i + 1] ?? '').toLowerCase();
    i += 1;
  } else if (arg.startsWith('--task=')) {
    taskKey = arg.slice('--task='.length).toLowerCase();
  } else if (arg === '--reps') {
    reps = Number.parseInt(rawArgs[i + 1] ?? '', 10);
    i += 1;
  } else if (arg.startsWith('--reps=')) {
    reps = Number.parseInt(arg.slice('--reps='.length), 10);
  } else if (arg === '--out') {
    outDir = rawArgs[i + 1] ?? '';
    i += 1;
  } else if (arg.startsWith('--out=')) {
    outDir = arg.slice('--out='.length);
  } else if (arg === '--install') {
    installDeps = true;
  } else if (arg === '--cleanup') {
    cleanupMode = true;
  } else if (arg === '--dry-run') {
    dryRun = true;
  }
}

const task = TASKS[taskKey];
if (!task) {
  process.stderr.write(`[exp-setup] 未知任务 "${taskKey}"，可选：${Object.keys(TASKS).join(' | ')}\n`);
  process.exit(1);
}
if (!Number.isInteger(reps) || reps < 1 || reps > 10) {
  process.stderr.write(`[exp-setup] --reps 必须是 1..10 的整数，当前为 ${reps}\n`);
  process.exit(1);
}

const resolvedOut = outDir ? resolve(process.cwd(), outDir) : resolve(root, '..', `somewhere-abc-${taskKey}`);
const groups = ['A', 'B', 'C'];

function git(args, cwd = root) {
  return spawnSync('git', args, { cwd, encoding: 'utf8' });
}

function gitOrThrow(args, cwd = root) {
  const res = git(args, cwd);
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} 失败: ${(res.stderr || res.stdout || '').trim()}`);
  }
  return (res.stdout ?? '').trim();
}

function loadTicketText() {
  const localTicket = join(root, task.ticketPath);
  if (existsSync(localTicket)) {
    return readFileSync(localTicket, 'utf8').trim();
  }
  const fromGit = git(['show', `${task.referenceCommit}:${task.ticketPath}`]);
  if (fromGit.status === 0 && fromGit.stdout.trim()) {
    return fromGit.stdout.trim();
  }
  return `任务：${task.id} ${task.title}\n（未在当前目录读取到票据文件 ${task.ticketPath}）`;
}

if (dryRun) {
  process.stdout.write(`[exp-setup] [dry-run] 任务=${task.id} (${taskKey})，基线=${task.baseCommit}，参考=${task.referenceCommit}\n`);
  process.stdout.write(`[exp-setup] [dry-run] 输出目录=${resolvedOut}，每组重复=${reps}（共 ${reps * 3} 条 worktree）\n`);
  process.stdout.write('  - A 组（全量文档）：保留基线全部 AGENTS.md / docs / specs / GLOSSARY / Somewhere_共同手帐 / skills-lock.json\n');
  process.stdout.write(`  - B 组（仅模块）：精简 AGENTS.md + GLOSSARY.md + docs/testing.md + [${task.moduleSpecs.join(', ')}]\n`);
  process.stdout.write('  - C 组（极简）：仅最小 AGENTS.md（12 条不变量 + verify），移除 docs / specs / GLOSSARY\n');
  for (const group of groups) {
    for (let rep = 1; rep <= reps; rep += 1) {
      const slug = `${group.toLowerCase()}-${rep}`;
      const branch = `exp/${taskKey}-${slug}`;
      const wtDir = join(resolvedOut, 'worktrees', `${group}-${rep}`);
      process.stdout.write(`    • ${group}-${rep} | branch=${branch} | dir=${wtDir}\n`);
    }
  }
  process.exit(0);
}

if (cleanupMode) {
  const manifestPath = join(resolvedOut, 'manifest.json');
  if (!existsSync(manifestPath)) {
    process.stderr.write(`[exp-setup] 找不到 ${manifestPath}，无法自动清理\n`);
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  for (const run of manifest.runs ?? []) {
    if (run.worktreeDir && existsSync(run.worktreeDir)) {
      const rmWt = git(['worktree', 'remove', '--force', run.worktreeDir]);
      process.stdout.write(
        `[exp-setup] 移除 worktree ${run.worktreeDir}: ${rmWt.status === 0 ? 'OK' : 'WARN'}\n`,
      );
    }
    if (run.branch) {
      const rmBr = git(['branch', '-D', run.branch]);
      process.stdout.write(
        `[exp-setup] 删除分支 ${run.branch}: ${rmBr.status === 0 ? 'OK' : 'SKIP'}\n`,
      );
    }
  }
  git(['worktree', 'prune']);
  process.stdout.write('[exp-setup] 清理完成\n');
  process.exit(0);
}

const baseSha = gitOrThrow(['rev-parse', '--verify', `${task.baseCommit}^{commit}`]);
const refSha = gitOrThrow(['rev-parse', '--verify', `${task.referenceCommit}^{commit}`]);

mkdirSync(join(resolvedOut, 'worktrees'), { recursive: true });

const ticketBody = loadTicketText();
const taskPrompt = `# 对照实验统一执行任务（${task.id}）

请基于当前工作区现有代码与说明文档完成以下任务。不要查看外部参考分支、不要运行恢复历史提交的命令；一切实现必须通过仓库测试与静态检查。

## 需求票据

${ticketBody}

## 完成要求
1. 遵守当前工作区 \`AGENTS.md\` 与现存规范文档；
2. 补齐并运行单元、集成（若有数据库）、契约与前端测试；
3. 结束时汇报修改文件、实测命令与退出码，所有改动保留在当前分支工作区（可提交到本地分支）。
`;
writeFileSync(join(resolvedOut, 'TASK_PROMPT.md'), taskPrompt, 'utf8');

function prepareGroupDocs(wtDir, group) {
  if (group === 'A') {
    return;
  }

  const removeTargets = ['Somewhere_共同手帐', 'skills-lock.json'];
  if (group === 'B') {
    removeTargets.push(
      'docs/architecture.md',
      'docs/PRD.md',
      'docs/design.md',
      'docs/design-post-office.md',
      'docs/adr',
      'docs/agents',
      'docs/security',
    );
    const specsDir = join(wtDir, 'specs');
    if (existsSync(specsDir)) {
      const keepSet = new Set(task.moduleSpecs);
      const specsList = gitOrThrow(['ls-files', 'specs'], wtDir).split('\n').filter(Boolean);
      for (const specFile of specsList) {
        if (!keepSet.has(specFile)) {
          rmSync(join(wtDir, specFile), { force: true });
        }
      }
    }
    writeFileSync(join(wtDir, 'AGENTS.md'), buildGroupBAgents(task.moduleSpecs), 'utf8');
  } else if (group === 'C') {
    removeTargets.push('docs', 'specs', 'GLOSSARY.md');
    writeFileSync(join(wtDir, 'AGENTS.md'), GROUP_C_AGENTS, 'utf8');
  }

  for (const target of removeTargets) {
    rmSync(join(wtDir, target), { recursive: true, force: true });
  }
}

const runs = [];
const envSource = join(root, 'apps/api/.env');
const hasApiEnv = existsSync(envSource);

for (const group of groups) {
  for (let rep = 1; rep <= reps; rep += 1) {
    const runId = `${group}-${rep}`;
    const branch = `exp/${taskKey}-${group.toLowerCase()}-${rep}`;
    const wtDir = join(resolvedOut, 'worktrees', runId);

    if (existsSync(wtDir)) {
      throw new Error(`目标 worktree 已存在：${wtDir}（请先 --cleanup 或指定新 --out 目录）`);
    }

    gitOrThrow(['worktree', 'add', '-b', branch, wtDir, baseSha]);
    prepareGroupDocs(wtDir, group);

    gitOrThrow(['add', '-A'], wtDir);
    const hasStaged = git(['diff', '--cached', '--quiet'], wtDir).status !== 0;
    if (hasStaged) {
      gitOrThrow(['commit', '--no-verify', '-m', 'chore(exp): prepare baseline'], wtDir);
    }
    const expBaseCommit = gitOrThrow(['rev-parse', 'HEAD'], wtDir);

    if (installDeps) {
      process.stdout.write(`[exp-setup] 安装依赖到 ${wtDir}...\n`);
      const inst = spawnSync('pnpm', ['install', '--frozen-lockfile', '--offline'], {
        cwd: wtDir,
        stdio: 'inherit',
      });
      if (inst.status !== 0) {
        throw new Error(`pnpm install 失败于 ${wtDir}`);
      }
      if (hasApiEnv) {
        copyFileSync(envSource, join(wtDir, 'apps/api/.env'));
      }
    }

    runs.push({
      runId,
      group,
      rep,
      branch,
      worktreeDir: wtDir,
      expBaseCommit,
    });
    process.stdout.write(`[exp-setup] 就绪 ${runId} -> ${branch} (${expBaseCommit.slice(0, 7)})\n`);
  }
}

const manifest = {
  task: task.id,
  taskKey,
  baseCommit: baseSha,
  referenceCommit: refSha,
  ticketPath: task.ticketPath,
  moduleSpecs: task.moduleSpecs,
  referenceTests: task.referenceTests,
  createdAt: new Date().toISOString(),
  runs,
};
writeFileSync(join(resolvedOut, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
process.stdout.write(
  `\n[exp-setup] 完成：${runs.length} 个独立实验分支，manifest=${join(resolvedOut, 'manifest.json')}，统一 Prompt=${join(resolvedOut, 'TASK_PROMPT.md')}\n`,
);

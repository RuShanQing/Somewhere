import { basename } from 'node:path';
import { curate, verifyCandidate } from '../modules/literature/source/curator';
import { isCuratorError } from '../modules/literature/source/source-errors';

interface CliOptions {
  verify: boolean;
  root: string | null;
  manifest: string | null;
  workId: string | null;
}

class UsageError extends Error {}

export function runCuratorCli(argv: readonly string[]): number {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    const message = error instanceof Error ? error.message : '参数错误';
    process.stderr.write(`literature curator: ${message}\n`);
    return 2;
  }

  if (options.root === null) {
    process.stderr.write('literature curator: 缺少 --root\n');
    return 2;
  }

  try {
    if (options.verify) {
      if (options.workId === null) {
        process.stderr.write('literature curator: verify 需要 --work-id\n');
        return 2;
      }
      const result = verifyCandidate(options.root, options.workId);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return result.matched && !result.candidateModified ? 0 : 1;
    }

    if (options.manifest === null) {
      process.stderr.write('literature curator: 缺少 --manifest\n');
      return 2;
    }

    const summary = curate({ root: options.root, manifestPath: options.manifest });
    const output = {
      root: summary.root,
      manifestPath: summary.manifestPath,
      generatedAt: summary.generatedAt,
      failed: summary.failed,
      items: summary.items.map((item) => ({
        workId: item.workId,
        status: item.status,
        candidatePath: item.candidatePath,
        sourceRecordPath: item.sourceRecordPath,
        issues: item.issues.map((issue) => issue.code),
        duplicates: item.duplicates.map((duplicate) => duplicate.kind),
      })),
    };
    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
    return summary.failed ? 1 : 0;
  } catch (error) {
    const code = isCuratorError(error) ? error.code : 'SOURCE_PARSE_FAILED';
    const message = error instanceof Error ? error.message : '未知错误';
    process.stderr.write(`${JSON.stringify({ error: code, message })}\n`);
    return 1;
  }
}

function parseArgs(argv: readonly string[]): CliOptions {
  const options: CliOptions = { verify: false, root: null, manifest: null, workId: null };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === undefined) {
      continue;
    }

    if (argument === '--verify') {
      options.verify = true;
      continue;
    }

    const [flag, inlineValue] = splitFlag(argument);
    if (flag === '--root' || flag === '--manifest' || flag === '--work-id') {
      const value = inlineValue ?? argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new UsageError(`${flag} 缺少值`);
      }
      if (inlineValue === undefined) {
        index += 1;
      }
      if (flag === '--root') {
        options.root = value;
      } else if (flag === '--manifest') {
        options.manifest = value;
      } else {
        options.workId = value;
      }
      continue;
    }

    throw new UsageError(`未知参数：${argument}`);
  }

  return options;
}

function splitFlag(argument: string): [string, string | undefined] {
  const separator = argument.indexOf('=');
  if (separator < 0) {
    return [argument, undefined];
  }
  return [argument.slice(0, separator), argument.slice(separator + 1)];
}

const entry = process.argv[1];
if (entry !== undefined && basename(entry) === 'curate-literature.js') {
  process.exitCode = runCuratorCli(process.argv.slice(2));
}

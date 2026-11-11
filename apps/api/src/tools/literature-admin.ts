import 'dotenv/config';
import 'reflect-metadata';
import { basename } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { isApprovalError } from '../modules/literature/approval/approval-errors';
import { LiteratureAdminService } from '../modules/literature/approval/literature-admin.service';
import type { LiteratureRegistry } from '../modules/literature/approval/literature-registry';
import { LiteratureAdminRepository } from '../modules/literature/repositories/literature-admin.repository';

type Command = 'check' | 'approve' | 'withdraw';

interface CliOptions {
  command: Command;
  root: string | null;
  workId: string | null;
  by: string | null;
  reason: string | null;
  replace: boolean;
  confirm: boolean;
}

class UsageError extends Error {}

const NO_DATABASE: LiteratureRegistry = {
  applyApproval: async () => {
    throw new Error('check 不写数据库');
  },
  rollbackApproval: async () => {
    throw new Error('check 不写数据库');
  },
  applyWithdrawal: async () => {
    throw new Error('check 不写数据库');
  },
};

export async function runLiteratureAdminCli(argv: readonly string[]): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(
      `literature admin: ${error instanceof Error ? error.message : '参数错误'}\n`,
    );
    return 2;
  }

  if (options.root === null || options.workId === null) {
    process.stderr.write('literature admin: 需要 --root 与 --work-id\n');
    return 2;
  }

  if (options.command === 'check') {
    const result = new LiteratureAdminService(NO_DATABASE).check(options.root, options.workId);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.ok ? 0 : 1;
  }

  if (!options.confirm) {
    process.stderr.write('literature admin: 正式操作必须由人类维护者添加 --confirm\n');
    return 2;
  }
  if (options.by === null) {
    process.stderr.write('literature admin: 需要 --by 署名人类维护者\n');
    return 2;
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    const service = new LiteratureAdminService(app.get(LiteratureAdminRepository));

    if (options.command === 'approve') {
      const result = await service.approve({
        root: options.root,
        workId: options.workId,
        approvedBy: options.by,
        replace: options.replace,
      });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return 0;
    }

    if (options.reason === null) {
      process.stderr.write('literature admin: 撤回必须提供 --reason\n');
      return 2;
    }

    const result = await service.withdraw({
      root: options.root,
      workId: options.workId,
      actor: options.by,
      reason: options.reason,
    });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return 0;
  } catch (error) {
    const code = isApprovalError(error) ? error.code : 'APPROVAL_DB_FAILED';
    const message = error instanceof Error ? error.message : '未知错误';
    process.stderr.write(
      `${JSON.stringify({
        error: code,
        message,
        dbBlocked: isApprovalError(error) ? error.dbBlocked ?? false : false,
      })}\n`,
    );
    return 1;
  } finally {
    await app.close();
  }
}

function parseArgs(argv: readonly string[]): CliOptions {
  const first = argv[0];
  if (first !== 'check' && first !== 'approve' && first !== 'withdraw') {
    throw new UsageError('命令必须是 check / approve / withdraw');
  }

  const options: CliOptions = {
    command: first,
    root: null,
    workId: null,
    by: null,
    reason: null,
    replace: false,
    confirm: false,
  };

  for (let index = 1; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === undefined) {
      continue;
    }
    if (argument === '--replace') {
      options.replace = true;
      continue;
    }
    if (argument === '--confirm') {
      options.confirm = true;
      continue;
    }

    const [flag, inline] = splitFlag(argument);
    if (flag !== '--root' && flag !== '--work-id' && flag !== '--by' && flag !== '--reason') {
      throw new UsageError(`未知参数：${argument}`);
    }
    const value = inline ?? argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new UsageError(`${flag} 缺少值`);
    }
    if (inline === undefined) {
      index += 1;
    }

    if (flag === '--root') {
      options.root = value;
    } else if (flag === '--work-id') {
      options.workId = value;
    } else if (flag === '--by') {
      options.by = value;
    } else {
      options.reason = value;
    }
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
if (entry !== undefined && basename(entry) === 'literature-admin.js') {
  void runLiteratureAdminCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}

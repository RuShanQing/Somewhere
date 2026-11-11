import { randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  APPROVALS_SCHEMA_VERSION,
  parseApprovals,
  type LiteratureApprovals,
} from '../domain/literature-approvals';
import { LiteratureContractError } from '../domain/literature-errors';
import { ApprovalError } from './approval-errors';
import { assertExistingFileInside, assertWritableInside, resolveInside } from './path-guard';

export const APPROVALS_FILE = 'approvals.json';
const LOCK_FILE = 'review/.approvals.lock';
const LOCK_STALE_MS = 30_000;

export interface ApprovalsSnapshot {
  data: LiteratureApprovals;
  raw: string;
  exists: boolean;
}

/** 读取并校验统一审批清单；不存在时返回空清单（第一次批准会创建）。 */
export function readApprovals(root: string): ApprovalsSnapshot {
  const absolute = resolveInside(root, APPROVALS_FILE, '审批清单');
  if (!existsSync(absolute)) {
    return {
      data: { schemaVersion: APPROVALS_SCHEMA_VERSION, approvals: [], withdrawals: [] },
      raw: '',
      exists: false,
    };
  }

  assertExistingFileInside(root, absolute, '审批清单');
  const raw = readFileSync(absolute, 'utf8');

  try {
    return { data: parseApprovals(raw), raw, exists: true };
  } catch (error) {
    if (error instanceof LiteratureContractError) {
      throw new ApprovalError('APPROVAL_METADATA_INVALID', `审批清单不合法：${error.code}`, {
        detail: error.message,
      });
    }
    throw error;
  }
}

/**
 * 原子写入：同目录临时文件 + fsync + rename。
 *
 * 中断只会留下一个可忽略的临时文件，目标文件在 rename 前保持原样。
 * `beforeRename` 仅用于测试中断路径。
 */
export function writeApprovalsAtomic(
  root: string,
  data: LiteratureApprovals,
  options: { beforeRename?: () => void } = {},
): string {
  const absolute = resolveInside(root, APPROVALS_FILE, '审批清单');
  mkdirSync(dirname(absolute), { recursive: true });
  assertWritableInside(root, absolute, '审批清单');

  const content = `${JSON.stringify(data, null, 2)}\n`;
  const temp = join(
    dirname(absolute),
    `.${APPROVALS_FILE}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`,
  );

  const fd = openSync(temp, 'wx', 0o600);
  try {
    writeSync(fd, content);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }

  try {
    options.beforeRename?.();
    renameSync(temp, absolute);
    fsyncDirectory(dirname(absolute));
  } catch (error) {
    try {
      unlinkSync(temp);
    } catch {
      // 临时文件已不存在时忽略。
    }
    throw new ApprovalError('APPROVAL_LOCAL_WRITE_FAILED', '审批清单写入中断，原文件未被替换', {
      detail: error instanceof Error ? error.message : undefined,
    });
  }

  return content;
}

/**
 * 审批清单写锁：进程内与跨进程都靠 `wx` 独占创建，避免并发写互相覆盖。
 * 超过 30 秒的锁视为残留并回收；返回释放函数，调用方必须在 finally 中释放。
 */
export function acquireApprovalsLock(root: string, now: number = Date.now()): () => void {
  const lockPath = resolveInside(root, LOCK_FILE, '锁文件');
  mkdirSync(dirname(lockPath), { recursive: true });

  let fd: number | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fd = openSync(lockPath, 'wx', 0o600);
      writeSync(fd, JSON.stringify({ pid: process.pid, at: now }));
      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST') {
        throw new ApprovalError('APPROVAL_LOCAL_WRITE_FAILED', '无法创建审批锁');
      }
      if (now - statSync(lockPath).mtimeMs <= LOCK_STALE_MS) {
        throw new ApprovalError('APPROVAL_LOCKED', '另一个审批或撤回操作正在进行');
      }
      unlinkSync(lockPath);
    }
  }

  if (fd === null) {
    throw new ApprovalError('APPROVAL_LOCKED', '无法取得审批锁');
  }

  const descriptor = fd;
  return () => {
    closeSync(descriptor);
    try {
      unlinkSync(lockPath);
    } catch {
      // 锁已不存在时忽略。
    }
  };
}

export function withApprovalsLock<T>(root: string, action: () => T, now: number = Date.now()): T {
  const release = acquireApprovalsLock(root, now);
  try {
    return action();
  } finally {
    release();
  }
}

function fsyncDirectory(path: string): void {
  try {
    const fd = openSync(path, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    // 部分平台不允许对目录 fsync；rename 本身仍然原子。
  }
}

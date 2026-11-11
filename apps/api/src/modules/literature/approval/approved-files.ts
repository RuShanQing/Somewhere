import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { dirname, relative } from 'node:path';
import { ApprovalError } from './approval-errors';
import { assertWritableInside, resolveInside } from './path-guard';

const STAGING_DIR = 'approved/.staging';
const ARCHIVE_DIR = 'approved/.archive';

export interface CommitStagedResult {
  backupRelative: string | null;
  unchanged: boolean;
}

export function approvedRelative(workId: string): string {
  return `approved/${workId}.md`;
}

/** 先写暂存文件并 fsync：数据库事务之前就确保字节完整可落盘。 */
export function stageApprovedFile(
  root: string,
  workId: string,
  contentHash: string,
  markdown: string,
): string {
  const staged = resolveInside(
    root,
    `${STAGING_DIR}/${workId}.${contentHash}.md`,
    '批准暂存文件',
  );
  mkdirSync(dirname(staged), { recursive: true });
  assertWritableInside(root, staged, '批准暂存文件');

  const fd = openSync(staged, 'wx', 0o600);
  try {
    writeSync(fd, markdown);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  return staged;
}

export function discardStagedFile(staged: string): void {
  try {
    unlinkSync(staged);
  } catch {
    // 暂存文件已不存在时忽略。
  }
}

/**
 * 把暂存文件发布为 `approved/<workId>.md`。
 * 旧版本先移入 `.archive/` 作为可回滚备份；发布后重新校验哈希。
 */
export function commitStagedFile(
  root: string,
  staged: string,
  workId: string,
  contentHash: string,
): CommitStagedResult {
  const target = resolveInside(root, approvedRelative(workId), '批准文件');
  mkdirSync(dirname(target), { recursive: true });
  assertWritableInside(root, target, '批准文件');

  let backupRelative: string | null = null;

  if (existsSync(target)) {
    if (lstatSync(target).isSymbolicLink()) {
      throw new ApprovalError('APPROVAL_PATH_UNSAFE', '批准文件不能是符号链接');
    }

    const existingHash = hashOfFile(target);
    if (existingHash === contentHash) {
      discardStagedFile(staged);
      return { backupRelative: null, unchanged: true };
    }

    const backup = resolveInside(
      root,
      `${ARCHIVE_DIR}/${workId}.${existingHash}.md`,
      '旧批准文件备份',
    );
    mkdirSync(dirname(backup), { recursive: true });
    renameSync(target, backup);
    backupRelative = relative(root, backup).split('\\').join('/');
  }

  try {
    renameSync(staged, target);
    fsyncDirectory(dirname(target));
  } catch (error) {
    if (backupRelative !== null) {
      try {
        renameSync(resolveInside(root, backupRelative, '旧批准文件备份'), target);
      } catch {
        // 回滚失败时保留备份文件供人工恢复。
      }
    }
    throw new ApprovalError('APPROVAL_LOCAL_WRITE_FAILED', '无法发布批准文件', {
      detail: error instanceof Error ? error.message : undefined,
    });
  }

  const writtenHash = hashOfFile(target);
  if (writtenHash !== contentHash) {
    throw new ApprovalError('APPROVAL_LOCAL_WRITE_FAILED', '批准文件写入后哈希不一致');
  }

  return { backupRelative, unchanged: false };
}

export function restoreBackup(root: string, workId: string, backupRelative: string): void {
  const backup = resolveInside(root, backupRelative, '旧批准文件备份');
  const target = resolveInside(root, approvedRelative(workId), '批准文件');
  renameSync(backup, target);
}

export function removeApprovedFile(root: string, workId: string): void {
  const target = resolveInside(root, approvedRelative(workId), '批准文件');
  if (existsSync(target)) {
    unlinkSync(target);
  }
}

/** 撤回后的本地归档：`approved/<workId>.md` → `approved/.archive/<workId>.<hash>.md`。 */
export function archiveApprovedFile(root: string, workId: string): string | null {
  const target = resolveInside(root, approvedRelative(workId), '批准文件');
  if (!existsSync(target)) {
    return null;
  }
  if (lstatSync(target).isSymbolicLink()) {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', '批准文件不能是符号链接');
  }

  const contentHash = hashOfFile(target);
  const archive = resolveInside(
    root,
    `${ARCHIVE_DIR}/${workId}.${contentHash}.md`,
    '归档文件',
  );
  mkdirSync(dirname(archive), { recursive: true });
  renameSync(target, archive);

  return relative(root, archive).split('\\').join('/');
}

export function hashOfFile(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function hashOfText(value: string): string {
  return createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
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
    // 部分平台不允许目录 fsync。
  }
}

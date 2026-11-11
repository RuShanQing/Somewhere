import { lstatSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { ApprovalError } from './approval-errors';

const WORK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function assertWorkId(workId: string): void {
  if (!WORK_ID_PATTERN.test(workId) || workId.length > 80) {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', 'workId 不合法');
  }
}

/** 词法层面限制在 root 内（不解析符号链接）。 */
export function resolveInside(root: string, relativePath: string, label: string): string {
  if (isAbsolute(relativePath)) {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', `${label}必须是相对路径`);
  }
  const absolute = resolve(root, relativePath);
  if (!isInsideLexically(root, absolute)) {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', `${label}越出文学根目录`);
  }
  return absolute;
}

/**
 * 已存在文件必须经过 realpath 校验：符号链接不能把读取或写入引到根目录外。
 * macOS 的 /tmp → /private/tmp 也靠 realpath 归一，不做字符串前缀比较。
 */
export function assertExistingFileInside(root: string, absolutePath: string, label: string): void {
  let rootReal: string;
  let targetReal: string;
  try {
    rootReal = realpathSync(root);
    targetReal = realpathSync(absolutePath);
  } catch {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', `${label}不存在或无法解析`);
  }
  if (!isInsideLexically(rootReal, targetReal)) {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', `${label}通过符号链接越出文学根目录`);
  }

  const stats = lstatSync(absolutePath);
  if (stats.isSymbolicLink()) {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', `${label}不能是符号链接`);
  }
}

/** 输出目标：父目录必须真实位于根目录内，目标本身不能是符号链接。 */
export function assertWritableInside(root: string, absolutePath: string, label: string): void {
  let rootReal: string;
  try {
    rootReal = realpathSync(root);
  } catch {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', '文学根目录不存在');
  }

  const parent = dirname(absolutePath);
  let parentReal: string;
  try {
    parentReal = realpathSync(parent);
  } catch {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', `${label}的目录不存在`);
  }
  if (!isInsideLexically(rootReal, parentReal)) {
    throw new ApprovalError('APPROVAL_PATH_UNSAFE', `${label}的目录越出文学根目录`);
  }

  try {
    if (lstatSync(absolutePath).isSymbolicLink()) {
      throw new ApprovalError('APPROVAL_PATH_UNSAFE', `${label}不能是符号链接`);
    }
  } catch (error) {
    if (error instanceof ApprovalError) {
      throw error;
    }
    // 目标不存在是正常情况。
  }
}

export function isInsideLexically(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel.length === 0 || (!rel.startsWith('..') && !isAbsolute(rel));
}

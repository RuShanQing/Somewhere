import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
} from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { APP_CONFIG, type AppConfig } from '../../../config/app-config';
import {
  parseApprovals,
  requiredScopesFor,
  type LiteratureApprovals,
  type LiteraryRightsScopeValue,
} from '../domain/literature-approvals';
import {
  parseLiteratureDocument,
  type LiteratureFrontMatter,
} from '../domain/literature-front-matter';
import { LiteratureContractError } from '../domain/literature-errors';
import { parseRightsEvidence, rightsEvidenceKey } from '../domain/literature-rights';
import { LiteratureSyncRepository } from '../repositories/literature-sync.repository';
import {
  LiteratureSyncError,
  type LiteratureScanIssue,
  type LiteratureScanSummary,
  type LiteratureSyncStatusValue,
  type SyncGrant,
} from './literature-sync.types';

const MAX_APPROVED_BYTES = 1_048_576;
const MARKDOWN_NAME = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

interface ApprovedFile {
  name: string;
  relativePath: string;
  workId: string | null;
  invalidCode: string | null;
}

interface FileOutcome {
  status: LiteratureSyncStatusValue;
  workId: string | null;
  contentHash: string | null;
  schemaVersion: number | null;
  issue: LiteratureScanIssue | null;
}

/**
 * 每半小时的增量同步：
 * 只读取 approved/*.md 与人工维护的 approvals.json，验证后写入不可变版本；
 * 目录缺失、清单损坏、文件缺失都不会触发撤回。
 */
@Injectable()
export class LiteratureSyncService {
  constructor(
    private readonly repository: LiteratureSyncRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async scan(options: { now?: Date; libraryDir?: string } = {}): Promise<LiteratureScanSummary> {
    const now = options.now ?? new Date();
    const startedAt = now.toISOString();
    const configuredDir = options.libraryDir ?? this.config.literatureLibraryDir;
    const summary: LiteratureScanSummary = {
      startedAt,
      finishedAt: startedAt,
      libraryDir: configuredDir,
      approvals: 'OK',
      files: 0,
      synced: 0,
      unchanged: 0,
      rejected: 0,
      missing: 0,
      failed: 0,
      issues: [],
    };

    let libraryDir: string;
    try {
      libraryDir = resolveLibraryDir(configuredDir);
      summary.libraryDir = libraryDir;
    } catch (error) {
      const issue = toIssue(null, error);
      summary.issues.push(issue);
      summary.rejected += 1;
      await this.safeRecord(summary, {
        workId: null,
        contentHash: null,
        sourcePath: '.',
        schemaVersion: null,
        status: 'REJECTED',
        detail: issue.code,
        scannedAt: now,
      });
      summary.finishedAt = new Date().toISOString();
      return summary;
    }

    let approvals: LiteratureApprovals;
    try {
      approvals = readApprovalsFile(libraryDir);
    } catch (error) {
      const issue = toIssue(null, error);
      summary.approvals = issue.code === 'APPROVALS_MISSING' ? 'MISSING' : 'INVALID';
      summary.issues.push(issue);
      summary.rejected += 1;
      await this.safeRecord(summary, {
        workId: null,
        contentHash: null,
        sourcePath: '.',
        schemaVersion: null,
        status: 'REJECTED',
        detail: issue.code,
        scannedAt: now,
      });
      summary.finishedAt = new Date().toISOString();
      return summary;
    }

    let files: ApprovedFile[];
    try {
      files = listApprovedFiles(libraryDir);
    } catch (error) {
      const issue = toIssue(null, error);
      summary.issues.push(issue);
      summary.rejected += 1;
      await this.safeRecord(summary, {
        workId: null,
        contentHash: null,
        sourcePath: 'approved',
        schemaVersion: null,
        status: 'REJECTED',
        detail: issue.code,
        scannedAt: now,
      });
      summary.finishedAt = new Date().toISOString();
      return summary;
    }

    const duplicates = duplicateWorkIds(files);

    for (const file of files) {
      summary.files += 1;

      if (file.invalidCode !== null) {
        summary.rejected += 1;
        summary.issues.push({
          file: file.relativePath,
          code: file.invalidCode,
          message: '文件名不是合法的 <workId>.md',
        });
        await this.safeRecord(summary, {
          workId: null,
          contentHash: null,
          sourcePath: file.relativePath,
          schemaVersion: null,
          status: 'REJECTED',
          detail: file.invalidCode,
          scannedAt: now,
        });
        continue;
      }

      if (file.workId !== null && duplicates.has(file.workId)) {
        summary.rejected += 1;
        summary.issues.push({
          file: file.relativePath,
          code: 'DUPLICATE_WORK_ID',
          message: 'approved/ 中同一 workId 出现多次，已跳过',
        });
        await this.safeRecord(summary, {
          workId: file.workId,
          contentHash: null,
          sourcePath: file.relativePath,
          schemaVersion: null,
          status: 'REJECTED',
          detail: 'DUPLICATE_WORK_ID',
          scannedAt: now,
        });
        continue;
      }

      const outcome = await this.processFile(libraryDir, file, approvals, now);
      this.applyOutcome(summary, outcome);

      await this.safeRecord(summary, {
        workId: outcome.workId,
        contentHash: outcome.contentHash,
        sourcePath: file.relativePath,
        schemaVersion: outcome.schemaVersion,
        status: outcome.status,
        detail: outcome.issue?.code ?? null,
        scannedAt: now,
      });
    }

    const presentWorkIds = new Set(
      files.map((file) => file.workId).filter((workId): workId is string => workId !== null),
    );
    for (const [workId, contentHash] of latestApprovedHashes(approvals)) {
      if (presentWorkIds.has(workId)) {
        continue;
      }
      summary.missing += 1;
      summary.issues.push({
        file: `approved/${workId}.md`,
        code: 'FILE_MISSING',
        message: '审批清单指向的批准文件缺失；不触发撤回',
      });
      await this.safeRecord(summary, {
        workId,
        contentHash,
        sourcePath: `approved/${workId}.md`,
        schemaVersion: null,
        status: 'MISSING',
        detail: 'FILE_MISSING',
        scannedAt: now,
      });
    }

    summary.finishedAt = new Date().toISOString();
    return summary;
  }

  private async processFile(
    libraryDir: string,
    file: ApprovedFile,
    approvals: LiteratureApprovals,
    now: Date,
  ): Promise<FileOutcome> {
    const workId = file.workId;

    try {
      if (workId === null) {
        throw new LiteratureSyncError('FILE_NAME_INVALID', '文件名不是合法的 <workId>.md');
      }

      const absolute = join(libraryDir, file.relativePath);
      const stats = lstatSync(absolute);
      if (stats.isSymbolicLink() || !stats.isFile()) {
        throw new LiteratureSyncError('FILE_NOT_REGULAR', '跳过符号链接或非普通文件');
      }
      if (stats.size > MAX_APPROVED_BYTES) {
        throw new LiteratureSyncError('FILE_TOO_LARGE', '文件超过同步大小上限');
      }

      const bytes = readStableFile(absolute);
      const contentHash = createHash('sha256').update(bytes).digest('hex');

      const entries = approvals.approvals.filter(
        (entry) =>
          entry.workId === workId && entry.versionSha256 === contentHash && entry.status === 'APPROVED',
      );
      const withdrawn = approvals.withdrawals.some(
        (entry) => entry.workId === workId && entry.versionSha256 === contentHash,
      );

      if (withdrawn) {
        throw new LiteratureSyncError('APPROVAL_WITHDRAWN', '该版本已被正式撤回');
      }
      if (entries.length === 0) {
        throw new LiteratureSyncError('NOT_APPROVED', '没有与文件哈希匹配的正式批准');
      }

      const parsed = parseMarkdown(bytes, workId);
      const grants = collectGrants(libraryDir, workId, contentHash, parsed.frontMatter, entries, now);

      if (latestApprovedHash(approvals, workId) !== contentHash) {
        throw new LiteratureSyncError('SUPERSEDED', '该哈希不是该作品最新的正式批准版本');
      }

      const current = readApprovalsFile(libraryDir);
      if (!isApprovalCurrent(current, workId, contentHash, grants)) {
        throw new LiteratureSyncError('APPROVALS_CHANGED', '扫描期间审批清单发生变化，已跳过本轮写入');
      }

      let result;
      try {
        result = await this.repository.syncApprovedVersion({
          workId,
          contentHash,
          contentBody: parsed.body,
          sourcePath: file.relativePath,
          schemaVersion: parsed.frontMatter.schemaVersion,
          frontMatter: parsed.frontMatter,
          grants,
          file: file.relativePath,
        });
      } catch (error) {
        if (isUniqueConflict(error)) {
          return {
            status: 'UNCHANGED',
            workId,
            contentHash,
            schemaVersion: parsed.frontMatter.schemaVersion,
            issue: null,
          };
        }
        throw new LiteratureSyncError('DB_WRITE_FAILED', '数据库事务失败，已整体回滚');
      }

      return {
        status: result.created ? 'SYNCED' : 'UNCHANGED',
        workId,
        contentHash,
        schemaVersion: parsed.frontMatter.schemaVersion,
        issue: null,
      };
    } catch (error) {
      const issue = toIssue(file.relativePath, error);
      return {
        status: 'REJECTED',
        workId,
        contentHash: null,
        schemaVersion: null,
        issue,
      };
    }
  }

  private applyOutcome(summary: LiteratureScanSummary, outcome: FileOutcome): void {
    if (outcome.status === 'SYNCED') {
      summary.synced += 1;
    } else if (outcome.status === 'UNCHANGED') {
      summary.unchanged += 1;
    } else if (outcome.status === 'MISSING') {
      summary.missing += 1;
    } else {
      summary.rejected += 1;
    }

    if (outcome.issue !== null) {
      summary.issues.push(outcome.issue);
      if (outcome.issue.code === 'DB_WRITE_FAILED' || outcome.issue.code === 'SYNC_INTERNAL_ERROR') {
        summary.failed += 1;
      }
    }
  }

  private async safeRecord(
    summary: LiteratureScanSummary,
    input: Parameters<LiteratureSyncRepository['recordSync']>[0],
  ): Promise<void> {
    try {
      await this.repository.recordSync(input);
    } catch {
      summary.failed += 1;
    }
  }
}

function resolveLibraryDir(configured: string): string {
  const absolute = isAbsolute(configured) ? configured : resolve(process.cwd(), configured);
  if (!existsSync(absolute)) {
    throw new LiteratureSyncError('LIBRARY_MISSING', '文学目录不可访问');
  }
  const stats = lstatSync(absolute);
  if (!stats.isDirectory()) {
    throw new LiteratureSyncError('LIBRARY_UNSAFE', '文学目录必须是目录');
  }
  const real = realpathSync(absolute);
  if (!existsSync(real)) {
    throw new LiteratureSyncError('LIBRARY_MISSING', '文学目录不可访问');
  }
  return real;
}

function readApprovalsFile(libraryDir: string): LiteratureApprovals {
  const absolute = join(libraryDir, 'approvals.json');
  if (!existsSync(absolute)) {
    throw new LiteratureSyncError('APPROVALS_MISSING', '缺少 approvals.json，本轮跳过');
  }
  const stats = lstatSync(absolute);
  if (stats.isSymbolicLink() || !stats.isFile()) {
    throw new LiteratureSyncError('APPROVALS_UNSAFE', 'approvals.json 必须是普通文件');
  }
  assertRealPathInside(libraryDir, absolute, 'APPROVALS_UNSAFE');

  try {
    return parseApprovals(readFileSync(absolute, 'utf8'));
  } catch (error) {
    if (error instanceof LiteratureContractError) {
      throw new LiteratureSyncError('APPROVALS_INVALID', `审批清单不合法：${error.code}`);
    }
    throw new LiteratureSyncError('APPROVALS_INVALID', '审批清单无法解析');
  }
}

function listApprovedFiles(libraryDir: string): ApprovedFile[] {
  const approvedDir = join(libraryDir, 'approved');
  if (!existsSync(approvedDir)) {
    throw new LiteratureSyncError('APPROVED_DIR_MISSING', '缺少 approved/ 目录');
  }
  const stats = lstatSync(approvedDir);
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw new LiteratureSyncError('APPROVED_DIR_UNSAFE', 'approved/ 必须是非符号链接目录');
  }
  assertRealPathInside(libraryDir, approvedDir, 'APPROVED_DIR_UNSAFE');

  const files: ApprovedFile[] = [];
  for (const entry of readdirSync(approvedDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) {
      continue;
    }
    if (entry.isDirectory()) {
      continue;
    }
    if (entry.isSymbolicLink()) {
      files.push({
        name: entry.name,
        relativePath: `approved/${entry.name}`,
        workId: null,
        invalidCode: 'SYMLINK_SKIPPED',
      });
      continue;
    }
    if (!entry.name.endsWith('.md')) {
      continue;
    }

    const match = MARKDOWN_NAME.exec(entry.name);
    files.push({
      name: entry.name,
      relativePath: `approved/${entry.name}`,
      workId: match?.[1] ?? null,
      invalidCode: match === null ? 'FILE_NAME_INVALID' : null,
    });
  }
  return files;
}

function duplicateWorkIds(files: ApprovedFile[]): Set<string> {
  const counts = new Map<string, number>();
  for (const file of files) {
    if (file.workId !== null) {
      counts.set(file.workId, (counts.get(file.workId) ?? 0) + 1);
    }
  }
  return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([workId]) => workId));
}

export interface StableFileFingerprint {
  size: number;
  mtimeMs: number;
  ino: number;
}

/**
 * 读取前后比较 size/mtime/inode；读和 stat 可注入，便于验收半写入场景。
 * 生产调用仍使用 node:fs 的默认实现。
 */
export function readStableFile(
  path: string,
  read: (target: string) => Buffer = readFileSync,
  stat: (target: string) => StableFileFingerprint = lstatSync,
): Buffer {
  const before = stat(path);
  const bytes = read(path);
  const after = stat(path);
  if (
    before.size !== after.size ||
    before.mtimeMs !== after.mtimeMs ||
    before.ino !== after.ino
  ) {
    throw new LiteratureSyncError('FILE_UNSTABLE', '文件在读取期间发生变化，本轮跳过');
  }
  return bytes;
}

function parseMarkdown(
  bytes: Buffer,
  workId: string,
): {
  frontMatter: LiteratureFrontMatter;
  body: string;
} {
  try {
    const parsed = parseLiteratureDocument({ fileName: `${workId}.md`, raw: bytes });
    return { frontMatter: parsed.frontMatter, body: parsed.body };
  } catch (error) {
    if (error instanceof LiteratureContractError) {
      throw new LiteratureSyncError('INVALID_MARKDOWN', `Markdown 不合法：${error.code}`);
    }
    throw new LiteratureSyncError('INVALID_MARKDOWN', 'Markdown 无法解析');
  }
}

function collectGrants(
  libraryDir: string,
  workId: string,
  contentHash: string,
  frontMatter: LiteratureFrontMatter,
  entries: LiteratureApprovals['approvals'],
  now: Date,
): SyncGrant[] {
  const scopes = requiredScopesFor({
    originalLanguage: frontMatter.originalLanguage,
    displayLanguage: frontMatter.displayLanguage,
  });

  return scopes.map((scope) => {
    const entry = entries.find((item) => item.scope === scope);
    if (entry === undefined) {
      throw new LiteratureSyncError('APPROVAL_SCOPE_MISSING', `缺少 ${scope} 的正式批准`);
    }

    const expectedKey = rightsEvidenceKey({ workId, versionSha256: contentHash, scope });
    if (entry.evidenceKey !== expectedKey) {
      throw new LiteratureSyncError('RIGHTS_MISMATCH', '审批记录的证据路径与版本不匹配');
    }

    const evidence = readRightsEvidence(libraryDir, `rights/${entry.evidenceKey}`, {
      workId,
      versionSha256: contentHash,
      scope,
    });
    if (evidence.validFrom.getTime() > now.getTime()) {
      throw new LiteratureSyncError('RIGHTS_NOT_YET_VALID', '授权尚未生效');
    }
    if (evidence.validUntil !== null && evidence.validUntil.getTime() <= now.getTime()) {
      throw new LiteratureSyncError('RIGHTS_EXPIRED', '授权已过期');
    }

    return {
      scope: scope as LiteraryRightsScopeValue,
      rightsType: evidence.rightsType,
      evidenceKey: entry.evidenceKey,
      expiresAt: evidence.validUntil,
      approvedBy: entry.approvedBy,
      approvedAt: entry.approvedAt,
    };
  });
}

function readRightsEvidence(
  libraryDir: string,
  relativePath: string,
  expected: { workId: string; versionSha256: string; scope: LiteraryRightsScopeValue },
) {
  const absolute = resolve(libraryDir, relativePath);
  if (!isInside(libraryDir, absolute) || !existsSync(absolute)) {
    throw new LiteratureSyncError('RIGHTS_MISSING', '版权证据文件缺失或越界');
  }
  const stats = lstatSync(absolute);
  if (!stats.isFile() || stats.isSymbolicLink()) {
    throw new LiteratureSyncError('RIGHTS_MISSING', '版权证据必须是普通文件');
  }
  assertRealPathInside(libraryDir, absolute, 'RIGHTS_UNSAFE');

  try {
    return parseRightsEvidence(readFileSync(absolute, 'utf8'), expected);
  } catch (error) {
    if (error instanceof LiteratureContractError) {
      throw new LiteratureSyncError('RIGHTS_INVALID', `版权证据不合法：${error.code}`);
    }
    throw new LiteratureSyncError('RIGHTS_INVALID', '版权证据无法解析');
  }
}

function latestApprovedHash(approvals: LiteratureApprovals, workId: string): string | null {
  const candidates = approvals.approvals
    .filter(
      (entry) =>
        entry.workId === workId &&
        entry.status === 'APPROVED' &&
        !approvals.withdrawals.some(
          (withdrawal) =>
            withdrawal.workId === entry.workId &&
            withdrawal.versionSha256 === entry.versionSha256,
        ),
    )
    .sort((left, right) => {
      const byTime = right.approvedAt.getTime() - left.approvedAt.getTime();
      return byTime !== 0 ? byTime : right.versionSha256.localeCompare(left.versionSha256);
    });

  return candidates[0]?.versionSha256 ?? null;
}

export function isApprovalCurrent(
  current: LiteratureApprovals,
  workId: string,
  contentHash: string,
  grants: SyncGrant[],
): boolean {
  if (
    current.withdrawals.some(
      (entry) => entry.workId === workId && entry.versionSha256 === contentHash,
    )
  ) {
    return false;
  }

  return grants.every((grant) =>
    current.approvals.some(
      (entry) =>
        entry.workId === workId &&
        entry.versionSha256 === contentHash &&
        entry.scope === grant.scope &&
        entry.status === 'APPROVED' &&
        entry.evidenceKey === grant.evidenceKey &&
        entry.approvedBy === grant.approvedBy &&
        entry.approvedAt.getTime() === grant.approvedAt.getTime(),
    ),
  );
}

function assertRealPathInside(root: string, target: string, code: string): void {
  try {
    if (!isInside(realpathSync(root), realpathSync(target))) {
      throw new LiteratureSyncError(code, '路径通过符号链接越出文学目录');
    }
  } catch (error) {
    if (error instanceof LiteratureSyncError) {
      throw error;
    }
    throw new LiteratureSyncError(code, '路径无法解析');
  }
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel.length === 0 || (!rel.startsWith('..') && !isAbsolute(rel));
}

function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function toIssue(file: string | null, error: unknown): LiteratureScanIssue {
  if (error instanceof LiteratureSyncError) {
    return { file, code: error.code, message: error.message };
  }
  return { file, code: 'SYNC_INTERNAL_ERROR', message: '同步内部错误' };
}

function latestApprovedHashes(approvals: LiteratureApprovals): Map<string, string> {
  const result = new Map<string, string>();
  const workIds = new Set(approvals.approvals.map((entry) => entry.workId));
  for (const workId of workIds) {
    const hash = latestApprovedHash(approvals, workId);
    if (hash !== null) {
      result.set(workId, hash);
    }
  }
  return result;
}

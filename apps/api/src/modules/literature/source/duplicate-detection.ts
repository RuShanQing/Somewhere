import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { DuplicateFinding } from './source-types';

export interface ExistingSourceRecord {
  workId: string;
  fileSha256: string | null;
  title: string | null;
  author: string | null;
  path: string;
}

export interface DuplicateCandidate {
  workId: string;
  fileSha256: string | null;
  title: string | null;
  author: string | null;
}

const PENDING_AUTHOR = '待人工核验';

/**
 * 扫描 review/ 下已有的来源记录，用于发现同 ID、同文件或同标题作者的重复作品。
 * 损坏的记录直接跳过：它们是本工具的产物，不应阻断新的整理批次。
 */
export function loadExistingRecords(reviewDir: string): ExistingSourceRecord[] {
  let files: string[];
  try {
    files = readdirSync(reviewDir).filter((name) => name.endsWith('.source.json'));
  } catch {
    return [];
  }

  const records: ExistingSourceRecord[] = [];
  for (const file of files) {
    const path = join(reviewDir, file);
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
      if (typeof parsed !== 'object' || parsed === null) {
        continue;
      }
      const root = parsed as Record<string, unknown>;
      const workId = typeof root['workId'] === 'string' ? root['workId'] : null;
      if (workId === null) {
        continue;
      }
      const input = asRecord(root['input']);
      const metadata = asRecord(root['metadata']);
      records.push({
        workId,
        fileSha256: typeof input?.['fileSha256'] === 'string' ? input['fileSha256'] : null,
        title: readFieldValue(metadata?.['title']),
        author: readFieldValue(metadata?.['author']),
        path,
      });
    } catch {
      continue;
    }
  }

  return records;
}

export function detectDuplicates(
  candidate: DuplicateCandidate,
  existing: readonly ExistingSourceRecord[],
): DuplicateFinding[] {
  const findings: DuplicateFinding[] = [];
  const title = normalizeComparable(candidate.title);
  const author = normalizeComparable(candidate.author);

  for (const record of existing) {
    if (record.workId === candidate.workId) {
      if (record.fileSha256 !== candidate.fileSha256) {
        findings.push({ kind: 'SAME_WORK_ID_DIFFERENT_HASH', workId: record.workId, path: record.path });
      }
      continue;
    }

    if (
      candidate.fileSha256 !== null &&
      record.fileSha256 !== null &&
      candidate.fileSha256 === record.fileSha256
    ) {
      findings.push({ kind: 'SAME_HASH_DIFFERENT_WORK_ID', workId: record.workId, path: record.path });
      continue;
    }

    if (
      title !== null &&
      author !== null &&
      normalizeComparable(record.title) === title &&
      normalizeComparable(record.author) === author
    ) {
      findings.push({ kind: 'SAME_TITLE_AND_AUTHOR', workId: record.workId, path: record.path });
    }
  }

  return findings;
}

/** 阻止覆盖已有候选：同 ID 不同内容说明作品 ID 冲突，必须人工决定。 */
export function hasBlockingDuplicate(findings: readonly DuplicateFinding[]): boolean {
  return findings.some(
    (finding) =>
      finding.kind === 'SAME_WORK_ID_DIFFERENT_HASH' || finding.kind === 'SAME_HASH_DIFFERENT_WORK_ID',
  );
}

export function normalizeComparable(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized.length === 0 || normalized === PENDING_AUTHOR) {
    return null;
  }
  return normalized;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readFieldValue(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const field = value as Record<string, unknown>;
  return typeof field['value'] === 'string' ? field['value'] : null;
}

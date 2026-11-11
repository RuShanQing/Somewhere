import type {
  LiteraryRightsScopeValue,
  LiteraryRightsTypeValue,
} from '../domain/literature-approvals';
import type { LiteratureFrontMatter } from '../domain/literature-front-matter';

export interface SyncGrant {
  scope: LiteraryRightsScopeValue;
  rightsType: LiteraryRightsTypeValue;
  evidenceKey: string;
  expiresAt: Date | null;
  approvedBy: string;
  approvedAt: Date;
}

export interface ApprovedVersionInput {
  workId: string;
  contentHash: string;
  contentBody: string;
  sourcePath: string;
  schemaVersion: number;
  frontMatter: LiteratureFrontMatter;
  grants: SyncGrant[];
  file: string;
}

export interface SyncWriteResult {
  versionId: string;
  created: boolean;
}

export type LiteratureSyncStatusValue = 'SYNCED' | 'UNCHANGED' | 'REJECTED' | 'MISSING';

export interface LiteratureScanIssue {
  file: string | null;
  code: string;
  message: string;
}

export interface LiteratureScanSummary {
  startedAt: string;
  finishedAt: string;
  libraryDir: string;
  approvals: 'OK' | 'MISSING' | 'INVALID';
  files: number;
  synced: number;
  unchanged: number;
  rejected: number;
  missing: number;
  failed: number;
  issues: LiteratureScanIssue[];
}

export class LiteratureSyncError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'LiteratureSyncError';
    this.code = code;
  }
}

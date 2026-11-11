import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {
  requiredScopesFor,
  type LiteraryRightsScopeValue,
  type LiteraryRightsTypeValue,
} from '../domain/literature-approvals';
import type { LiteratureFrontMatter } from '../domain/literature-front-matter';
import { parseLiteratureDocument } from '../domain/literature-front-matter';
import { LiteratureContractError } from '../domain/literature-errors';
import { parseRightsEvidence, rightsEvidenceKey } from '../domain/literature-rights';
import { ApprovalError } from './approval-errors';
import { assertExistingFileInside, assertWorkId, resolveInside } from './path-guard';

export interface ReviewedGrant {
  scope: LiteraryRightsScopeValue;
  rightsType: LiteraryRightsTypeValue;
  evidenceKey: string;
  expiresAt: Date | null;
}

export interface ReviewedCandidate {
  workId: string;
  /** 候选 Markdown 原文；批准绑定它的原始字节。 */
  markdown: string;
  contentHash: string;
  frontMatter: LiteratureFrontMatter;
  body: string;
  grants: ReviewedGrant[];
  candidateRelative: string;
  approvedFileRelative: string;
  sourceRecordRelative: string;
}

interface SourceRecordShape {
  workId?: unknown;
  candidate?: { path?: unknown; contentSha256?: unknown } | null;
}

/**
 * 批准前检查：候选稿、来源记录、Markdown 契约与每个 scope 的私有证据。
 *
 * 候选稿一旦在整理器之外被编辑，哈希就与来源记录不符，必须重新整理后再批准。
 */
export function reviewCandidate(
  root: string,
  workId: string,
  now: Date = new Date(),
): ReviewedCandidate {
  assertWorkId(workId);

  const candidateRelative = `review/${workId}.candidate.md`;
  const candidatePath = resolveInside(root, candidateRelative, '候选稿');
  if (!existsSync(candidatePath)) {
    throw new ApprovalError('APPROVAL_CANDIDATE_MISSING', '没有可批准的候选稿，请先运行整理器');
  }
  assertExistingFileInside(root, candidatePath, '候选稿');

  const markdown = readFileSync(candidatePath, 'utf8');
  const contentHash = createHash('sha256').update(Buffer.from(markdown, 'utf8')).digest('hex');

  const sourceRecordRelative = `review/${workId}.source.json`;
  const sourceRecordPath = resolveInside(root, sourceRecordRelative, '来源记录');
  if (!existsSync(sourceRecordPath)) {
    throw new ApprovalError('APPROVAL_SOURCE_RECORD_MISSING', '缺少来源记录，无法追溯材料');
  }
  assertExistingFileInside(root, sourceRecordPath, '来源记录');

  const sourceRecord = JSON.parse(readFileSync(sourceRecordPath, 'utf8')) as SourceRecordShape;
  if (sourceRecord.workId !== workId) {
    throw new ApprovalError('APPROVAL_METADATA_INVALID', '来源记录的 workId 与候选稿不一致');
  }
  if (sourceRecord.candidate?.path !== candidateRelative) {
    throw new ApprovalError('APPROVAL_METADATA_INVALID', '来源记录指向的候选稿路径不一致');
  }
  if (sourceRecord.candidate.contentSha256 !== contentHash) {
    throw new ApprovalError(
      'APPROVAL_CANDIDATE_MODIFIED',
      '候选稿在整理后被修改，旧哈希已失配，请重新运行整理器',
    );
  }

  let parsed;
  try {
    parsed = parseLiteratureDocument({ fileName: `${workId}.md`, raw: markdown });
  } catch (error) {
    if (error instanceof LiteratureContractError) {
      throw new ApprovalError('APPROVAL_METADATA_INVALID', `候选稿未通过 Markdown 契约：${error.code}`);
    }
    throw error;
  }

  if (parsed.frontMatter.workId !== workId) {
    throw new ApprovalError('APPROVAL_METADATA_INVALID', '候选稿的 workId 不一致');
  }

  const grants = requiredScopesFor({
    originalLanguage: parsed.frontMatter.originalLanguage,
    displayLanguage: parsed.frontMatter.displayLanguage,
  }).map((scope) => reviewRightsEvidence(root, workId, contentHash, scope, now));

  return {
    workId,
    markdown,
    contentHash,
    frontMatter: parsed.frontMatter,
    body: parsed.body,
    grants,
    candidateRelative,
    approvedFileRelative: `approved/${workId}.md`,
    sourceRecordRelative,
  };
}

function reviewRightsEvidence(
  root: string,
  workId: string,
  contentHash: string,
  scope: LiteraryRightsScopeValue,
  now: Date,
): ReviewedGrant {
  const evidenceKey = rightsEvidenceKey({ workId, versionSha256: contentHash, scope });
  const relative = `rights/${evidenceKey}`;
  const absolute = resolveInside(root, relative, '版权证据');

  if (!existsSync(absolute)) {
    throw new ApprovalError('APPROVAL_RIGHTS_MISSING', `缺少 ${scope} 的私有使用权限证据`);
  }
  assertExistingFileInside(root, absolute, '版权证据');

  let evidence;
  try {
    evidence = parseRightsEvidence(readFileSync(absolute, 'utf8'), {
      workId,
      versionSha256: contentHash,
      scope,
    });
  } catch (error) {
    if (error instanceof LiteratureContractError) {
      throw new ApprovalError('APPROVAL_RIGHTS_MISMATCH', `版权证据不匹配：${error.code}`, {
        detail: error.message,
      });
    }
    throw error;
  }

  if (evidence.validFrom.getTime() > now.getTime()) {
    throw new ApprovalError('APPROVAL_RIGHTS_EXPIRED', `${scope} 的授权尚未生效`);
  }
  if (evidence.validUntil !== null && evidence.validUntil.getTime() <= now.getTime()) {
    throw new ApprovalError('APPROVAL_RIGHTS_EXPIRED', `${scope} 的授权已过期`);
  }

  return {
    scope,
    rightsType: evidence.rightsType,
    evidenceKey,
    expiresAt: evidence.validUntil,
  };
}

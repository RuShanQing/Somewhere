import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import {
  evaluateVersionApproval,
  type LiteratureApprovals,
  type LiteraryRightsScopeValue,
  type LiteraryRightsTypeValue,
} from './domain/literature-approvals';
import type { LiteraryFormValue } from './domain/literature-form';
import {
  formatIssueDate,
  parseIssueDate,
  parseMonth,
  utcDateOnly,
} from './domain/literature-issue-date';
import {
  selectRotationCandidate,
  type RotationCandidate,
} from './domain/literature-rotation';
import { isSafeMarkdownBody } from './domain/literature-visibility';
import type {
  LiteratureCalendarDto,
  LiteratureIssueDto,
  LiteratureRecentIssuesDto,
} from './dto/literature-issue-response.dto';
import type { LiteratureCardDto } from './dto/literature-public-response.dto';
import {
  LiteratureRotationRepository,
  type IssueRecord,
  type PublicVersionRecord,
} from './repositories/literature-rotation.repository';

export interface RotationResult {
  issueDate: string;
  status: 'PUBLISHED' | 'UNAVAILABLE' | 'EMPTY';
  action: 'CREATED' | 'UNCHANGED' | 'REPLACED' | 'WITHDRAWN' | 'NONE';
  versionId: string | null;
}

/**
 * 每日期刊的确定性轮换。
 *
 * 只有 Worker 调用 `ensureCurrentIssue` 会写入；公开读取只读数据库。
 * 历史期刊只读，不因新增作品或版本更新而重排。
 */
@Injectable()
export class LiteratureRotationService {
  constructor(
    private readonly repository: LiteratureRotationRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async ensureCurrentIssue(now: Date = new Date()): Promise<RotationResult> {
    const today = utcDateOnly(now);
    const issueDate = formatIssueDate(today);
    const issue = await this.repository.findIssueByDate(today);

    if (issue === null) {
      const chosen = await this.chooseVersion(today, now, new Set());
      if (chosen === null) {
        return { issueDate, status: 'EMPTY', action: 'NONE', versionId: null };
      }
      await this.repository.createIssue(today, chosen.versionId);
      return {
        issueDate,
        status: 'PUBLISHED',
        action: 'CREATED',
        versionId: chosen.versionId,
      };
    }

    const revision = issue.currentRevision;

    if (revision !== null && revision.action !== 'WITHDRAW' && revision.version !== null) {
      if (await this.isPublicVersion(revision.version.id, now)) {
        return {
          issueDate,
          status: 'PUBLISHED',
          action: 'UNCHANGED',
          versionId: revision.version.id,
        };
      }
    }

    const exclude = new Set<string>();
    if (revision?.version !== undefined && revision.version !== null) {
      exclude.add(revision.version.workId);
    }
    const chosen = await this.chooseVersion(today, now, exclude);

    if (chosen !== null) {
      await this.repository.appendRevision(
        issue.id,
        'REPLACE',
        chosen.versionId,
        '当前期刊作品不可公开，按确定性规则替补',
      );
      return {
        issueDate,
        status: 'PUBLISHED',
        action: 'REPLACED',
        versionId: chosen.versionId,
      };
    }

    if (revision?.action !== 'WITHDRAW') {
      await this.repository.appendRevision(
        issue.id,
        'WITHDRAW',
        null,
        '没有符合公开资格与版权有效期的替补作品',
      );
      return {
        issueDate,
        status: 'UNAVAILABLE',
        action: 'WITHDRAWN',
        versionId: null,
      };
    }

    return { issueDate, status: 'UNAVAILABLE', action: 'NONE', versionId: null };
  }

  async current(now: Date = new Date()): Promise<LiteratureIssueDto> {
    const today = utcDateOnly(now);
    const issue = await this.repository.findIssueByDate(today);
    if (issue === null) {
      return {
        issueDate: formatIssueDate(today),
        status: 'EMPTY',
        version: null,
        reason: 'NOT_PUBLISHED',
      };
    }
    return this.toIssueDto(issue, now, await this.loadEligibility(now));
  }

  async byDate(rawDate: string, now: Date = new Date()): Promise<LiteratureIssueDto> {
    const date = parseIssueDate(rawDate);
    if (date === null) {
      throw AppError.validation(['date 必须是有效的 YYYY-MM-DD']);
    }
    if (date.getTime() > utcDateOnly(now).getTime()) {
      throw AppError.resourceNotAccessible();
    }

    const issue = await this.repository.findIssueByDate(date);
    if (issue === null) {
      return {
        issueDate: formatIssueDate(date),
        status: 'EMPTY',
        version: null,
        reason: 'NOT_PUBLISHED',
      };
    }
    return this.toIssueDto(issue, now, await this.loadEligibility(now));
  }

  async calendar(rawMonth: string, now: Date = new Date()): Promise<LiteratureCalendarDto> {
    const range = parseMonth(rawMonth);
    if (range === null) {
      throw AppError.validation(['month 必须是有效的 YYYY-MM']);
    }

    const today = utcDateOnly(now);
    const [issues, eligibility] = await Promise.all([
      this.repository.listIssuesBetween(range.start, range.endExclusive),
      this.loadEligibility(now),
    ]);
    const byDate = new Map(issues.map((issue) => [formatIssueDate(issue.issueDate), issue]));

    return {
      month: range.month,
      days: range.dates.map((date) => {
        const key = formatIssueDate(date);
        if (date.getTime() > today.getTime()) {
          return { date: key, status: 'FUTURE', workId: null, versionId: null };
        }

        const issue = byDate.get(key);
        if (issue === undefined) {
          return { date: key, status: 'EMPTY', workId: null, versionId: null };
        }

        const dto = this.toIssueDto(issue, now, eligibility);
        return {
          date: key,
          status: dto.status === 'PUBLISHED' ? 'PUBLISHED' : 'UNAVAILABLE',
          workId: dto.version?.workId ?? null,
          versionId: dto.version?.versionId ?? null,
        };
      }),
    };
  }

  async recent(limit: number, now: Date = new Date()): Promise<LiteratureRecentIssuesDto> {
    const today = utcDateOnly(now);
    const [issues, eligibility] = await Promise.all([
      this.repository.listRecentIssues(today, limit),
      this.loadEligibility(now),
    ]);

    return {
      items: issues.map((issue) => this.toIssueDto(issue, now, eligibility)),
    };
  }

  private async isPublicVersion(versionId: string, now: Date): Promise<boolean> {
    const grant = await this.repository.findPublicVersion(versionId, now);
    return grant !== null && isVersionEligible(grant.version, now);
  }

  private async loadEligibility(now: Date): Promise<Set<string>> {
    const grants = await this.repository.loadEligibleVersions(now);
    return new Set(
      grants
        .filter((grant) => isVersionEligible(grant.version, now))
        .map((grant) => grant.version.id),
    );
  }

  private async chooseVersion(
    date: Date,
    now: Date,
    excludeWorkIds: ReadonlySet<string>,
  ): Promise<{ versionId: string } | null> {
    const grants = await this.repository.loadEligibleVersions(now);
    const seen = new Set(excludeWorkIds);
    const candidates: RotationCandidate[] = [];

    for (const grant of grants) {
      const version = grant.version;
      if (seen.has(version.workId)) {
        continue;
      }
      seen.add(version.workId);
      if (!isVersionEligible(version, now)) {
        continue;
      }
      candidates.push({
        workId: version.workId,
        versionId: version.id,
        authorName: version.authorName,
        form: version.form as LiteraryFormValue,
        lastSelectedAt: null,
      });
    }

    if (candidates.length === 0) {
      return null;
    }

    const history = await this.repository.listSelectionHistory(date);
    const lastSelected = new Map<string, Date>();
    for (const row of history) {
      const current = lastSelected.get(row.workId);
      if (current === undefined || row.issueDate.getTime() > current.getTime()) {
        lastSelected.set(row.workId, row.issueDate);
      }
    }
    for (const candidate of candidates) {
      candidate.lastSelectedAt = lastSelected.get(candidate.workId) ?? null;
    }

    const recentIssues = await this.repository.listRecentSelections(date, 3);
    const recentAuthors = new Set<string>();
    const recentForms = new Set<LiteraryFormValue>();
    for (const issue of recentIssues) {
      const version = issue.currentRevision?.version;
      if (version === null || version === undefined) {
        continue;
      }
      recentAuthors.add(version.authorName);
      recentForms.add(version.form as LiteraryFormValue);
    }

    const chosen = selectRotationCandidate(candidates, {
      issueDate: date,
      cooldownDays: Math.max(0, this.config.literatureRotationCooldownDays),
      recentAuthors,
      recentForms,
    });

    return chosen === null ? null : { versionId: chosen.versionId };
  }

  private toIssueDto(
    issue: IssueRecord,
    now: Date,
    eligibility: ReadonlySet<string>,
  ): LiteratureIssueDto {
    const revision = issue.currentRevision;
    const issueDate = formatIssueDate(issue.issueDate);

    if (revision === null || revision.action === 'WITHDRAW' || revision.version === null) {
      return {
        issueDate,
        status: 'UNAVAILABLE',
        version: null,
        reason: 'NO_SUBSTITUTE',
      };
    }

    if (!eligibility.has(revision.version.id) || !isVersionEligible(revision.version, now)) {
      return {
        issueDate,
        status: 'UNAVAILABLE',
        version: null,
        reason: 'NO_PUBLIC_VERSION',
      };
    }

    return {
      issueDate,
      status: 'PUBLISHED',
      version: toCard(revision.version),
      reason: null,
    };
  }
}

function isVersionEligible(version: PublicVersionRecord, now: Date): boolean {
  if (!isSafeMarkdownBody(version.contentBody)) {
    return false;
  }

  return evaluateVersionApproval(buildApprovals(version), {
    workId: version.workId,
    versionSha256: version.contentHash,
    originalLanguage: version.originalLanguage,
    displayLanguage: version.displayLanguage,
    now,
  }).allowed;
}

function buildApprovals(version: PublicVersionRecord): LiteratureApprovals {
  return {
    schemaVersion: 1,
    approvals: version.approvals.map((entry) => ({
      workId: version.workId,
      versionSha256: version.contentHash,
      scope: entry.scope as LiteraryRightsScopeValue,
      rightsType: entry.rightsType as LiteraryRightsTypeValue,
      evidenceKey: entry.evidenceKey,
      approvedBy: entry.approvedBy,
      approvedAt: entry.approvedAt,
      expiresAt: entry.expiresAt,
      file: null,
      status: 'APPROVED' as const,
    })),
    withdrawals: version.approvals
      .filter((entry) => entry.withdrawnAt !== null)
      .map((entry) => ({
        workId: version.workId,
        versionSha256: version.contentHash,
        scope: entry.scope as LiteraryRightsScopeValue,
        withdrawnAt: entry.withdrawnAt as Date,
        reason: 'DB_WITHDRAWAL',
        file: null,
        status: 'WITHDRAWN' as const,
      })),
  };
}

function toCard(version: PublicVersionRecord): LiteratureCardDto {
  return {
    workId: version.workId,
    versionId: version.id,
    title: version.title,
    authorName: version.authorName,
    form: version.form,
    mood: version.mood,
    displayLanguage: version.displayLanguage,
    sourceEdition: version.sourceEdition,
  };
}

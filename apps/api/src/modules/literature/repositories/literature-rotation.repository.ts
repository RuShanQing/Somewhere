import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { activePublicGrantFilter } from '../domain/literature-visibility';

const APPROVAL_SELECT = {
  scope: true,
  contentHash: true,
  rightsType: true,
  evidenceKey: true,
  approvedBy: true,
  approvedAt: true,
  expiresAt: true,
  withdrawnAt: true,
} satisfies Prisma.LiteraryApprovalSelect;

const VERSION_SELECT = {
  id: true,
  workId: true,
  contentHash: true,
  title: true,
  originalTitle: true,
  authorName: true,
  originalLanguage: true,
  displayLanguage: true,
  form: true,
  mood: true,
  summary: true,
  sourceEdition: true,
  contentBody: true,
  approvals: { select: APPROVAL_SELECT },
} satisfies Prisma.LiteraryVersionSelect;

const ISSUE_SELECT = {
  id: true,
  issueDate: true,
  currentRevision: {
    select: {
      id: true,
      action: true,
      reason: true,
      version: { select: VERSION_SELECT },
    },
  },
} satisfies Prisma.DailyIssueSelect;

const GRANT_SELECT = {
  grantedAt: true,
  version: { select: VERSION_SELECT },
} satisfies Prisma.LiteraryPublicGrantSelect;

export type IssueRecord = Prisma.DailyIssueGetPayload<{ select: typeof ISSUE_SELECT }>;
export type PublicVersionRecord = Prisma.LiteraryVersionGetPayload<{
  select: typeof VERSION_SELECT;
}>;
export type PublicGrantRecord = Prisma.LiteraryPublicGrantGetPayload<{
  select: typeof GRANT_SELECT;
}>;

export interface SelectionHistoryRow {
  issueDate: Date;
  workId: string;
  authorName: string;
  form: PublicVersionRecord['form'];
}

export interface RotationRepository {
  findIssueByDate(date: Date): Promise<IssueRecord | null>;
  listIssuesBetween(start: Date, endExclusive: Date): Promise<IssueRecord[]>;
  listRecentIssues(today: Date, limit: number): Promise<IssueRecord[]>;
  findPublicVersion(versionId: string, now: Date): Promise<PublicGrantRecord | null>;
  loadEligibleVersions(now: Date): Promise<PublicGrantRecord[]>;
  listSelectionHistory(beforeExclusive: Date): Promise<SelectionHistoryRow[]>;
  listRecentSelections(beforeExclusive: Date, limit: number): Promise<IssueRecord[]>;
  createIssue(date: Date, versionId: string): Promise<string>;
  appendRevision(
    issueId: string,
    action: 'SELECT' | 'REPLACE' | 'WITHDRAW',
    versionId: string | null,
    reason: string,
  ): Promise<string>;
}

@Injectable()
export class LiteratureRotationRepository implements RotationRepository {
  constructor(private readonly prisma: PrismaService) {}

  findIssueByDate(date: Date): Promise<IssueRecord | null> {
    return this.prisma.dailyIssue.findUnique({
      where: { issueDate: date },
      select: ISSUE_SELECT,
    });
  }

  listIssuesBetween(start: Date, endExclusive: Date): Promise<IssueRecord[]> {
    return this.prisma.dailyIssue.findMany({
      where: { issueDate: { gte: start, lt: endExclusive } },
      orderBy: { issueDate: 'asc' },
      select: ISSUE_SELECT,
    });
  }

  listRecentIssues(today: Date, limit: number): Promise<IssueRecord[]> {
    return this.prisma.dailyIssue.findMany({
      where: { issueDate: { lte: today }, currentRevision: { isNot: null } },
      orderBy: { issueDate: 'desc' },
      take: limit,
      select: ISSUE_SELECT,
    });
  }

  findPublicVersion(versionId: string, now: Date): Promise<PublicGrantRecord | null> {
    return this.prisma.literaryPublicGrant.findFirst({
      where: {
        AND: [activePublicGrantFilter(now), { versionId }],
      },
      select: GRANT_SELECT,
    });
  }

  loadEligibleVersions(now: Date): Promise<PublicGrantRecord[]> {
    return this.prisma.literaryPublicGrant.findMany({
      where: activePublicGrantFilter(now),
      orderBy: [{ grantedAt: 'desc' }, { versionId: 'desc' }],
      select: GRANT_SELECT,
    });
  }

  async listSelectionHistory(beforeExclusive: Date): Promise<SelectionHistoryRow[]> {
    const rows = await this.prisma.dailyIssueRevision.findMany({
      where: {
        action: { in: ['SELECT', 'REPLACE'] },
        versionId: { not: null },
        issue: { issueDate: { lt: beforeExclusive } },
      },
      select: {
        issue: { select: { issueDate: true } },
        version: { select: { workId: true, authorName: true, form: true } },
      },
    });

    return rows.flatMap((row) => {
      if (row.version === null) {
        return [];
      }
      return [
        {
          issueDate: row.issue.issueDate,
          workId: row.version.workId,
          authorName: row.version.authorName,
          form: row.version.form,
        },
      ];
    });
  }

  async listRecentSelections(beforeExclusive: Date, limit: number): Promise<IssueRecord[]> {
    return this.prisma.dailyIssue.findMany({
      where: {
        issueDate: { lt: beforeExclusive },
        currentRevision: { isNot: null },
      },
      orderBy: { issueDate: 'desc' },
      take: limit,
      select: ISSUE_SELECT,
    });
  }

  async createIssue(date: Date, versionId: string): Promise<string> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.dailyIssue.findUnique({
          where: { issueDate: date },
          select: { id: true },
        });
        if (existing !== null) {
          return existing.id;
        }

        const issue = await tx.dailyIssue.create({
          data: { issueDate: date },
          select: { id: true },
        });
        const revision = await tx.dailyIssueRevision.create({
          data: {
            issueId: issue.id,
            revisionNumber: 1,
            action: 'SELECT',
            versionId,
          },
          select: { id: true },
        });
        await tx.dailyIssue.update({
          where: { id: issue.id },
          data: { currentRevisionId: revision.id },
        });
        return issue.id;
      });
    } catch (error) {
      if (!isUniqueConflict(error)) {
        throw error;
      }
      const existing = await this.prisma.dailyIssue.findUnique({
        where: { issueDate: date },
        select: { id: true },
      });
      if (existing === null) {
        throw error;
      }
      return existing.id;
    }
  }

  appendRevision(
    issueId: string,
    action: 'SELECT' | 'REPLACE' | 'WITHDRAW',
    versionId: string | null,
    reason: string,
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "literary_daily_issues" WHERE "id" = ${issueId}::uuid FOR UPDATE`;

      const latest = await tx.dailyIssueRevision.aggregate({
        where: { issueId },
        _max: { revisionNumber: true },
      });
      const revision = await tx.dailyIssueRevision.create({
        data: {
          issueId,
          revisionNumber: (latest._max.revisionNumber ?? 0) + 1,
          action,
          versionId,
          reason,
        },
        select: { id: true },
      });
      await tx.dailyIssue.update({
        where: { id: issueId },
        data: { currentRevisionId: revision.id },
      });
      return revision.id;
    });
  }
}

function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

import { Inject, Injectable } from '@nestjs/common';
import type { Report } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { AccountService } from '../auth/account.service';
import { ApprovedStoryReader } from '../story/approved-story-reader.service';
import { StoryService } from '../story/story.service';
import {
  reportCreateBlockReason,
  reportDecisionOutcome,
  reportOpenKey,
  reportResolutionFor,
  toStoryReviewReason,
  validateReportDetails,
} from './domain/report';
import type {
  CreateReportDto,
  ReportDecisionDto,
  ReportListQueryDto,
} from './dto/report.dto';
import type {
  ReportCreatedDto,
  ReportDecisionResponseDto,
  ReportDto,
  ReportListDto,
  ReportStoryDto,
} from './dto/report-response.dto';
import { ReportRepository } from './repositories/report.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 20;

/**
 * 公开故事举报。
 *
 * 只读取 ApprovedStoryReader 的公开故事；不访问明信片、共途、日记或个人记忆。
 * 管理员不能处理针对自己故事的举报；下架复用 StoryService 的既有事务。
 */
@Injectable()
export class ReportService {
  constructor(
    private readonly reports: ReportRepository,
    private readonly stories: ApprovedStoryReader,
    private readonly storyService: StoryService,
    private readonly accounts: AccountService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async create(user: AuthenticatedUser, input: CreateReportDto): Promise<ReportCreatedDto> {
    const details = validateReportDetails(input.details);
    if (!details.ok) {
      throw AppError.validation([
        details.reason === 'blank' ? 'details:blank' : 'details:length',
      ]);
    }

    const story = await this.stories.findPublicById(input.targetId);
    if (!story) {
      throw AppError.resourceNotAccessible();
    }

    const openKey = reportOpenKey(user.id, input.targetType, input.targetId);
    const [existing, recentCount] = await Promise.all([
      this.reports.findOpenByKey(openKey),
      this.reports.countCreatedSince(user.id, new Date(Date.now() - DAY_MS)),
    ]);

    const blocked = reportCreateBlockReason({
      storyPublic: true,
      isSelf: story.authorId === user.id,
      hasOpen: existing !== null,
      overLimit: recentCount >= this.config.reportMaxPerDay,
    });
    if (blocked === 'SELF') {
      throw AppError.validation(['targetId:self']);
    }
    if (blocked === 'ALREADY_OPEN') {
      throw AppError.reportAlreadyOpen();
    }
    if (blocked === 'LIMIT_REACHED') {
      throw AppError.reportLimitReached();
    }
    if (blocked) {
      throw AppError.resourceNotAccessible();
    }

    const report = await this.reports.create({
      reporterId: user.id,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: details.value,
      openKey,
    });

    return {
      id: report.id,
      status: 'OPEN',
      createdAt: report.createdAt.toISOString(),
    };
  }

  async list(query: ReportListQueryDto): Promise<ReportListDto> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const offset = query.offset ?? 0;
    const rows = await this.reports.list({
      status: query.status ?? 'OPEN',
      limit,
      offset,
    });

    const reporterIds = Array.from(new Set(rows.map((row) => row.reporterId)));
    const accounts = await this.accounts.findPublicByIds(reporterIds);
    const nicknameById = new Map(accounts.map((account) => [account.id, account.nickname]));

    const items = await Promise.all(
      rows.map(async (row) => this.toDto(row, nicknameById)),
    );

    return { items, limit, offset };
  }

  async decide(
    user: AuthenticatedUser,
    id: string,
    input: ReportDecisionDto,
  ): Promise<ReportDecisionResponseDto> {
    const report = await this.reports.findById(id);
    if (!report) {
      throw AppError.resourceNotAccessible();
    }
    if (reportDecisionOutcome(report.status) === 'CONFLICT') {
      throw AppError.reportStateConflict();
    }

    const story = await this.stories.findPublicById(report.targetId);
    if (story && story.authorId === user.id) {
      throw AppError.forbidden('不能处理针对自己故事的举报');
    }

    if (input.action === 'REMOVE_STORY') {
      if (!story) {
        throw AppError.storyStateConflict('故事已不可见，请驳回这条举报');
      }
      await this.storyService.removeStoryForModeration(
        user,
        story.id,
        toStoryReviewReason(report.reason),
      );
    }

    const decision = reportResolutionFor(input.action);
    const resolved = await this.reports.resolve(id, {
      status: decision.status,
      resolution: decision.resolution,
      resolvedById: user.id,
      now: new Date(),
    });
    if (!resolved || !resolved.resolvedAt) {
      throw AppError.reportStateConflict();
    }

    return {
      id: resolved.id,
      status: decision.status,
      resolvedAt: resolved.resolvedAt.toISOString(),
    };
  }

  private async toDto(
    row: Report,
    nicknameById: Map<string, string>,
  ): Promise<ReportDto> {
    let story: ReportStoryDto | null = null;
    if (row.targetType === 'STORY') {
      const publicStory = await this.stories.findPublicById(row.targetId);
      if (publicStory) {
        story = {
          id: publicStory.id,
          title: publicStory.title,
          body: publicStory.body,
          topicTags: publicStory.topicTags,
        };
      }
    }

    return {
      id: row.id,
      status: row.status,
      reason: row.reason,
      details: row.details,
      createdAt: row.createdAt.toISOString(),
      reporter: {
        id: row.reporterId,
        nickname: nicknameById.get(row.reporterId) ?? '已注销用户',
      },
      target: {
        type: row.targetType,
        story,
      },
    };
  }
}

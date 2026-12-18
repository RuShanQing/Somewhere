import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma, Report } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import type { AdminContext, AuthenticatedUser } from '../../common/http/request.types';
import { AccountService } from '../auth/account.service';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { PostcardSafetyReader } from '../postcard/safety/postcard-safety-reader.service';
import { ApprovedStoryReader } from '../story/approved-story-reader.service';
import { StoryService, type StoryRemovalPostCommitEffect } from '../story/story.service';
import { BlockPolicy } from './block-policy.service';
import {
  MAX_GROUP_MEMBER_REPORTS,
  evidenceExcerpt,
  evidenceExpiresAt,
  isEvidenceExpired,
  parsePostcardEvidenceMetadata,
  postcardEvidenceMetadata,
  reportActionAllowed,
  reportCreateBlockReason,
  reportDecisionOutcome,
  reportGroupKey,
  reportOpenKey,
  reportResolutionFor,
  selectBatchStoryReviewReason,
  sortReportReasonCounts,
  toStoryReviewReason,
  validateReportDetails,
} from './domain/report';
import type {
  BatchReportDecisionDto,
  CreateReportDto,
  ReportDecisionDto,
  ReportListQueryDto,
} from './dto/report.dto';
import type {
  BatchReportDecisionResponseDto,
  MyReportListDto,
  ReportCreatedDto,
  ReportDecisionResponseDto,
  ReportDto,
  ReportEvidenceDto,
  ReportGroupDto,
  ReportGroupMemberDto,
  ReportListDto,
  ReportPostcardDto,
  ReportStoryDto,
} from './dto/report-response.dto';
import { ReportEvidenceRepository } from './repositories/report-evidence.repository';
import { ReportRepository } from './repositories/report.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 20;

/**
 * 举报处理。
 *
 * - 公开故事：只读取 ApprovedStoryReader 的公开内容；
 * - 私人明信片：只允许收件人对已送达信件发起，举报时冻结 300 字证据；
 * - 不提供私人内容的列表、搜索或导出，证据每次读取都写审计。
 */
@Injectable()
export class ReportService {
  private readonly logger = new Logger(ReportService.name);

  constructor(
    private readonly reports: ReportRepository,
    private readonly evidence: ReportEvidenceRepository,
    private readonly stories: ApprovedStoryReader,
    private readonly storyService: StoryService,
    private readonly postcards: PostcardSafetyReader,
    private readonly blocks: BlockPolicy,
    private readonly accounts: AccountService,
    private readonly writer: NotificationWriter,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async create(user: AuthenticatedUser, input: CreateReportDto): Promise<ReportCreatedDto> {
    const details = validateReportDetails(input.details);
    if (!details.ok) {
      throw AppError.validation([
        details.reason === 'blank' ? 'details:blank' : 'details:length',
      ]);
    }

    if (input.targetType === 'POSTCARD') {
      return this.createPostcardReport(user, input, details.value);
    }
    return this.createStoryReport(user, input, details.value);
  }

  private async createStoryReport(
    user: AuthenticatedUser,
    input: CreateReportDto,
    details: string | null,
  ): Promise<ReportCreatedDto> {
    const story = await this.stories.findPublicById(input.targetId);
    if (!story) {
      throw AppError.resourceNotAccessible();
    }

    const openKey = reportOpenKey(user.id, 'STORY', input.targetId);
    const [existing, recentCount] = await Promise.all([
      this.reports.findOpenByKey(openKey),
      this.reports.countCreatedSince(user.id, new Date(Date.now() - DAY_MS)),
    ]);

    this.assertCanCreate({
      targetVisible: true,
      isSelf: story.authorId === user.id,
      hasOpen: existing !== null,
      overLimit: recentCount >= this.config.reportMaxPerDay,
    });

    const report = await this.reports.create({
      reporterId: user.id,
      targetType: 'STORY',
      targetId: input.targetId,
      reason: input.reason,
      details,
      openKey,
    });

    return {
      id: report.id,
      status: 'OPEN',
      createdAt: report.createdAt.toISOString(),
    };
  }

  /**
   * 私人明信片举报：收件人 → 已送达 → 冻结证据。
   * 证据与举报行同事务写入，随后不再读取原信正文。
   */
  private async createPostcardReport(
    user: AuthenticatedUser,
    input: CreateReportDto,
    details: string | null,
  ): Promise<ReportCreatedDto> {
    const now = new Date();
    const postcard = await this.postcards.findReportableForReceiver(
      user.id,
      input.targetId,
      now,
    );
    if (!postcard) {
      throw AppError.resourceNotAccessible();
    }

    const openKey = reportOpenKey(user.id, 'POSTCARD', postcard.id);
    const [existing, recentCount, reporterBlockedSender] = await Promise.all([
      this.reports.findOpenByKey(openKey),
      this.reports.countCreatedSince(user.id, new Date(now.getTime() - DAY_MS)),
      this.blocks.isBlockedEitherDirection(user.id, postcard.senderId),
    ]);

    this.assertCanCreate({
      targetVisible: true,
      isSelf: postcard.senderId === user.id,
      hasOpen: existing !== null,
      overLimit: recentCount >= this.config.reportMaxPerDay,
    });

    const report = await this.reports.createPostcardReport(
      {
        reporterId: user.id,
        targetType: 'POSTCARD',
        targetId: postcard.id,
        reason: input.reason,
        details,
        openKey,
      },
      {
        excerpt: evidenceExcerpt(postcard.body),
        metadata: postcardEvidenceMetadata({
          sentAt: postcard.sentAt,
          deliveredAt: postcard.deliveredAt,
          passageId: postcard.passageId,
          reporterBlockedSender,
        }),
        createdAt: now,
        expiresAt: evidenceExpiresAt(now),
      },
    );

    return {
      id: report.id,
      status: 'OPEN',
      createdAt: report.createdAt.toISOString(),
    };
  }

  private assertCanCreate(context: Parameters<typeof reportCreateBlockReason>[0]): void {
    const blocked = reportCreateBlockReason(context);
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
  }

  /** U-20：本人举报状态追踪；严格白名单字段，不含证据、补充说明或操作管理员。 */
  async listMine(user: AuthenticatedUser): Promise<MyReportListDto> {
    const rows = await this.reports.listByReporter(user.id);
    return {
      items: rows.map((row) => ({
        id: row.id,
        targetType: row.targetType,
        reason: row.reason,
        status: row.status,
        resolutionAction: row.resolutionAction,
        createdAt: row.createdAt.toISOString(),
        resolvedAt: row.resolvedAt?.toISOString() ?? null,
      })),
    };
  }

  async list(query: ReportListQueryDto): Promise<ReportListDto> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const offset = query.offset ?? 0;
    const status = query.status ?? 'OPEN';
    if (query.grouped === true) {
      return this.listGrouped(status, limit, offset);
    }

    const rows = await this.reports.list({
      status,
      limit,
      offset,
    });

    const reporterIds = Array.from(new Set(rows.map((row) => row.reporterId)));
    const accounts = await this.accounts.findPublicByIds(reporterIds);
    const nicknameById = new Map(accounts.map((account) => [account.id, account.nickname]));
    const evidenceByReportId = new Map(
      (
        await this.evidence.findByReportIds(
          rows.filter((row) => row.targetType === 'POSTCARD').map((row) => row.id),
        )
      ).map((item) => [item.reportId, item]),
    );

    const items = await Promise.all(
      rows.map(async (row) => this.toDto(row, nicknameById, evidenceByReportId)),
    );

    return { items, grouped: false, limit, offset };
  }

  private async listGrouped(
    status: 'OPEN' | 'ALL',
    limit: number,
    offset: number,
  ): Promise<ReportListDto> {
    const { targetRows, memberRows, reasonRows } = await this.reports.listGroupedSnapshot({
      status,
      limit,
      offset,
      maxPerGroup: MAX_GROUP_MEMBER_REPORTS,
    });
    if (targetRows.length === 0) {
      return { items: [], grouped: true, groups: [], limit, offset };
    }

    const reporterIds = Array.from(new Set(memberRows.map((row) => row.reporterId)));
    const postcardReportIds = memberRows
      .filter((row) => row.targetType === 'POSTCARD')
      .map((row) => row.id);
    const [accounts, evidenceList] = await Promise.all([
      this.accounts.findPublicByIds(reporterIds),
      this.evidence.findByReportIds(postcardReportIds),
    ]);
    const nicknameById = new Map(accounts.map((account) => [account.id, account.nickname]));
    const evidenceByReportId = new Map(evidenceList.map((item) => [item.reportId, item]));

    const membersByGroupKey = new Map<string, typeof memberRows>();
    for (const row of memberRows) {
      const key = reportGroupKey(row.targetType, row.targetId);
      const list = membersByGroupKey.get(key);
      if (list) {
        list.push(row);
      } else {
        membersByGroupKey.set(key, [row]);
      }
    }

    const reasonsByGroupKey = new Map<string, Array<{ reason: typeof reasonRows[number]['reason']; count: number }>>();
    for (const row of reasonRows) {
      const key = reportGroupKey(row.targetType, row.targetId);
      const list = reasonsByGroupKey.get(key);
      const entry = { reason: row.reason, count: row.count };
      if (list) {
        list.push(entry);
      } else {
        reasonsByGroupKey.set(key, [entry]);
      }
    }

    const now = new Date();
    const groups: ReportGroupDto[] = await Promise.all(
      targetRows.map(async (targetRow) => {
        const key = reportGroupKey(targetRow.targetType, targetRow.targetId);
        const groupMembers = membersByGroupKey.get(key) ?? [];
        const reasonCounts = sortReportReasonCounts(reasonsByGroupKey.get(key) ?? []);

        let story: ReportStoryDto | null = null;
        let groupPostcard: ReportPostcardDto | null = null;
        let postcardTargetStatus: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED' = 'RESTRICTED';

        if (targetRow.targetType === 'STORY') {
          const publicStory = await this.stories.findPublicById(targetRow.targetId);
          if (publicStory) {
            story = {
              id: publicStory.id,
              title: publicStory.title,
              body: publicStory.body,
              topicTags: publicStory.topicTags,
            };
          }
        } else {
          const target = await this.postcards.findModerationTarget(targetRow.targetId);
          postcardTargetStatus =
            target && target.status !== 'DELIVERED_SUPPRESSED' ? target.status : 'RESTRICTED';
        }

        const reports: ReportGroupMemberDto[] = groupMembers.map((member) => {
          let memberPostcard: ReportPostcardDto | null = null;
          if (member.targetType === 'POSTCARD') {
            const evidence = evidenceByReportId.get(member.id);
            memberPostcard = {
              id: targetRow.targetId,
              status: postcardTargetStatus,
              evidenceAvailable: evidence ? !isEvidenceExpired(evidence.expiresAt, now) : false,
              evidenceExpiresAt: evidence?.expiresAt.toISOString() ?? null,
              evidenceViewed: evidence !== undefined && evidence.firstViewedAt !== null,
            };
          }
          return {
            id: member.id,
            status: member.status,
            reason: member.reason,
            details: member.details,
            createdAt: member.createdAt.toISOString(),
            reporter: {
              id: member.reporterId,
              nickname: nicknameById.get(member.reporterId) ?? '已注销用户',
            },
            postcard: memberPostcard,
          };
        });

        if (targetRow.targetType === 'POSTCARD') {
          const representative =
            reports.find((member) => member.status === 'OPEN') ?? reports[0];
          groupPostcard = representative?.postcard ?? {
            id: targetRow.targetId,
            status: postcardTargetStatus,
            evidenceAvailable: false,
            evidenceExpiresAt: null,
            evidenceViewed: false,
          };
        }

        return {
          targetType: targetRow.targetType,
          targetId: targetRow.targetId,
          openCount: targetRow.openCount,
          totalCount: targetRow.totalCount,
          reasonCounts,
          earliestCreatedAt: targetRow.earliestCreatedAt.toISOString(),
          latestCreatedAt: targetRow.latestCreatedAt.toISOString(),
          target: {
            type: targetRow.targetType,
            story,
            postcard: groupPostcard,
          },
          reports,
        };
      }),
    );

    return { items: [], grouped: true, groups, limit, offset };
  }

  /**
   * 读取证据：只按举报 ID 单条打开，过期返回 410，每次读取写审计。
   * 返回内容只有 300 字片段与白名单元数据。
   */
  async readEvidence(
    user: AdminContext,
    reportId: string,
    now = new Date(),
  ): Promise<ReportEvidenceDto> {
    const report = await this.reports.findById(reportId);
    if (!report || report.targetType !== 'POSTCARD') {
      throw AppError.resourceNotAccessible();
    }
    const existing = await this.evidence.findByReportId(reportId);
    if (!existing) {
      throw AppError.resourceNotAccessible();
    }
    if (isEvidenceExpired(existing.expiresAt, now)) {
      throw AppError.evidenceExpired();
    }

    const viewed = await this.evidence.recordView(reportId, user.id, now);
    if (!viewed) {
      throw AppError.resourceNotAccessible();
    }

    const target = await this.postcards.findModerationTarget(report.targetId);

    return {
      reportId,
      targetId: report.targetId,
      targetStatus: target && target.status !== 'DELIVERED_SUPPRESSED' ? target.status : null,
      excerpt: viewed.excerpt,
      metadata: parsePostcardEvidenceMetadata(viewed.metadata),
      createdAt: viewed.createdAt.toISOString(),
      expiresAt: viewed.expiresAt.toISOString(),
      firstViewedAt: viewed.firstViewedAt?.toISOString() ?? null,
      viewCount: viewed.viewCount,
    };
  }

  async decide(
    user: AdminContext,
    id: string,
    input: ReportDecisionDto,
  ): Promise<ReportDecisionResponseDto> {
    const report = await this.reports.findById(id);
    if (!report) {
      throw AppError.resourceNotAccessible();
    }
    if (!reportActionAllowed(report.targetType, input.action)) {
      throw AppError.validation(['action:invalid']);
    }
    if (reportDecisionOutcome(report.status) === 'CONFLICT') {
      throw AppError.reportStateConflict();
    }

    if (report.targetType === 'STORY') {
      return this.decideStoryReport(user, report, input);
    }
    return this.decidePostcardReport(user, report, input);
  }

  /**
   * 同目标未决举报批量裁决：
   * 单一事务内锁定目标所有 OPEN 举报并原子执行目标动作与完结更新，
   * 提交后向关联举报人（及受影响方）异步写入通知。
   */
  async decideBatch(
    user: AdminContext,
    input: BatchReportDecisionDto,
  ): Promise<BatchReportDecisionResponseDto> {
    if (!reportActionAllowed(input.targetType, input.action)) {
      throw AppError.validation(['action:invalid']);
    }

    // 避免在持锁事务内发起事务外查询（防止连接池自死锁）；authorId 不可变。
    if (input.targetType === 'STORY' && input.action === 'DISMISS') {
      const story = await this.stories.findPublicById(input.targetId);
      if (story && story.authorId === user.id) {
        throw AppError.forbidden('不能处理针对自己故事的举报');
      }
    }

    const decision = reportResolutionFor(input.action);
    const now = new Date();
    let storyRemovalEffect: StoryRemovalPostCommitEffect | null = null;
    let restrictedPostcardSenderId: string | null = null;

    const { resolvedReports, resolvedAt } = await this.reports.resolveOpenBatch({
      targetType: input.targetType,
      targetId: input.targetId,
      status: decision.status,
      resolution: decision.resolution,
      resolvedById: user.id,
      now,
      applyTargetActionInTx: async (tx: Prisma.TransactionClient, openReports: Report[]) => {
        if (input.targetType === 'STORY') {
          if (input.action === 'REMOVE_STORY') {
            const primaryReason = toStoryReviewReason(selectBatchStoryReviewReason(openReports));
            storyRemovalEffect = await this.storyService.removeStoryForModerationInTx(
              tx,
              user,
              input.targetId,
              primaryReason,
              now,
            );
          }
          return;
        }

        const target = await this.postcards.findModerationTargetInTx(tx, input.targetId);
        if (!target) {
          throw AppError.resourceNotAccessible();
        }
        if (target.senderId === user.id || target.receiverId === user.id) {
          throw AppError.forbidden('不能处理自己参与的举报');
        }
        if (input.action === 'RESTRICT_POSTCARD') {
          if (target.status !== 'DELIVERED') {
            throw AppError.postcardStateConflict('这封信已不在可处置状态');
          }
          const restricted = await this.postcards.restrictForModerationInTx(tx, target.id);
          if (!restricted) {
            throw AppError.postcardStateConflict('这封信已不在可处置状态');
          }
          restrictedPostcardSenderId = target.senderId;
        }
      },
    });

    if (storyRemovalEffect) {
      await this.storyService.runStoryRemovalPostCommitNotifications(storyRemovalEffect);
    }
    if (restrictedPostcardSenderId) {
      try {
        await this.writer.createPostcardRestricted({
          userId: restrictedPostcardSenderId,
          postcardId: input.targetId,
          decidedAt: now,
        });
      } catch (error) {
        this.logger.error(
          `postcard_restricted_notification_failed postcardId=${input.targetId}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }

    try {
      await this.writer.createReportResolvedBatch(
        resolvedReports.map((report) => ({
          userId: report.reporterId,
          reportId: report.id,
          resolvedAt,
        })),
      );
    } catch (error) {
      this.logger.error(
        `report_resolved_batch_notification_failed targetType=${input.targetType} targetId=${input.targetId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }

    return {
      targetType: input.targetType,
      targetId: input.targetId,
      status: decision.status,
      resolution: decision.resolution,
      resolvedCount: resolvedReports.length,
      resolvedReportIds: resolvedReports.map((report) => report.id),
      resolvedAt: resolvedAt.toISOString(),
    };
  }

  private async decideStoryReport(
    user: AdminContext,
    report: Report,
    input: ReportDecisionDto,
  ): Promise<ReportDecisionResponseDto> {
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

    return this.resolveReport(user, report.id, input.action);
  }

  private async decidePostcardReport(
    user: AdminContext,
    report: Report,
    input: ReportDecisionDto,
  ): Promise<ReportDecisionResponseDto> {
    const target = await this.postcards.findModerationTarget(report.targetId);
    if (!target) {
      throw AppError.resourceNotAccessible();
    }
    if (target.senderId === user.id || target.receiverId === user.id) {
      throw AppError.forbidden('不能处理自己参与的举报');
    }

    if (input.action === 'RESTRICT_POSTCARD') {
      if (target.status !== 'DELIVERED') {
        throw AppError.postcardStateConflict('这封信已不在可处置状态');
      }
      const restricted = await this.postcards.restrictForModeration(target.id);
      if (!restricted) {
        throw AppError.postcardStateConflict('这封信已不在可处置状态');
      }
      // 被举报人是发件人；只告诉他「内容已受限」，随机延迟释放，不含举报人、原因与正文。
      try {
        await this.writer.createPostcardRestricted({
          userId: target.senderId,
          postcardId: target.id,
          decidedAt: new Date(),
        });
      } catch (error) {
        this.logger.error(
          `postcard_restricted_notification_failed postcardId=${target.id}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }

    return this.resolveReport(user, report.id, input.action);
  }

  private async resolveReport(
    user: AdminContext,
    reportId: string,
    action: ReportDecisionDto['action'],
  ): Promise<ReportDecisionResponseDto> {
    const decision = reportResolutionFor(action);
    const resolved = await this.reports.resolve(reportId, {
      status: decision.status,
      resolution: decision.resolution,
      resolvedById: user.id,
      now: new Date(),
    });
    if (!resolved || !resolved.resolvedAt) {
      throw AppError.reportStateConflict();
    }

    // 裁决落库后向举报人回传结果；best-effort，失败不回滚裁决。
    try {
      await this.writer.createReportResolved({
        userId: resolved.reporterId,
        reportId: resolved.id,
        resolvedAt: resolved.resolvedAt,
      });
    } catch (error) {
      this.logger.error(
        `report_resolved_notification_failed reportId=${resolved.id}`,
        error instanceof Error ? error.stack : undefined,
      );
    }

    return {
      id: resolved.id,
      status: decision.status,
      resolution: decision.resolution,
      resolvedAt: resolved.resolvedAt.toISOString(),
    };
  }

  private async toDto(
    row: Report,
    nicknameById: Map<string, string>,
    evidenceByReportId: Map<string, { expiresAt: Date; firstViewedAt: Date | null }>,
  ): Promise<ReportDto> {
    let story: ReportStoryDto | null = null;
    let postcard: ReportPostcardDto | null = null;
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
    } else {
      const target = await this.postcards.findModerationTarget(row.targetId);
      const evidence = evidenceByReportId.get(row.id);
      postcard = {
        id: row.targetId,
        status: target && target.status !== 'DELIVERED_SUPPRESSED' ? target.status : 'RESTRICTED',
        evidenceAvailable: evidence ? !isEvidenceExpired(evidence.expiresAt, new Date()) : false,
        evidenceExpiresAt: evidence?.expiresAt.toISOString() ?? null,
        evidenceViewed: evidence !== undefined && evidence.firstViewedAt !== null,
      };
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
        postcard,
      },
    };
  }
}

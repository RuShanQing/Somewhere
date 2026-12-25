import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  accountSecuritySessionReplacedEventKey,
  diaryPageCreatedEventKey,
  invitationCancelledSourceEventKey,
  notebookSurpriseUnlockedEventKey,
  passageInvitationReceivedEventKey,
  passageInvitationRespondedEventKey,
  penpalConsentRequestedEventKey,
  postcardRestrictedEventKey,
  reportResolvedEventKey,
  sharedSpaceInvitedEventKey,
  storyReviewDecidedEventKey,
  volumeSealInvalidatedEventKey,
} from '../domain/notification';

export interface StoryReviewNotificationRow {
  userId: string;
  storyId: string;
  actionId: string;
  createdAt: Date;
}

export interface AccountSecurityNotificationInput {
  userId: string;
  sessionId: string;
  createdAt: Date;
}

export interface PostcardRestrictedNotificationInput {
  userId: string;
  /** 只用于库内唯一键去重；绝不写入 targetId，API 永不返回。 */
  postcardId: string;
  /** 随机延迟释放时间；同时作为 createdAt，避免暴露裁决瞬时时间。 */
  deliverAt: Date;
}

export interface PassageInvitationReceivedInput {
  userId: string;
  invitationId: string;
}

export interface PassageInvitationRespondedInput {
  userId: string;
  invitationId: string;
  targetType: 'PASSAGE' | 'INVITATION';
  targetId: string;
}

export interface InvitationCancelledSourceRow {
  userId: string;
  invitationId: string;
}

export interface PenpalConsentRequestedInput {
  /** 接收通知的一方（尚未同意的对方）。 */
  userId: string;
  requesterId: string;
  consentedAt: Date;
}

export interface SharedSpaceInvitedInput {
  userId: string;
  spaceId: string;
  invitationId: string;
}

export interface VolumeSealInvalidatedInput {
  userId: string;
  volumeId: string;
  /** 新 manifestHash 的短前缀；同一版本对同一成员只提醒一次。 */
  invalidationKey: string;
}

export interface DiaryPageCreatedRow {
  userId: string;
  diaryPageId: string;
}

export interface ReportResolvedInput {
  userId: string;
  reportId: string;
  resolvedAt: Date;
}

export interface NotebookSurpriseUnlockedInput {
  userId: string;
  entryId: string;
  surpriseId: string;
}

/**
 * 通知写入的窄仓储：只提供跨模块需要的幂等批量写入。
 * 全部依赖 (user_id, kind, event_key) 唯一键 + skipDuplicates；
 * 不读取用户、故事或任何正文，不保存主题、昵称、城市或邮箱。
 */
@Injectable()
export class NotificationWriterRepository {
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: Prisma.TransactionClient): Prisma.TransactionClient {
    return tx ?? (this.prisma as unknown as Prisma.TransactionClient);
  }

  async createStoryReviewDecisions(rows: StoryReviewNotificationRow[]): Promise<number> {
    if (rows.length === 0) {
      return 0;
    }
    const result = await this.prisma.notification.createMany({
      data: rows.map((row) => ({
        userId: row.userId,
        kind: 'STORY_REVIEW_DECIDED',
        targetType: 'STORY',
        targetId: row.storyId,
        eventKey: storyReviewDecidedEventKey(row.actionId),
        createdAt: row.createdAt,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  /**
   * 安全处置通知（U-19 防侧信道）：targetType=SYSTEM、targetId 为随机 UUID，
   * 严禁携带明信片 ID、送达时间或收件人标识；deliverAfter 与 createdAt 同为延迟释放时间。
   */
  async createPostcardRestricted(
    input: PostcardRestrictedNotificationInput,
  ): Promise<number> {
    const result = await this.prisma.notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'POSTCARD_RESTRICTED',
          targetType: 'SYSTEM',
          targetId: randomUUID(),
          eventKey: postcardRestrictedEventKey(input.postcardId),
          deliverAfter: input.deliverAt,
          createdAt: input.deliverAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count;
  }

  /** 账号安全通知只指向本人账号，不保存会话值、IP、设备或邮箱。 */
  async createAccountSecurity(input: AccountSecurityNotificationInput): Promise<number> {
    const result = await this.prisma.notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'ACCOUNT_SECURITY',
          targetType: 'ACCOUNT',
          targetId: input.userId,
          eventKey: accountSecuritySessionReplacedEventKey(input.sessionId),
          createdAt: input.createdAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count;
  }

  async createPassageInvitationReceived(
    input: PassageInvitationReceivedInput,
  ): Promise<number> {
    const createdAt = new Date();
    const result = await this.prisma.notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'PASSAGE_INVITATION_RECEIVED',
          targetType: 'INVITATION',
          targetId: input.invitationId,
          eventKey: passageInvitationReceivedEventKey(input.invitationId),
          createdAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count;
  }

  async createPassageInvitationResponded(
    input: PassageInvitationRespondedInput,
  ): Promise<number> {
    const createdAt = new Date();
    const result = await this.prisma.notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'PASSAGE_INVITATION_RESPONDED',
          targetType: input.targetType,
          targetId: input.targetId,
          eventKey: passageInvitationRespondedEventKey(input.invitationId),
          createdAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count;
  }

  /** 源故事撤回与管理员下架共用同一取消通知类型，前端文案完全一致。 */
  async createInvitationCancelledSourceInvalid(
    rows: InvitationCancelledSourceRow[],
  ): Promise<number> {
    if (rows.length === 0) {
      return 0;
    }
    const createdAt = new Date();
    const result = await this.prisma.notification.createMany({
      data: rows.map((row) => ({
        userId: row.userId,
        kind: 'INVITATION_CANCELLED_SOURCE_INVALID',
        targetType: 'INVITATION',
        targetId: row.invitationId,
        eventKey: invitationCancelledSourceEventKey(row.invitationId),
        createdAt,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  /** 单方信友请求：targetId 是请求者 ID，不含昵称、城市或正文。 */
  async createPenpalConsentRequested(input: PenpalConsentRequestedInput): Promise<number> {
    const result = await this.prisma.notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'PENPAL_CONSENT_REQUESTED',
          targetType: 'PENPAL',
          targetId: input.requesterId,
          eventKey: penpalConsentRequestedEventKey(
            input.requesterId,
            input.userId,
            input.consentedAt.getTime(),
          ),
          createdAt: input.consentedAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count;
  }

  async createSharedSpaceInvited(input: SharedSpaceInvitedInput): Promise<number> {
    const createdAt = new Date();
    const result = await this.prisma.notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'SHARED_SPACE_INVITED',
          targetType: 'SHARED_SPACE',
          targetId: input.spaceId,
          eventKey: sharedSpaceInvitedEventKey(input.invitationId),
          createdAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count;
  }

  /** 单方合册确认失效提醒：只指向年册 ID，不含书页标题或正文。 */
  async createVolumeSealInvalidated(
    input: VolumeSealInvalidatedInput,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const createdAt = new Date();
    const result = await this.db(tx).notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'VOLUME_SEAL_INVALIDATED',
          targetType: 'ANNUAL_VOLUME',
          targetId: input.volumeId,
          eventKey: volumeSealInvalidatedEventKey(
            input.volumeId,
            input.userId,
            input.invalidationKey,
          ),
          createdAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count;
  }

  /** 隐藏附页到期唤醒提醒：只向接收方写入中性入口，严禁携带正文或附件名。 */
  async createNotebookSurpriseUnlocked(
    input: NotebookSurpriseUnlockedInput,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const createdAt = new Date();
    const result = await this.db(tx).notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'NOTEBOOK_SURPRISE_UNLOCKED',
          targetType: 'NOTEBOOK_ENTRY',
          targetId: input.entryId,
          eventKey: notebookSurpriseUnlockedEventKey(input.surpriseId),
          createdAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count;
  }

  async createDiaryPageCreated(rows: DiaryPageCreatedRow[]): Promise<number> {
    if (rows.length === 0) {
      return 0;
    }
    const createdAt = new Date();
    const result = await this.prisma.notification.createMany({
      data: rows.map((row) => ({
        userId: row.userId,
        kind: 'DIARY_PAGE_CREATED',
        targetType: 'DIARY',
        targetId: row.diaryPageId,
        eventKey: diaryPageCreatedEventKey(row.diaryPageId, row.userId),
        createdAt,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  /** 举报裁决结果只回传举报人；不含被举报人、原因、证据或正文。 */
  async createReportResolved(input: ReportResolvedInput): Promise<number> {
    return this.createReportResolvedBatch([input]);
  }

  /** 批量举报裁决结果通知每位举报人；幂等键按 reportId 去重。 */
  async createReportResolvedBatch(rows: ReportResolvedInput[]): Promise<number> {
    if (rows.length === 0) {
      return 0;
    }
    const result = await this.prisma.notification.createMany({
      data: rows.map((row) => ({
        userId: row.userId,
        kind: 'REPORT_RESOLVED',
        targetType: 'REPORT',
        targetId: row.reportId,
        eventKey: reportResolvedEventKey(row.reportId),
        createdAt: row.resolvedAt,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }
}
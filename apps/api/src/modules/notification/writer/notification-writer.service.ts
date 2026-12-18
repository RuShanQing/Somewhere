import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../../../config/app-config';
import { computePostcardRestrictedDeliverAfter } from '../domain/notification';
import {
  NotificationWriterRepository,
  type AccountSecurityNotificationInput,
  type DiaryPageCreatedRow,
  type InvitationCancelledSourceRow,
  type NotebookSurpriseUnlockedInput,
  type PassageInvitationReceivedInput,
  type PassageInvitationRespondedInput,
  type PenpalConsentRequestedInput,
  type ReportResolvedInput,
  type SharedSpaceInvitedInput,
  type StoryReviewNotificationRow,
  type VolumeSealInvalidatedInput,
} from './notification-writer.repository';

export interface PostcardRestrictedNoticeInput {
  userId: string;
  postcardId: string;
  /** 裁决时间；只用于计算随机延迟窗口，绝不落库。 */
  decidedAt: Date;
}

/**
 * 跨模块可用的通知写入入口。
 *
 * 只负责幂等写入，不依赖 Story / Postcard / Passage / Auth，
 * 因此业务模块都可以安全依赖本模块而不形成模块循环。
 * 所有调用方在主业务事务提交后 best-effort 调用，失败不回滚主业务。
 */
@Injectable()
export class NotificationWriter {
  constructor(
    private readonly repository: NotificationWriterRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async createStoryReviewDecisions(rows: StoryReviewNotificationRow[]): Promise<number> {
    return this.repository.createStoryReviewDecisions(rows);
  }

  /** 登录顶替旧会话后调用；失败由调用方隔离，不影响登录结果。 */
  async createAccountSecurity(input: AccountSecurityNotificationInput): Promise<number> {
    return this.repository.createAccountSecurity(input);
  }

  /**
   * 安全处置后通知发件人（U-19 防侧信道）：服务端在配置的随机窗口内延迟释放，
   * 通知脱敏不含明信片 ID / 送达时间 / 收件人标识；失败不影响裁决结果。
   */
  async createPostcardRestricted(input: PostcardRestrictedNoticeInput): Promise<number> {
    const deliverAt = computePostcardRestrictedDeliverAfter(
      input.decidedAt,
      this.config.postcardRestrictedNoticeMinDelayMs,
      this.config.postcardRestrictedNoticeMaxDelayMs,
    );
    return this.repository.createPostcardRestricted({
      userId: input.userId,
      postcardId: input.postcardId,
      deliverAt,
    });
  }

  async createPassageInvitationReceived(
    input: PassageInvitationReceivedInput,
  ): Promise<number> {
    return this.repository.createPassageInvitationReceived(input);
  }

  async createPassageInvitationResponded(
    input: PassageInvitationRespondedInput,
  ): Promise<number> {
    return this.repository.createPassageInvitationResponded(input);
  }

  async createInvitationCancelledSourceInvalid(
    rows: InvitationCancelledSourceRow[],
  ): Promise<number> {
    return this.repository.createInvitationCancelledSourceInvalid(rows);
  }

  async createPenpalConsentRequested(input: PenpalConsentRequestedInput): Promise<number> {
    return this.repository.createPenpalConsentRequested(input);
  }

  async createSharedSpaceInvited(input: SharedSpaceInvitedInput): Promise<number> {
    return this.repository.createSharedSpaceInvited(input);
  }

  /** 整理期改版或附页解锁使单方合册确认失效时调用；支持随业务事务原子提交。 */
  async createVolumeSealInvalidated(
    input: VolumeSealInvalidatedInput,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return this.repository.createVolumeSealInvalidated(input, tx);
  }

  /** U-17 隐藏附页到期中性唤醒：仅面向接收成员，不含载荷正文或文件名。 */
  async createNotebookSurpriseUnlocked(
    input: NotebookSurpriseUnlockedInput,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return this.repository.createNotebookSurpriseUnlocked(input, tx);
  }

  async createDiaryPageCreated(rows: DiaryPageCreatedRow[]): Promise<number> {
    return this.repository.createDiaryPageCreated(rows);
  }

  async createReportResolved(input: ReportResolvedInput): Promise<number> {
    return this.repository.createReportResolved(input);
  }

  async createReportResolvedBatch(rows: ReportResolvedInput[]): Promise<number> {
    return this.repository.createReportResolvedBatch(rows);
  }
}
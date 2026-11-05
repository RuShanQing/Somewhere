import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  accountSecuritySessionReplacedEventKey,
  postcardRestrictedEventKey,
  storyReviewDecidedEventKey,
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
  postcardId: string;
  createdAt: Date;
}

/**
 * 通知写入的窄仓储：只提供跨模块需要的幂等批量写入。
 * 不读取用户、故事或任何正文。
 */
@Injectable()
export class NotificationWriterRepository {
  constructor(private readonly prisma: PrismaService) {}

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

  /** 安全处置通知只指向被限制的明信片，不保存举报人、原因或正文。 */
  async createPostcardRestricted(
    input: PostcardRestrictedNotificationInput,
  ): Promise<number> {
    const result = await this.prisma.notification.createMany({
      data: [
        {
          userId: input.userId,
          kind: 'POSTCARD_RESTRICTED',
          targetType: 'POSTCARD',
          targetId: input.postcardId,
          eventKey: postcardRestrictedEventKey(input.postcardId),
          createdAt: input.createdAt,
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
}

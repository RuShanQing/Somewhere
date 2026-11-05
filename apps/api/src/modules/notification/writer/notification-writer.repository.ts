import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { storyReviewDecidedEventKey } from '../domain/notification';

export interface StoryReviewNotificationRow {
  userId: string;
  storyId: string;
  actionId: string;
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
}

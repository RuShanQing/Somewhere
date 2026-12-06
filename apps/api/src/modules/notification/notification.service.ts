import { Injectable } from '@nestjs/common';
import type { Notification } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { PostcardReader } from '../postcard/postcard-reader.service';
import { StoryReviewReader } from '../story/story-review-reader.service';
import {
  NOTIFICATION_CURSOR_ERROR,
  NOTIFICATION_PAGE_DEFAULT,
  decodeNotificationCursor,
  deliveryNotificationWindow,
  encodeNotificationCursor,
  postcardDeliveredEventKey,
  storyReviewNotificationWindow,
  type NotificationCursor,
} from './domain/notification';
import type {
  NotificationDismissResponseDto,
  NotificationDto,
  NotificationListDto,
  NotificationListQueryDto,
  NotificationUnreadCountDto,
} from './dto/notification.dto';
import { NotificationRepository } from './repositories/notification.repository';
import { NotificationWriter } from './writer/notification-writer.service';

@Injectable()
export class NotificationService {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly postcards: PostcardReader,
    private readonly storyReviews: StoryReviewReader,
    private readonly writer: NotificationWriter,
  ) {}

  async list(
    user: AuthenticatedUser,
    query: NotificationListQueryDto,
  ): Promise<NotificationListDto> {
    const now = new Date();
    const limit = query.limit ?? NOTIFICATION_PAGE_DEFAULT;
    const cursor = this.parseCursor(query.cursor);
    const rows = await this.notifications.listByUser(user.id, limit + 1, cursor, now);
    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const unreadCount = await this.notifications.countUnread(user.id, now);
    const last = visible.at(-1);

    return {
      items: visible.map((row) => this.toDto(row)),
      nextCursor:
        hasMore && last
          ? encodeNotificationCursor({ at: last.createdAt, id: last.id })
          : null,
      unreadCount,
    };
  }

  async unreadCount(user: AuthenticatedUser): Promise<NotificationUnreadCountDto> {
    return { unreadCount: await this.notifications.countUnread(user.id, new Date()) };
  }

  async dismiss(
    user: AuthenticatedUser,
    id: string,
  ): Promise<NotificationDismissResponseDto> {
    const now = new Date();
    const row = await this.notifications.markDismissed(user.id, id, now);
    if (!row) {
      throw AppError.resourceNotAccessible();
    }
    return {
      id: row.id,
      dismissedAt: (row.dismissedAt ?? now).toISOString(),
    };
  }

  /**
   * Worker 组合根在投递后调用。事实源是 postcards 的 DELIVERED 状态，
   * 通知是可重放的派生数据：写入失败不回滚投递，下一轮扫描按唯一键补齐。
   * 不读取或保存信件正文、寄件人与城市。
   */
  async syncDeliveredPostcards(now = new Date()): Promise<number> {
    const { from, to } = deliveryNotificationWindow(now);
    const delivered = await this.postcards.listDeliveredBetween(from, to);
    if (delivered.length === 0) {
      return 0;
    }
    return this.notifications.createDelivered(
      delivered.map((item) => ({
        userId: item.receiverId,
        postcardId: item.postcardId,
        eventKey: postcardDeliveredEventKey(item.postcardId),
      })),
    );
  }

  /**
   * 审核结论的补发：审核成功时已经即时写入，这里只补最近 7 天内遗漏的动作。
   * 重复扫描由 (user_id, kind, event_key) 唯一键兜底。
   */
  async syncStoryReviewDecisions(now = new Date()): Promise<number> {
    const { from, to } = storyReviewNotificationWindow(now);
    const actions = await this.storyReviews.listReviewActionsBetween(from, to);
    return this.writer.createStoryReviewDecisions(
      actions.map((action) => ({
        userId: action.authorId,
        storyId: action.storyId,
        actionId: action.actionId,
        createdAt: action.createdAt,
      })),
    );
  }

  private parseCursor(raw: string | undefined): NotificationCursor | null {
    if (raw === undefined) {
      return null;
    }
    const cursor = decodeNotificationCursor(raw);
    if (!cursor) {
      throw AppError.validation([NOTIFICATION_CURSOR_ERROR]);
    }
    return cursor;
  }

  private toDto(row: Notification): NotificationDto {
    return {
      id: row.id,
      kind: row.kind,
      target: {
        type: row.targetType,
        id: row.targetId,
      },
      createdAt: row.createdAt.toISOString(),
      dismissedAt: row.dismissedAt?.toISOString() ?? null,
    };
  }
}

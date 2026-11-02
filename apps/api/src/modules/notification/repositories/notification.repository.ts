import { Injectable } from '@nestjs/common';
import type { Notification } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { NotificationCursor } from '../domain/notification';

/**
 * 通知唯一的数据访问点。
 * 所有读写都显式带 userId；通知表不保存任何信件正文。
 */
@Injectable()
export class NotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listByUser(
    userId: string,
    limit: number,
    cursor: NotificationCursor | null,
  ): Promise<Notification[]> {
    return this.prisma.notification.findMany({
      where: {
        userId,
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.at } },
                { createdAt: cursor.at, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
  }

  async findByIdForUser(userId: string, id: string): Promise<Notification | null> {
    return this.prisma.notification.findFirst({ where: { id, userId } });
  }

  /** 只有未处理的通知会被更新；已处理的保持首次 dismissedAt，实现幂等。 */
  async markDismissed(
    userId: string,
    id: string,
    dismissedAt: Date,
  ): Promise<Notification | null> {
    const existing = await this.findByIdForUser(userId, id);
    if (!existing) {
      return null;
    }
    if (existing.dismissedAt) {
      return existing;
    }
    await this.prisma.notification.updateMany({
      where: { id, userId, dismissedAt: null },
      data: { dismissedAt },
    });
    return this.prisma.notification.findFirst({ where: { id, userId } });
  }

  async countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, dismissedAt: null },
    });
  }

  /**
   * 派生写入：同一 (userId, kind, eventKey) 只会存在一条。
   * 并发与重复扫描由数据库唯一键 + skipDuplicates 兜底。
   */
  async createDelivered(
    rows: Array<{ userId: string; postcardId: string; eventKey: string }>,
  ): Promise<number> {
    if (rows.length === 0) {
      return 0;
    }
    const result = await this.prisma.notification.createMany({
      data: rows.map((row) => ({
        userId: row.userId,
        kind: 'POSTCARD_DELIVERED',
        targetType: 'POSTCARD',
        targetId: row.postcardId,
        eventKey: row.eventKey,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }
}

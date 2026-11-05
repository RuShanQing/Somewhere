import { Injectable } from '@nestjs/common';
import {
  NotificationWriterRepository,
  type StoryReviewNotificationRow,
} from './notification-writer.repository';

/**
 * 跨模块可用的通知写入入口。
 *
 * 只负责幂等写入，不依赖 Story / Postcard / Passage，
 * 因此 StoryModule 可以安全依赖本模块而不形成模块循环。
 */
@Injectable()
export class NotificationWriter {
  constructor(private readonly repository: NotificationWriterRepository) {}

  async createStoryReviewDecisions(rows: StoryReviewNotificationRow[]): Promise<number> {
    return this.repository.createStoryReviewDecisions(rows);
  }
}

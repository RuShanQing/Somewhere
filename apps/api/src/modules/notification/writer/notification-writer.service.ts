import { Injectable } from '@nestjs/common';
import {
  NotificationWriterRepository,
  type AccountSecurityNotificationInput,
  type PostcardRestrictedNotificationInput,
  type StoryReviewNotificationRow,
} from './notification-writer.repository';

/**
 * 跨模块可用的通知写入入口。
 *
 * 只负责幂等写入，不依赖 Story / Postcard / Passage / Auth，
 * 因此 StoryModule 与 AuthModule 都可以安全依赖本模块而不形成模块循环。
 */
@Injectable()
export class NotificationWriter {
  constructor(private readonly repository: NotificationWriterRepository) {}

  async createStoryReviewDecisions(rows: StoryReviewNotificationRow[]): Promise<number> {
    return this.repository.createStoryReviewDecisions(rows);
  }

  /** 登录顶替旧会话后调用；失败由调用方隔离，不影响登录结果。 */
  async createAccountSecurity(input: AccountSecurityNotificationInput): Promise<number> {
    return this.repository.createAccountSecurity(input);
  }

  /** 安全处置后通知被处置内容的一方；失败不影响裁决结果。 */
  async createPostcardRestricted(
    input: PostcardRestrictedNotificationInput,
  ): Promise<number> {
    return this.repository.createPostcardRestricted(input);
  }
}

import { Injectable } from '@nestjs/common';
import type { StoryReviewDecision, StoryReviewReason } from '@prisma/client';
import { StoryReviewActionRepository } from './repositories/story-review-action.repository';

export interface StoryAuditActionRow {
  id: string;
  storyId: string;
  moderatorId: string;
  action: StoryReviewDecision;
  reasonCode: StoryReviewReason | null;
  createdAt: Date;
}

/**
 * A-05 审计中心的故事审核窄读取接口。
 * 只暴露审核留痕字段，不返回故事正文、标题或作者邮箱。
 */
@Injectable()
export class StoryAuditReader {
  constructor(private readonly reviewActions: StoryReviewActionRepository) {}

  listReviewActions(query: {
    from?: Date | null;
    to?: Date | null;
    actorAdminId?: string;
    action?: StoryReviewDecision;
    targetId?: string;
    cursor?: { at: Date; id: string } | null;
    take: number;
  }): Promise<StoryAuditActionRow[]> {
    return this.reviewActions.listForAudit(query);
  }
}
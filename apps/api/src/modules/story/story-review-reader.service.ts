import { Injectable } from '@nestjs/common';
import type { StoryReviewDecision } from '@prisma/client';
import { StoryRepository } from './repositories/story.repository';

export interface StoryReviewActionView {
  actionId: string;
  storyId: string;
  authorId: string;
  action: StoryReviewDecision;
  createdAt: Date;
}

/**
 * 审核结论通知的窄读取接口。
 * 只暴露通知所需字段，不返回标题、正文、原因码、审核员或举报信息。
 */
@Injectable()
export class StoryReviewReader {
  constructor(private readonly stories: StoryRepository) {}

  listReviewActionsBetween(from: Date, to: Date): Promise<StoryReviewActionView[]> {
    return this.stories.listReviewActionsBetween(from, to);
  }
}

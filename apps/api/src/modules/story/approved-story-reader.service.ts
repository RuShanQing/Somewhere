import { Injectable } from '@nestjs/common';
import type { Story } from '@prisma/client';
import type {
  PublicInvitationTarget,
  PublicStoryQuery,
} from './repositories/story.repository';
import { StoryRepository } from './repositories/story.repository';
import type { PublicCityStorySummary } from './story.types';

export interface StoryInvitationTarget {
  storyId: string;
  title: string;
  authorId: string;
  acceptsPassageInvites: boolean;
}

export interface StoryOperationalMetricsSummary {
  pending: number;
  approved: number;
  rejected: number;
  removed: number;
  publicByCity: Array<{ cityId: string; approvedCount: number }>;
}

/**
 * 城市故事站与世界记忆地图唯一的公开读取入口。
 * 其他模块不得自行拼装 reviewStatus / publishedAt / archivedAt 条件。
 */
@Injectable()
export class ApprovedStoryReader {
  constructor(private readonly stories: StoryRepository) {}

  listPublic(query: PublicStoryQuery): Promise<Story[]> {
    return this.stories.listPublic(query);
  }

  findPublicById(id: string): Promise<Story | null> {
    return this.stories.findPublicById(id);
  }

  /** 有活跃公开故事的城市聚合；世界记忆地图入口只允许通过这里读取。 */
  listPublicCitySummaries(filter: {
    topic: string | null;
    moodTags: readonly string[] | null;
  }): Promise<PublicCityStorySummary[]> {
    return this.stories.groupPublicByCity(filter);
  }

  /** 邀请创建只读取作者与开关；不返回正文。 */
  async readInvitationTarget(storyId: string): Promise<StoryInvitationTarget | null> {
    const target: PublicInvitationTarget | null =
      await this.stories.findPublicInvitationTarget(storyId);
    if (!target) {
      return null;
    }
    return {
      storyId: target.id,
      title: target.title,
      authorId: target.authorId,
      acceptsPassageInvites: target.inviteOptIn,
    };
  }

  /**
   * A-06 离线聚合专用：单一 RepeatableRead 事务返回审核状态计数（排除 DRAFT）
   * 与复用唯一公开谓词的城市分布；不返回正文、标题、作者或邮箱。
   */
  summarizeOperationalMetrics(): Promise<StoryOperationalMetricsSummary> {
    return this.stories.summarizeOperationalMetrics();
  }

  /** 邀请列表只读取公开故事标题；撤回/下架后不返回。 */
  findPublicSummaries(storyIds: string[]): Promise<Array<{ id: string; title: string }>> {
    return this.stories.findPublicSummaries(storyIds);
  }
}

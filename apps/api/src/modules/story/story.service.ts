import { Inject, Injectable, Logger } from '@nestjs/common';
import type { City, Prisma, Story, StoryReviewReason } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import type { AdminContext, AuthenticatedUser } from '../../common/http/request.types';
import { AccountRestrictionReaderService } from '../admin/restriction/account-restriction-reader.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { PassageInvitationInvalidator } from '../passage/invalidation/passage-invitation-invalidator.service';
import { CityService } from '../profile/city.service';
import { checkStoryPrivacy } from './domain/privacy-precheck';
import {
  validateStoryBody,
  validateStoryTags,
  validateStoryTitle,
} from './domain/story-content';
import { buildStoryEmbeddingText } from './domain/story-embedding-text';
import { canSubmitStory } from './domain/story-state';
import type {
  CreateStoryDto,
  StoryDecisionDto,
  StoryInviteOptInDto,
  UpdateStoryDto,
} from './dto/story.dto';
import type {
  OwnStoryDto,
  StoryCityDto,
  StoryDecisionResponseDto,
  StoryInviteOptInResponseDto,
  StoryPrivacyCheckResponseDto,
} from './dto/story-response.dto';
import { StoryRepository } from './repositories/story.repository';
import { StoryReviewActionRepository } from './repositories/story-review-action.repository';
import { StorySemanticRepository } from './repositories/story-semantic.repository';

const MINE_LIMIT = 50;

export interface StoryRemovalPostCommitEffect {
  story: Story;
  reviewActionId: string;
  cancelled: Array<{ id: string; initiatorId: string }>;
}

/** 仅驳回与管理员下架向作者本人回显原因码；作者自行撤回不展示。 */
function needsDecisionReason(story: Story): boolean {
  return (
    story.reviewStatus === 'REJECTED' ||
    (story.reviewStatus === 'REMOVED' && story.removedBy === 'ADMIN')
  );
}

function decisionReasonFor(
  story: Story,
  reasonById: Map<string, StoryReviewReason | null>,
): StoryReviewReason | null {
  return needsDecisionReason(story) ? (reasonById.get(story.id) ?? null) : null;
}

/** 作者生命周期（草稿/提交/撤回/邀请开关）与审核处置；公开读取见 StoryDiscoveryService。 */
@Injectable()
export class StoryService {
  private readonly logger = new Logger(StoryService.name);

  constructor(
    private readonly stories: StoryRepository,
    private readonly reviewActions: StoryReviewActionRepository,
    private readonly semantic: StorySemanticRepository,
    private readonly cities: CityService,
    private readonly notificationWriter: NotificationWriter,
    private readonly invitationInvalidator: PassageInvitationInvalidator,
    private readonly restrictions: AccountRestrictionReaderService,
    private readonly embeddings: EmbeddingService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async createStory(user: AuthenticatedUser, input: CreateStoryDto): Promise<OwnStoryDto> {
    const title = this.requireTitle(input.title);
    const body = this.requireBody(input.body);
    const tags = this.requireTags(input.topicTags ?? []);
    const city = await this.requireCity(input.cityId);

    const story = await this.stories.create({
      authorId: user.id,
      cityId: city.id,
      title,
      body,
      topicTags: tags,
      inviteOptIn: input.acceptsPassageInvites ?? false,
    });
    return this.toOwnStory(story, city);
  }

  async listMine(user: AuthenticatedUser): Promise<OwnStoryDto[]> {
    const rows = await this.stories.listMine(user.id, MINE_LIMIT, 0);
    const [cityById, reasonById] = await Promise.all([
      this.loadCities(rows),
      this.reviewActions.findLatestDecisionReasons(rows.filter(needsDecisionReason).map((s) => s.id)),
    ]);
    return rows.map((story) =>
      this.toOwnStory(story, this.cityFor(story, cityById), decisionReasonFor(story, reasonById)),
    );
  }

  async getMine(user: AuthenticatedUser, id: string): Promise<OwnStoryDto> {
    const story = await this.requireOwned(user, id);
    const [city, reasonById] = await Promise.all([
      this.requireCity(story.cityId, false),
      this.reviewActions.findLatestDecisionReasons(needsDecisionReason(story) ? [story.id] : []),
    ]);
    return this.toOwnStory(story, city, decisionReasonFor(story, reasonById));
  }

  async updateStory(
    user: AuthenticatedUser,
    id: string,
    input: UpdateStoryDto,
  ): Promise<OwnStoryDto> {
    if (
      input.title === undefined &&
      input.body === undefined &&
      input.topicTags === undefined &&
      input.cityId === undefined &&
      input.acceptsPassageInvites === undefined
    ) {
      throw AppError.validation(['body:empty']);
    }

    const data: {
      title?: string;
      body?: string;
      topicTags?: string[];
      cityId?: string;
      inviteOptIn?: boolean;
    } = {};
    if (input.title !== undefined) {
      data.title = this.requireTitle(input.title);
    }
    if (input.body !== undefined) {
      data.body = this.requireBody(input.body);
    }
    if (input.topicTags !== undefined) {
      data.topicTags = this.requireTags(input.topicTags);
    }
    if (input.cityId !== undefined) {
      data.cityId = (await this.requireCity(input.cityId)).id;
    }
    if (input.acceptsPassageInvites !== undefined) {
      data.inviteOptIn = input.acceptsPassageInvites;
    }

    const updated = await this.stories.updateOwned(id, user.id, data);
    if (!updated) {
      throw AppError.resourceNotAccessible();
    }
    const [city, reasonById] = await Promise.all([
      this.requireCity(updated.cityId, false),
      this.reviewActions.findLatestDecisionReasons(needsDecisionReason(updated) ? [updated.id] : []),
    ]);
    return this.toOwnStory(updated, city, decisionReasonFor(updated, reasonById));
  }

  async checkStoryPrivacy(
    user: AuthenticatedUser,
    id: string,
  ): Promise<StoryPrivacyCheckResponseDto> {
    const story = await this.requireOwned(user, id);
    if (!canSubmitStory(story.reviewStatus)) {
      throw AppError.storyStateConflict('只有草稿或未通过的故事可以进行提交前隐私预检');
    }
    return checkStoryPrivacy({
      title: story.title,
      body: story.body,
      topicTags: story.topicTags,
    });
  }

  async submitStory(user: AuthenticatedUser, id: string): Promise<OwnStoryDto> {
    const now = new Date();
    // U-05：有效 POSTING_RESTRICTED / LOGIN_SUSPENDED 拒绝提交审核。
    if (await this.restrictions.hasActive(user.id, ['POSTING_RESTRICTED', 'LOGIN_SUSPENDED'], now)) {
      throw AppError.accountRestricted('账号当前处于受限状态，暂时无法提交故事');
    }
    const windowStart = new Date(
      now.getTime() - this.config.storySubmissionWindowDays * 24 * 60 * 60 * 1000,
    );
    const story = await this.stories.submitOwned(
      id,
      user.id,
      now,
      windowStart,
      this.config.storyMaxSubmissionsPerWindow,
    );
    const city = await this.requireCity(story.cityId, false);
    return this.toOwnStory(story, city);
  }

  async deleteStory(user: AuthenticatedUser, id: string): Promise<void> {
    const deleted = await this.stories.deleteDraft(id, user.id);
    if (!deleted) {
      throw AppError.resourceNotAccessible();
    }
  }

  async withdrawStory(user: AuthenticatedUser, id: string): Promise<OwnStoryDto> {
    const now = new Date();
    // U-11：撤回同事务作废源自该故事的全部 PENDING 邀请并退回托管草稿。
    let cancelled: Array<{ id: string; initiatorId: string }> = [];
    const story = await this.stories.withdrawOwned(id, user.id, now, async (tx, storyId) => {
      cancelled = await this.invitationInvalidator.cancelPendingForStoryInTx(tx, storyId, now);
    });
    await this.notifyInvitationsCancelled(cancelled);
    const city = await this.requireCity(story.cityId, false);
    return this.toOwnStory(story, city);
  }

  async setInviteOptIn(
    user: AuthenticatedUser,
    id: string,
    input: StoryInviteOptInDto,
  ): Promise<StoryInviteOptInResponseDto> {
    const story = await this.requireOwned(user, id);
    if (story.reviewStatus !== 'APPROVED') {
      throw AppError.storyStateConflict('只有审核通过的故事可以改变邀请开关');
    }
    const updated = await this.stories.setInviteOptIn(
      id,
      user.id,
      input.acceptsPassageInvites,
    );
    if (!updated) {
      throw AppError.resourceNotAccessible();
    }
    return {
      id: updated.id,
      acceptsPassageInvites: updated.inviteOptIn,
    };
  }

  async decideStory(
    user: AdminContext,
    id: string,
    input: StoryDecisionDto,
  ): Promise<StoryDecisionResponseDto> {
    if (input.action === 'APPROVE' && input.reasonCode !== undefined) {
      throw AppError.validation(['reasonCode:notAllowedForApprove']);
    }
    const now = new Date();
    let cancelled: Array<{ id: string; initiatorId: string }> = [];
    const { story, reviewActionId } = await this.stories.decideStory({
      storyId: id,
      moderatorId: user.id,
      decision: input.action,
      reasonCode: input.reasonCode ?? null,
      now,
      // U-11/A-02：下架同事务作废源自该故事的全部 PENDING 邀请并退回托管草稿。
      onRemovedInTx: async (tx, storyId) => {
        cancelled = await this.invitationInvalidator.cancelPendingForStoryInTx(tx, storyId, now);
      },
    });
    await this.notifyInvitationsCancelled(cancelled);
    await this.notifyReviewDecision(story, reviewActionId);
    if (input.action === 'APPROVE') {
      await this.refreshStoryEmbedding(story);
    }
    return {
      id: story.id,
      reviewStatus: story.reviewStatus,
      publishedAt: story.publishedAt?.toISOString() ?? null,
    };
  }

  /**
   * 举报裁决复用故事下架的既有规则与审计；不读取任何私人内容。
   * 调用方已确认故事当前公开；这里仍由 decideStory 再次校验状态与自审限制。
   */
  async removeStoryForModeration(
    user: AdminContext,
    id: string,
    reasonCode: StoryReviewReason,
  ): Promise<void> {
    await this.decideStory(user, id, {
      action: 'REMOVE',
      reasonCode,
    });
  }

  /**
   * 在调用方事务内执行故事下架（供同目标举报批量裁决原子提交使用）。
   * 事务提交后由调用方调用 `runStoryRemovalPostCommitNotifications` 发送通知。
   */
  async removeStoryForModerationInTx(
    tx: Prisma.TransactionClient,
    user: AdminContext,
    id: string,
    reasonCode: StoryReviewReason,
    now: Date,
  ): Promise<StoryRemovalPostCommitEffect> {
    let cancelled: Array<{ id: string; initiatorId: string }> = [];
    const { story, reviewActionId } = await this.stories.decideStoryInTx(tx, {
      storyId: id,
      moderatorId: user.id,
      decision: 'REMOVE',
      reasonCode,
      now,
      requirePublic: true,
      onRemovedInTx: async (innerTx, storyId) => {
        cancelled = await this.invitationInvalidator.cancelPendingForStoryInTx(
          innerTx,
          storyId,
          now,
        );
      },
    });
    return { story, reviewActionId, cancelled };
  }

  /** 故事下架事务提交后的 best-effort 通知（取消待回应邀请 + 通知作者）。 */
  async runStoryRemovalPostCommitNotifications(
    effect: StoryRemovalPostCommitEffect,
  ): Promise<void> {
    await this.notifyInvitationsCancelled(effect.cancelled);
    await this.notifyReviewDecision(effect.story, effect.reviewActionId);
  }

  /**
   * 审核通过后尽力生成公开故事向量；失败只记 storyId + reason（绝不记标题/正文），
   * 不影响发布结果。写回带公开谓词，撤回/下架竞态时丢弃过期向量。
   */
  private async refreshStoryEmbedding(story: Story): Promise<void> {
    try {
      const text = buildStoryEmbeddingText({
        title: story.title,
        body: story.body,
        topicTags: story.topicTags,
      });
      if (text === null) {
        return;
      }
      const vector = await this.embeddings.embedPublicText(text);
      await this.semantic.setStoryEmbeddingIfPublic(
        story.id,
        this.embeddings.formatVectorLiteral(vector),
      );
    } catch (error) {
      this.logger.warn(
        `story_embedding_refresh_failed storyId=${story.id} reason=${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * 源故事失效的取消通知：撤回与下架产生完全一致的类型与文案。
   * 事务提交后 best-effort 写入，失败只记结构化 ID 日志。
   */
  private async notifyInvitationsCancelled(
    cancelled: Array<{ id: string; initiatorId: string }>,
  ): Promise<void> {
    if (cancelled.length === 0) {
      return;
    }
    try {
      await this.notificationWriter.createInvitationCancelledSourceInvalid(
        cancelled.map((item) => ({ userId: item.initiatorId, invitationId: item.id })),
      );
    } catch (error) {
      this.logger.error(
        `invitation_cancelled_notification_failed invitationIds=${cancelled.map((item) => item.id).join(',')}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  /**
   * 审核已提交后尽力通知作者；通知失败不回滚审核，Worker 会在 7 天内补齐。
   * 不记录标题、正文、原因或审核员，日志只保留两个 ID。
   */
  private async notifyReviewDecision(story: Story, reviewActionId: string): Promise<void> {
    try {
      await this.notificationWriter.createStoryReviewDecisions([
        {
          userId: story.authorId,
          storyId: story.id,
          actionId: reviewActionId,
          createdAt: story.reviewedAt ?? new Date(),
        },
      ]);
    } catch {
      this.logger.error(
        `story_review_notification_failed storyId=${story.id} reviewActionId=${reviewActionId}`,
      );
    }
  }

  private async requireOwned(user: AuthenticatedUser, id: string): Promise<Story> {
    const story = await this.stories.findOwned(id, user.id);
    if (!story) {
      throw AppError.resourceNotAccessible();
    }
    return story;
  }

  private async requireCity(id: string, validate = true): Promise<City> {
    const city = await this.cities.findById(id);
    if (!city) {
      if (validate) {
        throw AppError.validation(['cityId:notFound']);
      }
      throw AppError.resourceNotAccessible();
    }
    return city;
  }

  private requireTitle(raw: string): string {
    const result = validateStoryTitle(raw);
    if (result.ok) {
      return result.value;
    }
    throw AppError.validation([
      result.reason === 'blank' ? 'title:blank' : 'title:length',
    ]);
  }

  private requireBody(raw: string): string {
    const result = validateStoryBody(raw);
    if (result.ok) {
      return result.value;
    }
    throw AppError.validation([
      result.reason === 'blank' ? 'body:blank' : 'body:length',
    ]);
  }

  private requireTags(raw: string[]): string[] {
    const result = validateStoryTags(raw);
    if (result.ok) {
      return result.value;
    }
    throw AppError.validation([`topicTags:${result.reason}`]);
  }

  private async loadCities(rows: Story[]): Promise<Map<string, City>> {
    const cities = await this.cities.findManyByIds(rows.map((story) => story.cityId));
    return new Map(cities.map((city) => [city.id, city]));
  }

  private cityFor(story: Story, cityById: Map<string, City>): City {
    const city = cityById.get(story.cityId);
    if (!city) {
      throw AppError.resourceNotAccessible();
    }
    return city;
  }

  private toCity(city: City): StoryCityDto {
    return { id: city.id, name: city.name, countryCode: city.countryCode };
  }

  private toOwnStory(
    story: Story,
    city: City,
    lastDecisionReason: StoryReviewReason | null = null,
  ): OwnStoryDto {
    return {
      id: story.id,
      title: story.title,
      body: story.body,
      topicTags: story.topicTags,
      acceptsPassageInvites: story.inviteOptIn,
      city: this.toCity(city),
      reviewStatus: story.reviewStatus,
      submittedAt: story.submittedAt?.toISOString() ?? null,
      reviewedAt: story.reviewedAt?.toISOString() ?? null,
      publishedAt: story.publishedAt?.toISOString() ?? null,
      removedBy: story.removedBy,
      lastDecisionReason,
      createdAt: story.createdAt.toISOString(),
      updatedAt: story.updatedAt.toISOString(),
    };
  }
}
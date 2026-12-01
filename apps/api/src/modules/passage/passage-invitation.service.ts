import { Inject, Injectable } from '@nestjs/common';
import type { InvitationSource, PassageKind } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { ProfileReader, type MailProfile } from '../profile/profile-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { ApprovedStoryReader } from '../story/approved-story-reader.service';
import {
  continuationCreateBlockReason,
  invitationCreateBlockReason,
  pendingPairKey,
  validateInvitationTopic,
  type PassageInvitationState,
} from './domain/invitation';
import type {
  CreateContinuationInvitationDto,
  CreateInvitationDto,
  InvitationListState,
} from './dto/invitation.dto';
import type {
  InvitationActionResponseDto,
  InvitationDto,
  InvitationListDto,
} from './dto/invitation-response.dto';
import type { PassageSummaryDto } from './dto/passage-response.dto';
import { PassageInvitationRepository } from './repositories/passage-invitation.repository';

/** 已结束邀请的可读窗口；只影响读取，不改任何状态。 */
const CLOSED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** 过期但未被写路径清理的 PENDING，对用户呈现为 EXPIRED。 */
function effectiveState(row: { state: PassageInvitationState; expiresAt: Date }, now: Date): PassageInvitationState {
  return row.state === 'PENDING' && row.expiresAt <= now ? 'EXPIRED' : row.state;
}
import { PassageRepository } from './repositories/passage.repository';
import { PassageService } from './passage.service';

const DAY_MS = 24 * 60 * 60 * 1000;

interface InvitationRow {
  id: string;
  initiatorId: string;
  receiverId: string;
  storyId: string | null;
  previousPassageId: string | null;
  source: InvitationSource;
  kind: PassageKind;
  topic: string;
  state: PassageInvitationState;
  passageId: string | null;
  createdAt: Date;
  expiresAt: Date;
}

@Injectable()
export class PassageInvitationService {
  constructor(
    private readonly invitations: PassageInvitationRepository,
    private readonly profiles: ProfileReader,
    private readonly blocks: BlockPolicy,
    private readonly stories: ApprovedStoryReader,
    private readonly passages: PassageService,
    private readonly passageRecords: PassageRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async create(
    user: AuthenticatedUser,
    input: CreateInvitationDto,
  ): Promise<InvitationDto> {
    const topic = validateInvitationTopic(input.topic);
    if (!topic.ok) {
      throw AppError.validation([
        topic.reason === 'blank' ? 'topic:blank' : 'topic:length',
      ]);
    }

    const story = await this.stories.readInvitationTarget(input.storyId);
    const receiverProfile = story
      ? (await this.profiles.findMailProfiles([story.authorId]))[0]
      : undefined;
    const blocked = story
      ? await this.blocks.isBlockedEitherDirection(user.id, story.authorId)
      : false;

    const reason = invitationCreateBlockReason({
      storyPublic: story !== null,
      isSelf: story?.authorId === user.id,
      acceptsPassageInvites: story?.acceptsPassageInvites ?? false,
      receiverOpen: receiverProfile?.receptionMode === 'OPEN',
      blocked,
      hasPending: false,
      hasOpenPassage: false,
    });
    if (reason) {
      throw this.toCreateError(reason);
    }
    if (!story || !receiverProfile) {
      throw AppError.resourceNotAccessible();
    }

    const now = new Date();
    const since = new Date(now.getTime() - DAY_MS);
    const recentCount = await this.invitations.countCreatedSince(user.id, since);
    if (recentCount >= this.config.passageInvitationMaxPerDay) {
      throw AppError.invitationLimitReached();
    }

    const pairKey = pendingPairKey(user.id, story.authorId);
    const expiresAt = new Date(
      now.getTime() + this.config.passageInvitationTtlDays * DAY_MS,
    );
    const record = await this.invitations.createPending({
      initiatorId: user.id,
      receiverId: story.authorId,
      storyId: story.storyId,
      source: 'STORY',
      kind: input.kind ?? 'ONE_OFF',
      topic: topic.value,
      now,
      expiresAt,
      pendingPairKey: pairKey,
    });

    return this.toDto(
      record,
      user.id,
      new Map([[receiverProfile.userId, receiverProfile]]),
      new Map([[story.storyId, story.title]]),
      new Map(),
      now,
    );
  }

  async createContinuation(
    user: AuthenticatedUser,
    previousPassageId: string,
    input: CreateContinuationInvitationDto,
  ): Promise<InvitationDto> {
    const topic = validateInvitationTopic(input.topic);
    if (!topic.ok) {
      throw AppError.validation([
        topic.reason === 'blank' ? 'topic:blank' : 'topic:length',
      ]);
    }

    const previous = await this.passageRecords.findForUser(previousPassageId, user.id);
    if (!previous) {
      throw AppError.resourceNotAccessible();
    }
    const counterpart = previous.participants.find(
      (participant) => participant.userId !== user.id,
    );
    if (!counterpart) {
      throw AppError.resourceNotAccessible();
    }
    const counterpartProfile = (
      await this.profiles.findMailProfiles([counterpart.userId])
    )[0];
    const blocked = await this.blocks.isBlockedEitherDirection(
      user.id,
      counterpart.userId,
    );

    const reason = continuationCreateBlockReason({
      previousStatus: previous.progressStatus,
      isParticipant: true,
      participantCount: previous.participants.length,
      counterpartOpen: counterpartProfile?.receptionMode === 'OPEN',
      blocked,
    });
    if (reason) {
      throw this.toContinuationError(reason);
    }
    if (!counterpartProfile) {
      throw AppError.resourceNotAccessible();
    }

    const now = new Date();
    const since = new Date(now.getTime() - DAY_MS);
    const recentCount = await this.invitations.countCreatedSince(user.id, since);
    if (recentCount >= this.config.passageInvitationMaxPerDay) {
      throw AppError.invitationLimitReached();
    }

    const pairKey = pendingPairKey(user.id, counterpart.userId);
    const expiresAt = new Date(
      now.getTime() + this.config.passageInvitationTtlDays * DAY_MS,
    );
    const record = await this.invitations.createPending({
      initiatorId: user.id,
      receiverId: counterpart.userId,
      storyId: null,
      previousPassageId: previous.id,
      source: 'CONTINUE',
      kind: input.kind ?? 'ONE_OFF',
      topic: topic.value,
      now,
      expiresAt,
      pendingPairKey: pairKey,
      excludePassageId: previous.id,
    });

    return this.toDto(
      record,
      user.id,
      new Map([[counterpartProfile.userId, counterpartProfile]]),
      new Map(),
      new Map([[previous.id, previous.topic]]),
      now,
    );
  }

  /**
   * 相遇来源邀请（第四来源）。被推荐者授权 = 参与开关开启。
   * “是否当日推荐卡”由 EncounterModule 在调用前复核（防枚举）；
   * 本方法复用邀请状态机、封锁、重复 PENDING、未归档共途与每日限额。
   */
  async createEncounter(
    user: AuthenticatedUser,
    counterpartId: string,
    input: { topic: string; kind?: PassageKind },
  ): Promise<InvitationDto> {
    const topic = validateInvitationTopic(input.topic);
    if (!topic.ok) {
      throw AppError.validation([
        topic.reason === 'blank' ? 'topic:blank' : 'topic:length',
      ]);
    }
    if (counterpartId === user.id) {
      throw AppError.validation(['counterpartId:self']);
    }

    const receiverProfile = await this.profiles.findEncounterProfile(counterpartId);
    if (!receiverProfile) {
      throw AppError.resourceNotAccessible();
    }
    if (await this.blocks.isBlockedEitherDirection(user.id, counterpartId)) {
      throw AppError.contactBlocked();
    }
    if (!receiverProfile.participate || receiverProfile.receptionMode !== 'OPEN') {
      throw AppError.invitationNotAllowed('对方当前不接收新的相遇邀请');
    }

    const now = new Date();
    const since = new Date(now.getTime() - DAY_MS);
    const recentCount = await this.invitations.countCreatedSince(user.id, since);
    if (recentCount >= this.config.passageInvitationMaxPerDay) {
      throw AppError.invitationLimitReached();
    }

    const pairKey = pendingPairKey(user.id, counterpartId);
    const expiresAt = new Date(
      now.getTime() + this.config.passageInvitationTtlDays * DAY_MS,
    );
    const record = await this.invitations.createPending({
      initiatorId: user.id,
      receiverId: counterpartId,
      storyId: null,
      previousPassageId: null,
      source: 'ENCOUNTER',
      kind: input.kind ?? 'ONE_OFF',
      topic: topic.value,
      now,
      expiresAt,
      pendingPairKey: pairKey,
    });

    return this.toDto(
      record,
      user.id,
      new Map<string, MailProfile>([[receiverProfile.userId, receiverProfile]]),
      new Map(),
      new Map(),
      now,
    );
  }

  async list(
    user: AuthenticatedUser,
    state: InvitationListState = 'PENDING',
  ): Promise<InvitationListDto> {
    const now = new Date();
    const since = new Date(now.getTime() - CLOSED_WINDOW_MS);
    const [incoming, outgoing, blockedIds] = await Promise.all([
      state === 'CLOSED'
        ? this.invitations.listClosedIncoming(user.id, now, since)
        : this.invitations.listPendingIncoming(user.id, now),
      state === 'CLOSED'
        ? this.invitations.listClosedOutgoing(user.id, now, since)
        : this.invitations.listPendingOutgoing(user.id, now),
      this.blocks.listRelatedBlockedIds(user.id),
    ]);

    const visibleIncoming = incoming.filter(
      (row) => !blockedIds.has(row.initiatorId),
    );
    const visibleOutgoing = outgoing.filter(
      (row) => !blockedIds.has(row.receiverId),
    );
    const visible = [...visibleIncoming, ...visibleOutgoing];

    const counterpartIds = visible.map((row) =>
      row.receiverId === user.id ? row.initiatorId : row.receiverId,
    );
    const storyIds = visible
      .map((row) => row.storyId)
      .filter((id): id is string => Boolean(id));
    const previousPassageIds = visible
      .map((row) => row.previousPassageId)
      .filter((id): id is string => Boolean(id));
    const [profiles, storySummaries, previousTopics] = await Promise.all([
      this.profiles.findMailProfiles(counterpartIds),
      this.stories.findPublicSummaries(storyIds),
      this.passageRecords.findTopicsByIds(previousPassageIds),
    ]);
    const profileById = new Map(
      profiles.map((profile) => [profile.userId, profile]),
    );
    const titleById = new Map(
      storySummaries.map((story) => [story.id, story.title]),
    );
    const previousTopicById = new Map(
      previousTopics.map((passage) => [passage.id, passage.topic]),
    );

    return {
      incoming: visibleIncoming.map((row) =>
        this.toDto(row, user.id, profileById, titleById, previousTopicById, now),
      ),
      outgoing: visibleOutgoing.map((row) =>
        this.toDto(row, user.id, profileById, titleById, previousTopicById, now),
      ),
    };
  }

  async accept(user: AuthenticatedUser, id: string): Promise<PassageSummaryDto> {
    const invitation = await this.invitations.findForUser(id, user.id);
    if (!invitation || invitation.receiverId !== user.id) {
      throw AppError.resourceNotAccessible();
    }
    if (await this.blocks.isBlockedEitherDirection(user.id, invitation.initiatorId)) {
      throw AppError.contactBlocked();
    }

    const result = await this.invitations.accept(id, user.id, new Date());
    switch (result.outcome) {
      case 'APPLIED':
        return this.passages.get(user, result.passage.id);
      case 'ALREADY_ACCEPTED':
        return this.passages.get(user, result.passageId);
      case 'NOT_FOUND':
        throw AppError.resourceNotAccessible();
      case 'CONFLICT':
        throw AppError.invitationStateConflict();
      case 'EXPIRED':
        throw AppError.invitationStateConflict('这段邀请已经过期');
    }
  }

  async decline(
    user: AuthenticatedUser,
    id: string,
  ): Promise<InvitationActionResponseDto> {
    const invitation = await this.invitations.findForUser(id, user.id);
    if (!invitation || invitation.receiverId !== user.id) {
      throw AppError.resourceNotAccessible();
    }

    const result = await this.invitations.decline(id, user.id, new Date());
    switch (result.outcome) {
      case 'APPLIED':
      case 'NOOP':
        return { id, state: result.state };
      case 'NOT_FOUND':
        throw AppError.resourceNotAccessible();
      case 'CONFLICT':
        throw AppError.invitationStateConflict();
      case 'EXPIRED':
        throw AppError.invitationStateConflict('这段邀请已经过期');
    }
  }

  async cancel(
    user: AuthenticatedUser,
    id: string,
  ): Promise<InvitationActionResponseDto> {
    const invitation = await this.invitations.findForUser(id, user.id);
    if (!invitation || invitation.initiatorId !== user.id) {
      throw AppError.resourceNotAccessible();
    }

    const result = await this.invitations.cancel(id, user.id, new Date());
    switch (result.outcome) {
      case 'APPLIED':
      case 'NOOP':
        return { id, state: result.state };
      case 'NOT_FOUND':
        throw AppError.resourceNotAccessible();
      case 'CONFLICT':
        throw AppError.invitationStateConflict();
      case 'EXPIRED':
        throw AppError.invitationStateConflict('这段邀请已经过期');
    }
  }

  private toCreateError(
    reason: ReturnType<typeof invitationCreateBlockReason>,
  ): AppError {
    switch (reason) {
      case 'STORY_NOT_PUBLIC':
        return AppError.resourceNotAccessible();
      case 'SELF':
        return AppError.validation(['storyId:self']);
      case 'INVITE_NOT_ALLOWED':
        return AppError.invitationNotAllowed('作者还没有开放共途邀请');
      case 'RECEIVER_NOT_OPEN':
        return AppError.invitationNotAllowed('对方当前不接收新的共途邀请');
      case 'BLOCKED':
        return AppError.contactBlocked();
      case 'ALREADY_PENDING':
        return AppError.invitationAlreadyPending();
      case 'OPEN_PASSAGE_EXISTS':
        return AppError.invitationStateConflict(
          '你们已经有一段正在进行的共途，先完成或结束后再开始新一程',
        );
      default:
        return AppError.invitationNotAllowed();
    }
  }

  private toContinuationError(
    reason: ReturnType<typeof continuationCreateBlockReason>,
  ): AppError {
    switch (reason) {
      case 'NOT_ACCESSIBLE':
        return AppError.resourceNotAccessible();
      case 'NOT_COMPLETED':
        return AppError.passageStateConflict(
          '这段共途还在进行中，完成或结束后才能续程',
        );
      case 'COUNTERPART_NOT_OPEN':
        return AppError.invitationNotAllowed('对方当前不接收新的共途邀请');
      case 'BLOCKED':
        return AppError.contactBlocked();
      default:
        return AppError.invitationNotAllowed();
    }
  }

  private toDto(
    row: InvitationRow,
    viewerId: string,
    profileById: Map<string, MailProfile>,
    titleById: Map<string, string>,
    previousTopicById: Map<string, string>,
    now: Date,
  ): InvitationDto {
    const isIncoming = row.receiverId === viewerId;
    const counterpartId = isIncoming ? row.initiatorId : row.receiverId;
    const counterpart = profileById.get(counterpartId);
    const storyTitle = row.storyId ? titleById.get(row.storyId) : undefined;
    const previousTopic = row.previousPassageId
      ? previousTopicById.get(row.previousPassageId)
      : undefined;
    return {
      id: row.id,
      direction: isIncoming ? 'INCOMING' : 'OUTGOING',
      state: effectiveState(row, now),
      source: row.source,
      kind: row.kind,
      topic: row.topic,
      story:
        row.storyId && storyTitle !== undefined
          ? { id: row.storyId, title: storyTitle }
          : null,
      previousPassage:
        row.previousPassageId && previousTopic !== undefined
          ? { id: row.previousPassageId, topic: previousTopic }
          : null,
      counterpart: {
        id: counterpartId,
        nickname: counterpart?.nickname ?? '一位旅人',
      },
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      passageId: row.passageId,
    };
  }
}

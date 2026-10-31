import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { ProfileReader, type MailProfile } from '../profile/profile-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { ApprovedStoryReader } from '../story/approved-story-reader.service';
import {
  invitationCreateBlockReason,
  pendingPairKey,
  validateInvitationTopic,
  type PassageInvitationState,
} from './domain/invitation';
import type { CreateInvitationDto } from './dto/invitation.dto';
import type {
  InvitationActionResponseDto,
  InvitationDto,
  InvitationListDto,
} from './dto/invitation-response.dto';
import type { PassageSummaryDto } from './dto/passage-response.dto';
import { PassageInvitationRepository } from './repositories/passage-invitation.repository';
import { PassageService } from './passage.service';

const DAY_MS = 24 * 60 * 60 * 1000;

interface InvitationRow {
  id: string;
  initiatorId: string;
  receiverId: string;
  storyId: string;
  topic: string;
  state: PassageInvitationState;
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
    );
  }

  async list(user: AuthenticatedUser): Promise<InvitationListDto> {
    const now = new Date();
    const [incoming, outgoing, blockedIds] = await Promise.all([
      this.invitations.listPendingIncoming(user.id, now),
      this.invitations.listPendingOutgoing(user.id, now),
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
    const [profiles, storySummaries] = await Promise.all([
      this.profiles.findMailProfiles(counterpartIds),
      this.stories.findPublicSummaries(visible.map((row) => row.storyId)),
    ]);
    const profileById = new Map(
      profiles.map((profile) => [profile.userId, profile]),
    );
    const titleById = new Map(
      storySummaries.map((story) => [story.id, story.title]),
    );

    return {
      incoming: visibleIncoming.map((row) =>
        this.toDto(row, user.id, profileById, titleById),
      ),
      outgoing: visibleOutgoing.map((row) =>
        this.toDto(row, user.id, profileById, titleById),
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
          '你们已经有一段尚未归档的共途，先完成或归档后再开始新一程',
        );
      default:
        return AppError.invitationNotAllowed();
    }
  }

  private toDto(
    row: InvitationRow,
    viewerId: string,
    profileById: Map<string, MailProfile>,
    titleById: Map<string, string>,
  ): InvitationDto {
    const isIncoming = row.receiverId === viewerId;
    const counterpartId = isIncoming ? row.initiatorId : row.receiverId;
    const counterpart = profileById.get(counterpartId);
    const title = titleById.get(row.storyId);
    return {
      id: row.id,
      direction: isIncoming ? 'INCOMING' : 'OUTGOING',
      state: row.state,
      topic: row.topic,
      story: title === undefined ? null : { id: row.storyId, title },
      counterpart: {
        id: counterpartId,
        nickname: counterpart?.nickname ?? '一位旅人',
      },
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    };
  }
}

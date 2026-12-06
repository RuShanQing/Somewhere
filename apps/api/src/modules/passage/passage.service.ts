import { Injectable } from '@nestjs/common';
import type { PassageKind } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { ProfileReader, type MailProfile } from '../profile/profile-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { ApprovedStoryReader } from '../story/approved-story-reader.service';
import { canSendPassage, isValidParticipantPair } from './domain/passage-policy';
import type { PassageListQueryDto } from './dto/passage.dto';
import type {
  PassageListDto,
  PassageSourceStoryDto,
  PassageSummaryDto,
} from './dto/passage-response.dto';
import { PassageRepository } from './repositories/passage.repository';
import type { PassageRecord } from './passage.types';

const MAX_TOPIC_LENGTH = 80;

@Injectable()
export class PassageService {
  constructor(
    private readonly passages: PassageRepository,
    private readonly profiles: ProfileReader,
    private readonly blocks: BlockPolicy,
    private readonly stories: ApprovedStoryReader,
  ) {}

  async list(user: AuthenticatedUser, query: PassageListQueryDto): Promise<PassageListDto> {
    const statuses =
      query.status && query.status !== 'ALL' ? [query.status] : null;
    const records = await this.passages.listForUser(user.id, statuses);
    const [profileByUserId, blockedIds, blockedByMeIds, storyById] = await Promise.all([
      this.loadCounterpartProfiles(records, user.id),
      this.blocks.listRelatedBlockedIds(user.id),
      this.blocks.listBlockedIds(user.id),
      this.loadSourceStories(records),
    ]);
    return {
      items: records.map((record) =>
        this.toSummary(record, user.id, profileByUserId, blockedIds, blockedByMeIds, storyById),
      ),
    };
  }

  async get(user: AuthenticatedUser, id: string): Promise<PassageSummaryDto> {
    const record = await this.requireParticipant(user, id);
    return this.toSummaryWithProfiles(record, user.id);
  }

  async pause(user: AuthenticatedUser, id: string): Promise<PassageSummaryDto> {
    return this.applyParticipantAction(user, id, 'PAUSE');
  }

  async resume(user: AuthenticatedUser, id: string): Promise<PassageSummaryDto> {
    return this.applyParticipantAction(user, id, 'RESUME');
  }

  async complete(user: AuthenticatedUser, id: string): Promise<PassageSummaryDto> {
    const result = await this.passages.applyProgressAction({
      passageId: id,
      userId: user.id,
      action: 'COMPLETE',
      now: new Date(),
      requireManualOngoing: true,
    });
    if (!result) {
      throw AppError.resourceNotAccessible();
    }
    return this.toSummaryWithProfiles(result.record, user.id);
  }

  async end(user: AuthenticatedUser, id: string): Promise<PassageSummaryDto> {
    const result = await this.passages.applyProgressAction({
      passageId: id,
      userId: user.id,
      action: 'END',
      now: new Date(),
    });
    if (!result) {
      throw AppError.resourceNotAccessible();
    }
    return this.toSummaryWithProfiles(result.record, user.id);
  }

  async archive(user: AuthenticatedUser, id: string): Promise<PassageSummaryDto> {
    const result = await this.passages.applyPersonalArchive({
      passageId: id,
      userId: user.id,
      action: 'ARCHIVE',
      now: new Date(),
    });
    if (!result) {
      throw AppError.resourceNotAccessible();
    }
    return this.toSummaryWithProfiles(result.record, user.id);
  }

  async unarchive(user: AuthenticatedUser, id: string): Promise<PassageSummaryDto> {
    const result = await this.passages.applyPersonalArchive({
      passageId: id,
      userId: user.id,
      action: 'UNARCHIVE',
      now: new Date(),
    });
    if (!result) {
      throw AppError.resourceNotAccessible();
    }
    return this.toSummaryWithProfiles(result.record, user.id);
  }

  /**
   * 仅供测试夹具与后续邀请流程复用：当前没有 HTTP 创建入口。
   * 创建前必须确认是两名不同用户，避免出现 1 人或 3 人共途。
   */
  async createForPair(input: {
    topic: string;
    kind: PassageKind;
    participantIds: string[];
  }): Promise<PassageSummaryDto> {
    const topic = input.topic.trim();
    if (topic.length < 1 || topic.length > MAX_TOPIC_LENGTH) {
      throw AppError.validation(['topic']);
    }
    if (!isValidParticipantPair(input.participantIds)) {
      throw AppError.validation(['participants']);
    }
    const [first, second] = input.participantIds as [string, string];
    const profiles = await this.profiles.findMailProfiles([first, second]);
    if (profiles.length !== 2) {
      throw AppError.validation(['participants:not_found']);
    }

    const record = await this.passages.createForPair({
      topic,
      kind: input.kind,
      participantIds: [first, second],
      actorId: first,
    });
    return this.toSummary(
      record,
      first,
      new Map(profiles.map((profile) => [profile.userId, profile])),
      new Set(),
      new Set(),
      new Map(),
    );
  }

  private async applyParticipantAction(
    user: AuthenticatedUser,
    id: string,
    action: 'PAUSE' | 'RESUME',
  ): Promise<PassageSummaryDto> {
    const result = await this.passages.applyParticipantAction({
      passageId: id,
      userId: user.id,
      action,
      now: new Date(),
    });
    if (!result) {
      throw AppError.resourceNotAccessible();
    }
    return this.toSummaryWithProfiles(result.record, user.id);
  }

  private async requireParticipant(
    user: AuthenticatedUser,
    id: string,
  ): Promise<PassageRecord> {
    const record = await this.passages.findForUser(id, user.id);
    if (!record) {
      throw AppError.resourceNotAccessible();
    }
    return record;
  }

  private async toSummaryWithProfiles(
    record: PassageRecord,
    viewerId: string,
  ): Promise<PassageSummaryDto> {
    const [profileByUserId, blockedIds, blockedByMeIds, storyById] = await Promise.all([
      this.loadCounterpartProfiles([record], viewerId),
      this.blocks.listRelatedBlockedIds(viewerId),
      this.blocks.listBlockedIds(viewerId),
      this.loadSourceStories([record]),
    ]);
    return this.toSummary(record, viewerId, profileByUserId, blockedIds, blockedByMeIds, storyById);
  }

  private async loadSourceStories(
    records: PassageRecord[],
  ): Promise<Map<string, PassageSourceStoryDto>> {
    const storyIds = records.flatMap((record) => {
      const storyId = record.invitations[0]?.storyId;
      return storyId ? [storyId] : [];
    });
    if (storyIds.length === 0) {
      return new Map();
    }
    const summaries = await this.stories.findPublicSummaries(storyIds);
    return new Map(summaries.map((story) => [story.id, story]));
  }

  private async loadCounterpartProfiles(
    records: PassageRecord[],
    viewerId: string,
  ): Promise<Map<string, MailProfile>> {
    const counterpartIds = records.flatMap((record) =>
      record.participants
        .filter((participant) => participant.userId !== viewerId)
        .map((participant) => participant.userId),
    );
    if (counterpartIds.length === 0) {
      return new Map();
    }
    const profiles = await this.profiles.findMailProfiles(counterpartIds);
    return new Map(profiles.map((profile) => [profile.userId, profile]));
  }

  private toSummary(
    record: PassageRecord,
    viewerId: string,
    profileByUserId: Map<string, MailProfile>,
    blockedIds: Set<string>,
    blockedByMeIds: Set<string>,
    storyById: Map<string, PassageSourceStoryDto>,
  ): PassageSummaryDto {
    const me = record.participants.find((participant) => participant.userId === viewerId);
    const counterpart = record.participants.find(
      (participant) => participant.userId !== viewerId,
    );
    const counterpartProfile = counterpart
      ? profileByUserId.get(counterpart.userId)
      : undefined;
    const counterpartBlocked = counterpart ? blockedIds.has(counterpart.userId) : false;
    const blockedByMe = counterpart ? blockedByMeIds.has(counterpart.userId) : false;
    // U-12/U-20：对方单向封锁本人时伪装为「对方已停泊」，只改投影不改数据库行，解封自动恢复；
    // 本人主动封锁时保留真实意愿（本人知道自己封锁了对方）。
    const masqueradePaused =
      counterpartBlocked &&
      !blockedByMe &&
      record.progressStatus === 'ACTIVE' &&
      counterpart?.consentState === 'ALLOW';
    const sourceStoryId = record.invitations[0]?.storyId ?? null;
    const sourceStory = sourceStoryId ? storyById.get(sourceStoryId) ?? null : null;

    return {
      id: record.id,
      topic: record.topic,
      kind: record.kind,
      progressStatus: record.progressStatus,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      bilateralDeliveredAt: record.bilateralDeliveredAt?.toISOString() ?? null,
      completedAt: record.completedAt?.toISOString() ?? null,
      endedAt: record.endedAt?.toISOString() ?? null,
      previousPassage: record.previousPassage
        ? { id: record.previousPassage.id, topic: record.previousPassage.topic }
        : null,
      me: {
        consentState: me?.consentState ?? 'CLOSED',
        pausedAt: me?.pausedAt?.toISOString() ?? null,
        archivedAt: me?.archivedAt?.toISOString() ?? null,
      },
      counterpart: {
        id: counterpart?.userId ?? '',
        nickname: counterpartProfile?.nickname ?? '一位旅人',
        city: counterpartProfile?.city ?? null,
        consentState: masqueradePaused ? 'PAUSED' : counterpart?.consentState ?? 'CLOSED',
        avatar: counterpartProfile?.avatar ?? null,
      },
      permissions: {
        canSend:
          !counterpartBlocked &&
          canSendPassage({
            viewerId,
            progressStatus: record.progressStatus,
            participants: record.participants.map((participant) => ({
              userId: participant.userId,
              consentState: participant.consentState,
            })),
          }),
      },
      sourceStoryAvailable: sourceStoryId ? sourceStory !== null : null,
      sourceStory,
    };
  }
}

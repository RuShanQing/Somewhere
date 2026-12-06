import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import {
  ENCOUNTER_COOLDOWN_DAYS,
  ENCOUNTER_DAILY_COUNT,
} from '../../common/identity/encounter-options';
import { ProfileReader, type EncounterCandidate } from '../profile/profile-reader.service';
import { AccountRestrictionReaderService } from '../admin/restriction/account-restriction-reader.service';
import { PassageInvitationService } from '../passage/passage-invitation.service';
import { PassageReader } from '../passage/passage-reader.service';
import { PostcardReader } from '../postcard/postcard-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import {
  encounterActiveReason,
  encounterDateKey,
  isEncounterCandidate,
  rankEncounterCandidates,
  type EncounterRelations,
} from './domain/encounter-pool';
import type {
  CreateEncounterInvitationDto,
  DailyEncountersDto,
  EncounterCardDto,
  EncounterInvitationResultDto,
} from './dto/encounter.dto';
import { EncounterRepository } from './repositories/encounter.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

/**
 * 相遇推荐（发现域）。只读 ProfileReader / BlockPolicy / PassageReader / PostcardReader，
 * 不直读他人表；邀请创建调用 PassageModule 导出的服务（避免模块循环）。
 */
@Injectable()
export class EncounterService {
  constructor(
    private readonly profiles: ProfileReader,
    private readonly blocks: BlockPolicy,
    private readonly passages: PassageReader,
    private readonly postcards: PostcardReader,
    private readonly invitations: PassageInvitationService,
    private readonly restrictions: AccountRestrictionReaderService,
    private readonly views: EncounterRepository,
  ) {}

  async getDaily(user: AuthenticatedUser): Promise<DailyEncountersDto> {
    const viewer = await this.profiles.findEncounterProfile(user.id);
    if (!viewer) {
      throw AppError.resourceNotAccessible();
    }
    const reason = encounterActiveReason(viewer);
    if (reason) {
      return { active: false, reason, cards: [] };
    }

    const now = new Date();
    // U-07：有效 INVITE_RESTRICTED / LOGIN_SUSPENDED 时休眠，中性文案、不暴露限制细节。
    if (await this.restrictions.hasActive(user.id, ['INVITE_RESTRICTED', 'LOGIN_SUSPENDED'], now)) {
      return { active: false, reason: 'RESTRICTED', cards: [] };
    }
    const dateKey = encounterDateKey(now);
    const shownOn = utcDate(dateKey);
    const [todayViews, candidates, relations] = await Promise.all([
      this.views.listShownOn(user.id, shownOn),
      this.profiles.listEncounterCandidates(),
      this.buildRelations(user.id, now, shownOn),
    ]);
    const candidateById = new Map(candidates.map((candidate) => [candidate.userId, candidate]));

    let selectedIds: string[];
    if (todayViews.length > 0) {
      // 当日已选：实时复核资格，失格移除、不补选。
      selectedIds = todayViews
        .map((view) => view.counterpartId)
        .filter((id) => {
          const candidate = candidateById.get(id);
          return candidate ? isEncounterCandidate(viewer, candidate, relations, now) : false;
        });
    } else {
      const pool = candidates.filter((candidate) =>
        isEncounterCandidate(viewer, candidate, relations, now),
      );
      const replyHealthByUserId = await this.postcards.listReplyHealthMetrics(
        pool.map((candidate) => candidate.userId),
      );
      selectedIds = rankEncounterCandidates(viewer, pool, {
        dateKey,
        now,
        replyHealthByUserId,
        limit: ENCOUNTER_DAILY_COUNT,
      }).map((candidate) => candidate.userId);
      await this.views.recordViews(user.id, selectedIds, shownOn);
    }

    const cards = selectedIds
      .map((id) => candidateById.get(id))
      .filter((candidate): candidate is EncounterCandidate => Boolean(candidate))
      .map((candidate) => this.toCard(candidate));
    return { active: true, reason: null, cards };
  }

  async createInvitation(
    user: AuthenticatedUser,
    input: CreateEncounterInvitationDto,
  ): Promise<EncounterInvitationResultDto> {
    // 防枚举：目标必须是当日推荐卡之一；休眠用户无推荐，同样拒绝。
    const daily = await this.getDaily(user);
    if (!daily.active || !daily.cards.some((card) => card.userId === input.counterpartId)) {
      throw AppError.resourceNotAccessible();
    }
    const invitation = await this.invitations.createEncounter(user, input.counterpartId, {
      topic: input.topic,
      ...(input.kind ? { kind: input.kind } : {}),
      ...(input.firstLetterBody !== undefined
        ? { firstLetterBody: input.firstLetterBody }
        : {}),
    });
    return { id: invitation.id, state: invitation.state, expiresAt: invitation.expiresAt };
  }

  private async buildRelations(
    viewerId: string,
    now: Date,
    shownOn: Date,
  ): Promise<EncounterRelations> {
    const cooldownSince = new Date(shownOn.getTime() - ENCOUNTER_COOLDOWN_DAYS * DAY_MS);
    const [blockedIds, unarchivedPassageIds, pendingInvitationIds, declinedIds, recentShownIds, restrictedIds] =
      await Promise.all([
        this.blocks.listRelatedBlockedIds(viewerId),
        this.passages.listUnarchivedCounterpartIds(viewerId),
        this.passages.listPendingCounterpartIds(viewerId, now),
        this.passages.listDeclinedCounterpartIds(viewerId),
        this.views.listRecentCounterpartIds(viewerId, cooldownSince, shownOn),
        this.restrictions.listActiveRestrictedUserIds(['INVITE_RESTRICTED', 'LOGIN_SUSPENDED'], now),
      ]);
    return { blockedIds, unarchivedPassageIds, pendingInvitationIds, declinedIds, recentShownIds, restrictedIds };
  }

  private toCard(candidate: EncounterCandidate): EncounterCardDto {
    return {
      userId: candidate.userId,
      nickname: candidate.nickname,
      avatar: candidate.avatar,
      city: candidate.city,
      languages: candidate.languages,
      topicTags: candidate.topicTags,
    };
  }
}
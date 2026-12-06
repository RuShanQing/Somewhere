import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import {
  ENCOUNTER_COOLDOWN_DAYS,
  ENCOUNTER_DAILY_DEFAULT_LIMIT,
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
  type EncounterActiveReason,
  type EncounterRelations,
} from './domain/encounter-pool';
import { decodeEncounterCursor, encodeEncounterCursor } from './domain/encounter-cursor';
import type {
  CreateEncounterInvitationDto,
  DailyEncountersDto,
  DailyEncountersQueryDto,
  EncounterCardDto,
  EncounterInvitationResultDto,
} from './dto/encounter.dto';
import { EncounterRepository } from './repositories/encounter.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

interface RankedEncounter {
  rank: number;
  candidate: EncounterCandidate;
}

type DailySnapshot =
  | { active: false; reason: EncounterActiveReason }
  | { active: true; dateKey: string; ordered: RankedEncounter[] };

/**
 * 相遇推荐（发现域）。只读 ProfileReader / BlockPolicy / PassageReader / PostcardReader，
 * 不直读他人表；邀请创建调用 PassageModule 导出的服务（避免模块循环）。
 * U-07：自然日候选池快照 + (rank, counterpartId) 游标分页；排序分与相似度绝不对外返回。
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

  async getDaily(
    user: AuthenticatedUser,
    query: DailyEncountersQueryDto = {},
  ): Promise<DailyEncountersDto> {
    const snapshot = await this.getDailySnapshot(user);
    if (!snapshot.active) {
      return { active: false, reason: snapshot.reason, cards: [], nextCursor: null };
    }

    let startIndex = 0;
    if (query.cursor !== undefined) {
      const cursor = decodeEncounterCursor(query.cursor);
      if (!cursor || cursor.dateKey !== snapshot.dateKey) {
        throw AppError.validation(['cursor:invalid']);
      }
      const next = snapshot.ordered.findIndex(
        (item) =>
          item.rank > cursor.rank ||
          (item.rank === cursor.rank && item.candidate.userId > cursor.counterpartId),
      );
      startIndex = next === -1 ? snapshot.ordered.length : next;
    }

    const limit = query.limit ?? ENCOUNTER_DAILY_DEFAULT_LIMIT;
    const page = snapshot.ordered.slice(startIndex, startIndex + limit);
    const last = page[page.length - 1];
    const nextCursor =
      last && startIndex + limit < snapshot.ordered.length
        ? encodeEncounterCursor({
            dateKey: snapshot.dateKey,
            rank: last.rank,
            counterpartId: last.candidate.userId,
          })
        : null;

    return {
      active: true,
      reason: null,
      cards: page.map((item) => this.toCard(item.candidate)),
      nextCursor,
    };
  }

  async createInvitation(
    user: AuthenticatedUser,
    input: CreateEncounterInvitationDto,
  ): Promise<EncounterInvitationResultDto> {
    // 防枚举：目标须在当日完整有效推荐快照中（含分页未加载的卡片）；休眠用户同样拒绝。
    const snapshot = await this.getDailySnapshot(user);
    if (
      !snapshot.active ||
      !snapshot.ordered.some((item) => item.candidate.userId === input.counterpartId)
    ) {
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

  /** 当日完整快照：无记录时硬过滤 + 语义融合排序后全量落库；已有记录实时复核资格，失格移除不补选。 */
  private async getDailySnapshot(user: AuthenticatedUser): Promise<DailySnapshot> {
    const viewer = await this.profiles.findEncounterProfile(user.id);
    if (!viewer) {
      throw AppError.resourceNotAccessible();
    }
    const reason = encounterActiveReason(viewer);
    if (reason) {
      return { active: false, reason };
    }

    const now = new Date();
    // U-07：有效 INVITE_RESTRICTED / LOGIN_SUSPENDED 时休眠，中性文案、不暴露限制细节。
    if (await this.restrictions.hasActive(user.id, ['INVITE_RESTRICTED', 'LOGIN_SUSPENDED'], now)) {
      return { active: false, reason: 'RESTRICTED' };
    }
    const dateKey = encounterDateKey(now);
    const shownOn = utcDate(dateKey);
    const [todayViews, candidates, relations] = await Promise.all([
      this.views.listShownOn(user.id, shownOn),
      this.profiles.listEncounterCandidates(),
      this.buildRelations(user.id, now, shownOn),
    ]);
    const candidateById = new Map(candidates.map((candidate) => [candidate.userId, candidate]));

    // 方案 A（ADR 0016 / U-07）：Stage 1 不再要求字面 topicTags 交集，
    // 语义相近但标签零重合的候选交给 Stage 2 余弦排序；excludedTopicTags 双向硬过滤保留。
    const filterOptions = { requireTopicIntersection: false };
    let views = todayViews;
    if (views.length === 0) {
      const pool = candidates.filter((candidate) =>
        isEncounterCandidate(viewer, candidate, relations, now, filterOptions),
      );
      const poolIds = pool.map((candidate) => candidate.userId);
      const [replyHealthByUserId, semanticSimilarityByUserId] = await Promise.all([
        this.postcards.listReplyHealthMetrics(poolIds),
        this.profiles.findSemanticSimilarities(user.id, poolIds),
      ]);
      const ranked = rankEncounterCandidates(viewer, pool, {
        dateKey,
        now,
        replyHealthByUserId,
        semanticSimilarityByUserId,
      });
      // 并发首次生成：行锁内复查，返回权威持久化快照（可能是并发胜者的排序）。
      views = await this.views.recordSnapshotIfEmpty(
        user.id,
        ranked.map((candidate) => candidate.userId),
        shownOn,
      );
    }

    const ordered = views.flatMap((view) => {
      const candidate = candidateById.get(view.counterpartId);
      return candidate && isEncounterCandidate(viewer, candidate, relations, now, filterOptions)
        ? [{ rank: view.rank, candidate }]
        : [];
    });
    return { active: true, dateKey, ordered };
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
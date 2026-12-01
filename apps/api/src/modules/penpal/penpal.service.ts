import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { PassageInvitationService } from '../passage/passage-invitation.service';
import { PassageReader } from '../passage/passage-reader.service';
import { ProfileReader } from '../profile/profile-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { penpalPassageBlockReason } from './domain/penpal-passage';
import {
  derivePenpalStatus,
  indexPenpalPairs,
  toPenpalView,
} from './domain/penpal-policy';
import type {
  PenpalActiveDto,
  PenpalConsentResultDto,
  PenpalCounterpartDto,
  PenpalOverviewDto,
  PenpalPendingDto,
} from './dto/penpal-response.dto';
import { PenpalRepository } from './repositories/penpal.repository';

@Injectable()
export class PenpalService {
  constructor(
    private readonly penpals: PenpalRepository,
    private readonly profiles: ProfileReader,
    private readonly passages: PassageReader,
    private readonly invitations: PassageInvitationService,
    private readonly blocks: BlockPolicy,
  ) {}

  async list(user: AuthenticatedUser): Promise<PenpalOverviewDto> {
    const [rows, blockedIds] = await Promise.all([
      this.penpals.listForUser(user.id),
      this.blocks.listRelatedBlockedIds(user.id),
    ]);

    const pairById = indexPenpalPairs(user.id, rows);
    const counterpartIds = Array.from(pairById.keys());
    if (counterpartIds.length === 0) {
      return { active: [], incoming: [], outgoing: [] };
    }

    const profiles = await this.profiles.findMailProfiles(counterpartIds);
    const profileById = new Map(profiles.map((profile) => [profile.userId, profile]));

    const active: PenpalActiveDto[] = [];
    const incoming: PenpalPendingDto[] = [];
    const outgoing: PenpalPendingDto[] = [];

    for (const counterpartId of counterpartIds) {
      if (blockedIds.has(counterpartId)) {
        continue;
      }
      const profile = profileById.get(counterpartId);
      if (!profile) {
        continue;
      }
      const pair = pairById.get(counterpartId);
      const view = pair ? toPenpalView(pair) : null;
      if (!view) {
        continue;
      }
      const counterpart: PenpalCounterpartDto = {
        id: counterpartId,
        nickname: profile.nickname,
        city: profile.city
          ? {
              id: profile.city.id,
              name: profile.city.name,
              countryCode: profile.city.countryCode,
            }
          : null,
        avatar: profile.avatar,
      };
      if (view === 'ACTIVE') {
        active.push({ counterpart });
      } else if (view === 'INCOMING') {
        incoming.push({ counterpart });
      } else {
        outgoing.push({ counterpart });
      }
    }

    return {
      active: this.sortByNickname(active),
      incoming: this.sortByNickname(incoming),
      outgoing: this.sortByNickname(outgoing),
    };
  }

  async consent(
    user: AuthenticatedUser,
    counterpartId: string,
  ): Promise<PenpalConsentResultDto> {
    if (counterpartId === user.id) {
      throw AppError.validation(['counterpartId:self']);
    }

    const hasCompletedPassage = await this.passages.hasCompletedPassageWith(
      user.id,
      counterpartId,
    );
    if (!hasCompletedPassage) {
      throw AppError.resourceNotAccessible();
    }

    if (await this.blocks.isBlockedEitherDirection(user.id, counterpartId)) {
      throw AppError.contactBlocked();
    }

    await this.penpals.allow(user.id, counterpartId, new Date());
    const pair = await this.penpals.findPair(user.id, counterpartId);
    return { state: derivePenpalStatus(pair) };
  }

  /**
   * 信友发起新共途：只负责信友资格、封锁与接信状态；
   * 邀请规则、上一程状态、每日限额与接受事务全部复用 PassageModule。
   */
  async startPassage(
    user: AuthenticatedUser,
    counterpartId: string,
    input: { topic: string; kind?: 'ONE_OFF' | 'ONGOING' },
  ): Promise<{ id: string; state: 'PENDING'; expiresAt: string }> {
    const [pair, blocked, counterpart] = await Promise.all([
      this.penpals.findPair(user.id, counterpartId),
      this.blocks.isBlockedEitherDirection(user.id, counterpartId),
      this.profiles.findMailProfile(counterpartId),
    ]);

    const reason = penpalPassageBlockReason({
      isSelf: counterpartId === user.id,
      status: derivePenpalStatus(pair),
      blocked,
      receiverOpen: counterpart?.receptionMode === 'OPEN',
    });
    if (reason) {
      throw this.toStartPassageError(reason);
    }
    if (!counterpart) {
      throw AppError.resourceNotAccessible();
    }

    const latest = await this.passages.findLatestEndedWith(user.id, counterpartId);
    if (!latest) {
      throw AppError.resourceNotAccessible();
    }

    const invitation = await this.invitations.createContinuation(user, latest.id, {
      topic: input.topic,
      ...(input.kind ? { kind: input.kind } : {}),
    });
    if (invitation.state !== 'PENDING') {
      throw AppError.invitationStateConflict();
    }

    return {
      id: invitation.id,
      state: 'PENDING',
      expiresAt: invitation.expiresAt,
    };
  }

  async revoke(user: AuthenticatedUser, counterpartId: string): Promise<void> {
    await this.penpals.revoke(user.id, counterpartId, new Date());
  }

  private toStartPassageError(
    reason: ReturnType<typeof penpalPassageBlockReason>,
  ): AppError {
    switch (reason) {
      case 'SELF':
        return AppError.validation(['counterpartId:self']);
      case 'NOT_PENPAL':
        return AppError.resourceNotAccessible();
      case 'BLOCKED':
        return AppError.contactBlocked();
      case 'RECEIVER_NOT_OPEN':
        return AppError.invitationNotAllowed('对方当前不接收新的共途邀请');
      default:
        return AppError.resourceNotAccessible();
    }
  }

  private sortByNickname<T extends { counterpart: PenpalCounterpartDto }>(items: T[]): T[] {
    return [...items].sort((left, right) => {
      const compared = left.counterpart.nickname.localeCompare(
        right.counterpart.nickname,
        'zh-Hans-CN',
      );
      return compared !== 0 ? compared : left.counterpart.id.localeCompare(right.counterpart.id);
    });
  }
}

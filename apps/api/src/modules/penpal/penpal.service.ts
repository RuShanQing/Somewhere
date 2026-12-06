import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { PassageReader } from '../passage/passage-reader.service';
import { PassageStartService } from '../passage/passage-start.service';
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

/** PASSAGE-14.4：同对有效信友最多同时进行 3 段 ACTIVE 共途。 */
const PENPAL_MAX_ACTIVE_PASSAGES = 3;

@Injectable()
export class PenpalService {
  private readonly logger = new Logger(PenpalService.name);

  constructor(
    private readonly penpals: PenpalRepository,
    private readonly profiles: ProfileReader,
    private readonly passages: PassageReader,
    private readonly passageStarts: PassageStartService,
    private readonly blocks: BlockPolicy,
    private readonly notificationWriter: NotificationWriter,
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

    const consent = await this.penpals.allow(user.id, counterpartId, new Date());
    const pair = await this.penpals.findPair(user.id, counterpartId);
    const state = derivePenpalStatus(pair);
    // 只有本次新形成的单方等待才提醒对方；重复同意与双方互同都不发。
    if (consent.changed && state === 'ONE_SIDED') {
      try {
        await this.notificationWriter.createPenpalConsentRequested({
          userId: counterpartId,
          requesterId: user.id,
          consentedAt: consent.consentedAt,
        });
      } catch (error) {
        this.logger.error(
          `penpal_consent_notification_failed requesterId=${user.id} receiverId=${counterpartId}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
    return { state };
  }

  /**
   * 有效信友直开新共途（PENPAL-08）：只负责信友资格、封锁与接信状态；
   * 建程事务、ACTIVE 并发上限、上一程校验与首信托管投递全部复用 PassageModule。
   */
  async startPassage(
    user: AuthenticatedUser,
    counterpartId: string,
    input: {
      topic: string;
      kind?: 'ONE_OFF' | 'ONGOING';
      previousPassageId?: string | null;
      firstLetterBody?: string | null;
    },
  ) {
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

    return this.passageStarts.startForPair({
      initiator: user,
      receiverId: counterpartId,
      topic: input.topic,
      ...(input.kind ? { kind: input.kind } : {}),
      previousPassageId: input.previousPassageId ?? null,
      firstLetterBody: input.firstLetterBody ?? null,
      maxActivePassages: PENPAL_MAX_ACTIVE_PASSAGES,
    });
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
      // U-11 抗探测：封锁与对方非 OPEN 返回完全一致的中性不可达错误。
      case 'BLOCKED':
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

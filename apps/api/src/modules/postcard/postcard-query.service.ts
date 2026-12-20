import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { AccountService } from '../auth/account.service';
import { CityService } from '../profile/city.service';
import { ProfileReader } from '../profile/profile-reader.service';
import {
  ARCHIVE_CURSOR_ERROR,
  ARCHIVE_DEFAULT_LIMIT,
  decodeArchiveCursor,
  encodeArchiveCursor,
  validateArchiveRange,
} from './domain/archive';
import { canReadPostcardBody, postcardRoleFor } from './domain/visibility';
import type { ArchiveQueryDto } from './dto/archive-query.dto';
import type { ArchivePageDto } from './dto/archive-response.dto';
import type { PostcardListQueryDto } from './dto/list-query.dto';
import type {
  InboxItemDto,
  PostOfficeSummaryDto,
  PostcardDetailDto,
  TransitItemDto,
} from './dto/postcard-response.dto';
import { PostcardContactService } from './postcard-contact.service';
import {
  toArchiveItem,
  toCity,
  toDraftSummary,
  toParticipant,
  toTransitSummary,
} from './postcard-mapper';
import { DraftRepository } from './repositories/draft.repository';
import { PostcardRepository } from './repositories/postcard.repository';

const DEFAULT_LIMIT = 20;
const SUMMARY_LIMIT = 5;

@Injectable()
export class PostcardQueryService {
  constructor(
    private readonly drafts: DraftRepository,
    private readonly postcards: PostcardRepository,
    private readonly accounts: AccountService,
    private readonly profiles: ProfileReader,
    private readonly cities: CityService,
    private readonly contact: PostcardContactService,
  ) {}

  async getSummary(user: AuthenticatedUser): Promise<PostOfficeSummaryDto> {
    const [incomingRows, transitRows, draftRows] = await Promise.all([
      this.postcards.listIncoming(user.id, SUMMARY_LIMIT, 0),
      this.postcards.listTransit(user.id, SUMMARY_LIMIT, 0),
      this.drafts.findManyByOwner(user.id, SUMMARY_LIMIT, 0),
    ]);

    const senderIds = Array.from(new Set(incomingRows.map((row) => row.senderId)));
    const senders = await this.accounts.findPublicByIds(senderIds);
    const nicknameById = new Map(senders.map((sender) => [sender.id, sender.nickname]));

    return {
      incoming: incomingRows.map((row) => ({
        id: row.id,
        senderNickname: nicknameById.get(row.senderId) ?? '远方来信',
        deliveredAt: (row.deliveredAt ?? row.deliverAt).toISOString(),
      })),
      inTransit: transitRows.map((row) => toTransitSummary(row.id, row.deliverAt)),
      drafts: draftRows.map((draft) => toDraftSummary(draft)),
    };
  }

  async listTransit(
    user: AuthenticatedUser,
    query: PostcardListQueryDto,
  ): Promise<TransitItemDto[]> {
    const rows = await this.postcards.listTransit(
      user.id,
      query.limit ?? DEFAULT_LIMIT,
      query.offset ?? 0,
    );
    return rows.map((row) => ({
      id: row.id,
      deliverAt: row.deliverAt.toISOString(),
      stage: 'TRAVELING',
    }));
  }

  async listInbox(
    user: AuthenticatedUser,
    query: PostcardListQueryDto,
  ): Promise<InboxItemDto[]> {
    const rows = await this.postcards.listIncoming(
      user.id,
      query.limit ?? DEFAULT_LIMIT,
      query.offset ?? 0,
    );
    const senders = await this.accounts.findPublicByIds(
      Array.from(new Set(rows.map((row) => row.senderId))),
    );
    const nicknameById = new Map(senders.map((sender) => [sender.id, sender.nickname]));
    return rows.map((row) => ({
      id: row.id,
      senderNickname: nicknameById.get(row.senderId) ?? '远方来信',
      deliveredAt: (row.deliveredAt ?? row.deliverAt).toISOString(),
    }));
  }

  /**
   * 通信档案：只返回已送达的信；收到按 deliveredAt、寄出按 sentAt。
   * 列表不返回正文；游标同时绑定方向，避免跨方向复用。
   */
  async listArchive(user: AuthenticatedUser, query: ArchiveQueryDto): Promise<ArchivePageDto> {
    const direction = query.direction ?? 'received';
    const rangeError = validateArchiveRange(query.from, query.to);
    if (rangeError) {
      throw AppError.validation([rangeError]);
    }

    let cursor = null;
    if (query.cursor !== undefined) {
      cursor = decodeArchiveCursor(query.cursor);
      if (!cursor || cursor.direction !== direction) {
        throw AppError.validation([ARCHIVE_CURSOR_ERROR]);
      }
    }

    const limit = query.limit ?? ARCHIVE_DEFAULT_LIMIT;
    const rows = await this.postcards.listArchivePage({
      direction,
      userId: user.id,
      from: new Date(query.from),
      to: new Date(query.to),
      limit: limit + 1,
      cursor,
    });

    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const last = visible.at(-1);
    const lastAt =
      last === undefined
        ? null
        : direction === 'received'
          ? (last.deliveredAt ?? last.deliverAt)
          : last.sentAt;

    const avatarById = await this.profiles.findResolvedAvatars(
      visible.map((row) => (direction === 'received' ? row.sender.id : row.receiver.id)),
    );

    return {
      items: visible.map((row) => toArchiveItem(row, direction, avatarById)),
      nextCursor:
        hasMore && last && lastAt
          ? encodeArchiveCursor({ direction, at: lastAt, id: last.id })
          : null,
    };
  }

  async getPostcard(user: AuthenticatedUser, id: string): Promise<PostcardDetailDto> {
    const postcard = await this.postcards.findById(id);
    if (!postcard) {
      throw AppError.resourceNotAccessible();
    }
    const now = new Date();
    const role = postcardRoleFor(user.id, postcard);
    if (role === 'OTHER') {
      throw AppError.resourceNotAccessible();
    }
    if (role === 'RECEIVER' && postcard.status === 'IN_TRANSIT') {
      throw AppError.resourceNotAccessible();
    }
    if (role === 'RECEIVER' && postcard.status === 'DELIVERED_SUPPRESSED') {
      throw AppError.resourceNotAccessible();
    }
    if (
      role === 'RECEIVER' &&
      postcard.status === 'RESTRICTED' &&
      postcard.deliveredAt === null
    ) {
      throw AppError.resourceNotAccessible();
    }
    if (
      role === 'RECEIVER' &&
      postcard.status === 'DELIVERED' &&
      postcard.deliverAt.getTime() > now.getTime()
    ) {
      throw AppError.resourceNotAccessible();
    }

    const [sender, receiver, originCity, destinationCity] = await Promise.all([
      this.accounts.findPublicByIds([postcard.senderId]),
      this.accounts.findPublicByIds([postcard.receiverId]),
      this.cities.findById(postcard.originCityId),
      this.cities.findById(postcard.destinationCityId),
    ]);
    if (!sender[0] || !receiver[0] || !originCity || !destinationCity) {
      throw AppError.resourceNotAccessible();
    }

    const canRead = canReadPostcardBody(user.id, postcard, now);
    const canReply =
      role === 'RECEIVER' && (await this.contact.evaluateReply(user, postcard)) === null;
    const avatarProfiles = await this.profiles.findMailProfiles([
      postcard.senderId,
      postcard.receiverId,
    ]);
    const avatarById = new Map(avatarProfiles.map((profile) => [profile.userId, profile.avatar]));
    // U-05：抑止完结态对寄件人投影为中性已送达，不泄露抑止或封锁原因。
    const suppressed = postcard.status === 'DELIVERED_SUPPRESSED';
    return {
      id: postcard.id,
      status: postcard.status === 'DELIVERED_SUPPRESSED' ? 'DELIVERED' : postcard.status,
      passageId: postcard.passageId,
      canReply,
      body: canRead ? postcard.body : null,
      sentAt: postcard.sentAt.toISOString(),
      deliverAt: postcard.deliverAt.toISOString(),
      deliveredAt: suppressed
        ? (postcard.deliveredAt ?? postcard.deliverAt).toISOString()
        : (postcard.deliveredAt?.toISOString() ?? null),
      sender: toParticipant(sender[0], avatarById.get(postcard.senderId) ?? null),
      receiver: toParticipant(receiver[0], avatarById.get(postcard.receiverId) ?? null),
      originCity: toCity(originCity),
      destinationCity: toCity(destinationCity),
    };
  }
}

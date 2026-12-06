import { Inject, Injectable } from '@nestjs/common';
import type { City, Postcard, PostcardDraft } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { AccountService } from '../auth/account.service';
import { AccountRestrictionReaderService } from '../admin/restriction/account-restriction-reader.service';
import { DeliveryPolicy } from '../delivery/delivery-policy.service';
import { PassageInvitationService } from '../passage/passage-invitation.service';
import { PassageReader } from '../passage/passage-reader.service';
import { PenpalReader } from '../penpal/penpal-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { CityService } from '../profile/city.service';
import type { AvatarCompositionDto } from '../../common/http/avatar-composition.dto';
import type { MailProfile } from '../profile/profile-reader.service';
import { ProfileReader } from '../profile/profile-reader.service';
import { validatePostcardBody } from './domain/body';
import { normalizeIdempotencyKey } from './domain/idempotency';
import { resolvePassageRecipient } from './domain/passage-binding';
import { replyBlockReason, type ReplyBlockReason } from './domain/reply';
import {
  canReadPostcardBody,
  postcardRoleFor,
  type PostcardStatusValue,
} from './domain/visibility';
import type { ArchiveQueryDto } from './dto/archive-query.dto';
import type { ArchiveItemDto, ArchivePageDto } from './dto/archive-response.dto';
import type { CreatePostcardDraftDto, UpdatePostcardDraftDto } from './dto/draft.dto';
import type { PostcardListQueryDto } from './dto/list-query.dto';
import {
  ARCHIVE_CURSOR_ERROR,
  ARCHIVE_DEFAULT_LIMIT,
  decodeArchiveCursor,
  encodeArchiveCursor,
  validateArchiveRange,
  type ArchiveDirection,
} from './domain/archive';
import type { ArchivePostcardRow } from './repositories/postcard.repository';
import type {
  DraftSummaryDto,
  InboxItemDto,
  PostOfficeSummaryDto,
  PostcardCityDto,
  PostcardDetailDto,
  PostcardDraftResponseDto,
  PostcardParticipantDto,
  RecipientResponseDto,
  SendPostcardResponseDto,
  TransitItemDto,
  TransitSummaryDto,
} from './dto/postcard-response.dto';
import { DraftRepository } from './repositories/draft.repository';
import { PostcardRepository } from './repositories/postcard.repository';

const DEFAULT_LIMIT = 20;
const SUMMARY_LIMIT = 5;

@Injectable()
export class PostcardService {
  constructor(
    private readonly drafts: DraftRepository,
    private readonly postcards: PostcardRepository,
    private readonly accounts: AccountService,
    private readonly profiles: ProfileReader,
    private readonly cities: CityService,
    private readonly delivery: DeliveryPolicy,
    private readonly passages: PassageReader,
    private readonly invitations: PassageInvitationService,
    private readonly penpals: PenpalReader,
    private readonly blocks: BlockPolicy,
    private readonly restrictions: AccountRestrictionReaderService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async listRecipients(
    user: AuthenticatedUser,
    passageId?: string,
  ): Promise<RecipientResponseDto[]> {
    const blockedIds = await this.blocks.listRelatedBlockedIds(user.id);

    if (passageId) {
      const context = await this.passages.findSendContext(passageId, user.id);
      if (!context) {
        throw AppError.resourceNotAccessible();
      }
      if (!context.canSend || blockedIds.has(context.receiverId)) {
        return [];
      }
      const profile = (await this.profiles.findMailProfiles([context.receiverId]))[0];
      if (!profile || profile.receptionMode !== 'OPEN' || !profile.city) {
        return [];
      }
      return [
        {
          id: profile.userId,
          nickname: profile.nickname,
          city: this.toCitySummary(profile.city),
        },
      ];
    }

    const allowedIds = await this.allowedRecipientIds(user);
    if (allowedIds.size === 0) {
      return [];
    }
    const profiles = await this.profiles.findMailProfiles(Array.from(allowedIds));
    return profiles
      .filter(
        (profile) =>
          profile.userId !== user.id &&
          !blockedIds.has(profile.userId) &&
          profile.receptionMode === 'OPEN' &&
          profile.city !== null,
      )
      .map((profile) => ({
        id: profile.userId,
        nickname: profile.nickname,
        city: this.toCitySummary(profile.city as NonNullable<MailProfile['city']>),
      }))
      .sort((left, right) => left.nickname.localeCompare(right.nickname, 'zh-Hans-CN'));
  }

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
      inTransit: transitRows.map((row) => this.toTransitSummary(row.id, row.deliverAt)),
      drafts: draftRows.map((draft) => this.toDraftSummary(draft)),
    };
  }

  async listDrafts(
    user: AuthenticatedUser,
    query: PostcardListQueryDto,
  ): Promise<PostcardDraftResponseDto[]> {
    const rows = await this.drafts.findManyByOwner(
      user.id,
      query.limit ?? DEFAULT_LIMIT,
      query.offset ?? 0,
    );
    const recipientIds = Array.from(
      new Set(rows.flatMap((draft) => (draft.recipientId ? [draft.recipientId] : []))),
    );
    const recipients = await this.accounts.findPublicByIds(recipientIds);
    const recipientById = new Map(recipients.map((recipient) => [recipient.id, recipient]));
    return rows.map((draft) =>
      this.toDraftResponse(
        draft,
        draft.recipientId ? recipientById.get(draft.recipientId) ?? null : null,
      ),
    );
  }

  async getDraft(user: AuthenticatedUser, id: string): Promise<PostcardDraftResponseDto> {
    const draft = await this.findOwnedUnsentDraft(user, id);
    const recipient = draft.recipientId
      ? (await this.accounts.findPublicByIds([draft.recipientId]))[0] ?? null
      : null;
    return this.toDraftResponse(draft, recipient);
  }

  async createDraft(
    user: AuthenticatedUser,
    input: CreatePostcardDraftDto,
  ): Promise<PostcardDraftResponseDto> {
    const body = this.requireValidBody(input.body);

    let recipientId = input.recipientId ?? null;
    let passageId = input.passageId ?? null;
    let replyToPostcardId: string | null = null;

    if (input.replyToPostcardId) {
      const target = await this.postcards.findById(input.replyToPostcardId);
      if (!target) {
        throw AppError.resourceNotAccessible();
      }
      const reason = await this.evaluateReply(user, target);
      if (reason) {
        throw await this.replyErrorFor(user, target, reason);
      }
      if (input.passageId && input.passageId !== target.passageId) {
        throw AppError.validation(['passageId:replyMismatch']);
      }
      if (input.recipientId && input.recipientId !== target.senderId) {
        throw AppError.validation(['recipient:replyMismatch']);
      }
      recipientId = target.senderId;
      passageId = target.passageId;
      replyToPostcardId = target.id;
    } else {
      const passageContext = input.passageId
        ? await this.passages.findSendContext(input.passageId, user.id)
        : null;
      if (input.passageId && !passageContext) {
        throw AppError.resourceNotAccessible();
      }

      if (passageContext) {
        await this.assertPassageContactAllowed(user.id, passageContext.receiverId);
        const resolution = resolvePassageRecipient(
          passageContext.receiverId,
          input.recipientId,
        );
        if (!resolution.ok) {
          throw AppError.validation(['recipient:passageMismatch']);
        }
        recipientId = resolution.recipientId;
        passageId = passageContext.passageId;
      } else {
        await this.assertDraftRecipientAllowed(user, input.recipientId);
      }
    }

    const draft = await this.drafts.create(
      user.id,
      body,
      recipientId,
      passageId,
      replyToPostcardId,
    );
    const recipient = draft.recipientId
      ? (await this.accounts.findPublicByIds([draft.recipientId]))[0] ?? null
      : null;
    return this.toDraftResponse(draft, recipient);
  }

  async updateDraft(
    user: AuthenticatedUser,
    id: string,
    input: UpdatePostcardDraftDto,
  ): Promise<PostcardDraftResponseDto> {
    if (input.body === undefined && input.recipientId === undefined) {
      throw AppError.validation(['body:empty']);
    }
    const draft = await this.ensureEditableDraft(
      user,
      await this.findOwnedUnsentDraft(user, id),
    );
    const body = input.body === undefined ? undefined : this.requireValidBody(input.body);

    if (
      draft.replyToPostcardId &&
      input.recipientId !== undefined &&
      input.recipientId !== draft.recipientId
    ) {
      throw AppError.validation(['recipient:replyLocked']);
    }

    let nextRecipientId = input.recipientId;
    if (input.recipientId !== undefined) {
      if (draft.passageId) {
        const context = await this.passages.findSendContext(draft.passageId, user.id);
        if (!context) {
          throw AppError.resourceNotAccessible();
        }
        await this.assertPassageContactAllowed(user.id, context.receiverId);
        const resolution = resolvePassageRecipient(
          context.receiverId,
          input.recipientId,
        );
        if (!resolution.ok) {
          throw AppError.validation(['recipient:passageMismatch']);
        }
        nextRecipientId = resolution.recipientId;
      } else {
        await this.assertDraftRecipientAllowed(user, input.recipientId);
      }
    }

    const updated = await this.drafts.updateUnsent(id, user.id, {
      ...(body !== undefined ? { body } : {}),
      ...(nextRecipientId !== undefined ? { recipientId: nextRecipientId } : {}),
    });
    if (!updated) {
      const current = await this.drafts.findById(id);
      if (
        current &&
        current.ownerId === user.id &&
        current.sentPostcardId === null &&
        current.escrowedInvitationId !== null
      ) {
        throw AppError.draftEscrowed();
      }
      throw AppError.resourceNotAccessible();
    }
    return this.getDraft(user, id);
  }

  async deleteDraft(user: AuthenticatedUser, id: string): Promise<void> {
    await this.ensureEditableDraft(user, await this.findOwnedUnsentDraft(user, id));
    const deleted = await this.drafts.deleteUnsent(id, user.id);
    if (!deleted) {
      const current = await this.drafts.findById(id);
      if (
        current &&
        current.ownerId === user.id &&
        current.sentPostcardId === null &&
        current.escrowedInvitationId !== null
      ) {
        throw AppError.draftEscrowed();
      }
      throw AppError.resourceNotAccessible();
    }
  }

  async sendDraft(
    user: AuthenticatedUser,
    draftId: string,
    rawIdempotencyKey: string | undefined,
  ): Promise<SendPostcardResponseDto> {
    // U-04：有效 POSTING_RESTRICTED / LOGIN_SUSPENDED 拒绝新寄送；不影响已在途信件。
    if (await this.restrictions.hasActive(user.id, ['POSTING_RESTRICTED', 'LOGIN_SUSPENDED'])) {
      throw AppError.accountRestricted('账号当前处于受限状态，暂时无法寄出明信片');
    }
    const idempotencyKey = this.parseIdempotencyKey(rawIdempotencyKey);
    let draft = await this.findOwnedDraft(user, draftId);

    if (draft.sentPostcardId) {
      const existing = await this.postcards.findById(draft.sentPostcardId);
      if (existing) {
        return this.toSendResponse(existing);
      }
    }
    draft = await this.ensureEditableDraft(user, draft);

    const body = this.requireValidBody(draft.body);

    let receiverId = draft.recipientId;
    let passageId: string | null = draft.passageId;
    let reachableRecipient: MailProfile | null = null;

    if (draft.replyToPostcardId) {
      const target = await this.postcards.findById(draft.replyToPostcardId);
      if (!target) {
        throw AppError.resourceNotAccessible();
      }
      const reason = await this.evaluateReply(user, target);
      if (reason) {
        throw await this.replyErrorFor(user, target, reason);
      }
      receiverId = target.senderId;
      passageId = target.passageId;
    } else if (draft.passageId) {
      const context = await this.passages.findSendContext(draft.passageId, user.id);
      if (!context) {
        throw AppError.resourceNotAccessible();
      }
      await this.assertPassageContactAllowed(user.id, context.receiverId);
      if (!context.canSend) {
        throw AppError.passageStateConflict('这段共途当前不允许新的通信');
      }
      const resolution = resolvePassageRecipient(context.receiverId, draft.recipientId);
      if (!resolution.ok) {
        throw AppError.validation(['recipient:passageMismatch']);
      }
      receiverId = resolution.recipientId;
      passageId = context.passageId;
    } else {
      if (!receiverId) {
        throw AppError.validation(['recipient:required']);
      }
      if (receiverId === user.id) {
        throw AppError.validation(['recipient:self']);
      }
      const allowed = await this.allowedRecipientIds(user);
      if (!allowed.has(receiverId)) {
        throw AppError.resourceNotAccessible();
      }
      reachableRecipient = await this.assertRecipientReachable(user.id, receiverId);
    }

    if (!receiverId) {
      throw AppError.validation(['recipient:required']);
    }
    if (receiverId === user.id) {
      throw AppError.validation(['recipient:self']);
    }

    const [senderProfile, recipientProfile] = await Promise.all([
      this.profiles.findMailProfiles([user.id]).then((rows) => rows[0]),
      reachableRecipient
        ? Promise.resolve(reachableRecipient)
        : this.profiles.findMailProfiles([receiverId]).then((rows) => rows[0]),
    ]);
    if (!senderProfile) {
      throw AppError.resourceNotAccessible();
    }
    if (!senderProfile.cityId) {
      throw AppError.validation(['senderCity:required']);
    }
    if (!recipientProfile) {
      throw AppError.resourceNotAccessible();
    }
    if (!recipientProfile.cityId) {
      throw AppError.validation(['recipient:cityRequired']);
    }
    if (recipientProfile.receptionMode !== 'OPEN') {
      throw AppError.recipientUnavailable();
    }

    const [originCity, destinationCity] = await Promise.all([
      this.cities.findById(senderProfile.cityId),
      this.cities.findById(recipientProfile.cityId),
    ]);
    if (!originCity || !destinationCity) {
      throw AppError.validation(['city:notFound']);
    }

    const sentAt = new Date();
    let plan;
    try {
      plan = this.delivery.plan(
        sentAt,
        { latitude: originCity.centroidLat, longitude: originCity.centroidLon },
        { latitude: destinationCity.centroidLat, longitude: destinationCity.centroidLon },
      );
    } catch {
      throw AppError.serviceUnavailable();
    }

    const result = await this.postcards.sendFromDraft({
      draftId: draft.id,
      ownerId: user.id,
      body,
      receiverId,
      passageId,
      replyToPostcardId: draft.replyToPostcardId,
      originCityId: originCity.id,
      destinationCityId: destinationCity.id,
      sentAt,
      deliverAt: plan.deliverAt,
      idempotencyKey,
      maxSendsPerDay: this.config.postcardMaxSendsPerDay,
    });
    return this.toSendResponse(result.postcard);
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
      items: visible.map((row) => this.toArchiveItem(row, direction, avatarById)),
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
      role === 'RECEIVER' && (await this.evaluateReply(user, postcard)) === null;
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
      sender: this.toParticipant(sender[0], avatarById.get(postcard.senderId) ?? null),
      receiver: this.toParticipant(receiver[0], avatarById.get(postcard.receiverId) ?? null),
      originCity: this.toCity(originCity),
      destinationCity: this.toCity(destinationCity),
    };
  }

  /**
   * 回信资格：身份、送达、共途、封锁、共途许可与唯一性。
   * 前三项不通过时不访问数据库，避免为非收件人额外查询。
   */
  private async evaluateReply(
    user: AuthenticatedUser,
    target: Postcard,
  ): Promise<ReplyBlockReason | null> {
    if (user.id === target.senderId) {
      return 'OWN_POSTCARD';
    }
    if (user.id !== target.receiverId) {
      return 'NOT_RECEIVER';
    }
    if (target.status !== 'DELIVERED') {
      return 'NOT_DELIVERED';
    }
    if (!target.passageId) {
      return 'NO_PASSAGE';
    }
    const [blocked, context, existingReply] = await Promise.all([
      this.blocks.isBlockedEitherDirection(user.id, target.senderId),
      this.passages.findSendContext(target.passageId, user.id),
      this.postcards.findReplyByTarget(target.id),
    ]);
    return replyBlockReason({
      viewerId: user.id,
      senderId: target.senderId,
      receiverId: target.receiverId,
      status: target.status as PostcardStatusValue,
      passageId: target.passageId,
      blocked,
      canSend: context?.canSend ?? false,
      alreadyReplied: existingReply !== null,
    });
  }

  /**
   * U-12/U-20 共途内封锁降级：本人主动封锁对方保留 403 CONTACT_BLOCKED；
   * 仅对方单向封锁本人时，返回与对方主动停泊完全一致的 409，不暴露封锁行为。
   * 非共途通信不走这里，仍返回 403。
   */
  private async assertPassageContactAllowed(userId: string, receiverId: string): Promise<void> {
    if ((await this.blocks.listBlockedIds(userId)).has(receiverId)) {
      throw AppError.contactBlocked();
    }
    if (await this.blocks.isBlockedEitherDirection(userId, receiverId)) {
      throw AppError.passageStateConflict('这段共途当前不允许新的通信');
    }
  }

  private async replyErrorFor(
    user: AuthenticatedUser,
    target: Postcard,
    reason: ReplyBlockReason,
  ): Promise<AppError> {
    if (
      reason === 'BLOCKED' &&
      target.passageId !== null &&
      !(await this.blocks.listBlockedIds(user.id)).has(target.senderId)
    ) {
      return AppError.passageStateConflict('这段共途当前不允许新的通信');
    }
    return this.replyError(reason);
  }

  private replyError(reason: ReplyBlockReason): AppError {
    switch (reason) {
      case 'NOT_RECEIVER':
      case 'NOT_DELIVERED':
        return AppError.resourceNotAccessible();
      case 'OWN_POSTCARD':
      case 'NO_PASSAGE':
        return AppError.validation(['replyToPostcardId:notReplyable']);
      case 'BLOCKED':
        return AppError.contactBlocked();
      case 'PASSAGE_CLOSED':
        return AppError.passageStateConflict('这段共途当前不允许新的通信');
      case 'ALREADY_REPLIED':
        return AppError.postcardAlreadyReplied();
      default:
        return AppError.resourceNotAccessible();
    }
  }

  private async findOwnedDraft(user: AuthenticatedUser, id: string): Promise<PostcardDraft> {
    const draft = await this.drafts.findById(id);
    if (!draft || draft.ownerId !== user.id) {
      throw AppError.resourceNotAccessible();
    }
    return draft;
  }

  private async ensureEditableDraft(
    user: AuthenticatedUser,
    draft: PostcardDraft,
  ): Promise<PostcardDraft> {
    if (draft.escrowedInvitationId === null) {
      return draft;
    }
    const released = await this.invitations.releaseIfExpiredOrEnded(
      draft.escrowedInvitationId,
    );
    if (!released) {
      throw AppError.draftEscrowed();
    }
    return this.findOwnedUnsentDraft(user, draft.id);
  }

  private async findOwnedUnsentDraft(
    user: AuthenticatedUser,
    id: string,
  ): Promise<PostcardDraft> {
    const draft = await this.findOwnedDraft(user, id);
    if (draft.sentPostcardId) {
      throw AppError.resourceNotAccessible();
    }
    return draft;
  }

  /** 草稿阶段也限制在服务端收件人来源内，避免通过草稿接口枚举其他用户。 */
  private async assertDraftRecipientAllowed(
    user: AuthenticatedUser,
    recipientId: string | null | undefined,
  ): Promise<void> {
    if (!recipientId) {
      return;
    }
    const allowed = await this.allowedRecipientIds(user);
    if (!allowed.has(recipientId)) {
      throw AppError.resourceNotAccessible();
    }
    await this.assertRecipientReachable(user.id, recipientId);
  }

  /**
   * U-04 抗探测：单向封锁与对方不接信（RESTING/CLOSED）命中任意一个，
   * 都返回完全一致的 409 RECIPIENT_UNAVAILABLE；草稿阶段不检查收件人城市。
   * 返回已取到的收件人资料，供发送路径复用，避免重复查询。
   */
  private async assertRecipientReachable(userId: string, recipientId: string): Promise<MailProfile> {
    if (await this.blocks.isBlockedEitherDirection(userId, recipientId)) {
      throw AppError.recipientUnavailable();
    }
    const profile = (await this.profiles.findMailProfiles([recipientId]))[0];
    if (!profile || profile.receptionMode !== 'OPEN') {
      throw AppError.recipientUnavailable();
    }
    return profile;
  }

  private async allowedRecipientIds(user: AuthenticatedUser): Promise<Set<string>> {
    const demoEmails = this.config.postcardDemoRecipientEmails;
    const [accounts, penpalIds] = await Promise.all([
      demoEmails.length > 0
        ? this.accounts.findPublicByEmails(demoEmails)
        : Promise.resolve([]),
      this.penpals.listActiveCounterpartIds(user.id),
    ]);
    return new Set([...accounts.map((account) => account.id), ...penpalIds]);
  }

  private requireValidBody(raw: string): string {
    const result = validatePostcardBody(raw);
    if (result.ok) {
      return result.body;
    }
    throw AppError.validation([
      result.reason === 'blank' ? 'body:blank' : 'body:length',
    ]);
  }

  private parseIdempotencyKey(raw: string | undefined): string | null {
    try {
      return normalizeIdempotencyKey(raw);
    } catch {
      throw AppError.validation(['idempotencyKey:invalid']);
    }
  }

  private toDraftResponse(
    draft: PostcardDraft,
    recipient: { id: string; nickname: string } | null,
  ): PostcardDraftResponseDto {
    return {
      id: draft.id,
      recipient: recipient ? { id: recipient.id, nickname: recipient.nickname, avatar: null } : null,
      body: draft.body,
      passageId: draft.passageId,
      replyToPostcardId: draft.replyToPostcardId,
      isEscrowed: draft.escrowedInvitationId !== null,
      updatedAt: draft.updatedAt.toISOString(),
    };
  }

  private toDraftSummary(draft: PostcardDraft): DraftSummaryDto {
    return {
      id: draft.id,
      isEscrowed: draft.escrowedInvitationId !== null,
      updatedAt: draft.updatedAt.toISOString(),
    };
  }

  private toTransitSummary(id: string, deliverAt: Date): TransitSummaryDto {
    return { id, deliverAt: deliverAt.toISOString(), stage: 'TRAVELING' };
  }

  private toSendResponse(postcard: Postcard): SendPostcardResponseDto {
    return {
      postcardId: postcard.id,
      status: postcard.status === 'DELIVERED_SUPPRESSED' ? 'DELIVERED' : postcard.status,
      sentAt: postcard.sentAt.toISOString(),
      deliverAt: postcard.deliverAt.toISOString(),
    };
  }

  private toParticipant(
    account: { id: string; nickname: string },
    avatar: AvatarCompositionDto | null,
  ): PostcardParticipantDto {
    return { id: account.id, nickname: account.nickname, avatar };
  }

  private toArchiveItem(
    row: ArchivePostcardRow,
    direction: ArchiveDirection,
    avatarById: ReadonlyMap<string, AvatarCompositionDto>,
  ): ArchiveItemDto {
    const counterpart = direction === 'received' ? row.sender : row.receiver;
    return {
      id: row.id,
      direction,
      status: row.status === 'RESTRICTED' ? 'RESTRICTED' : 'DELIVERED',
      counterpart: {
        id: counterpart.id,
        nickname: counterpart.nickname,
        avatar: avatarById.get(counterpart.id) ?? null,
      },
      originCity: {
        id: row.originCity.id,
        name: row.originCity.name,
        countryCode: row.originCity.countryCode,
      },
      destinationCity: {
        id: row.destinationCity.id,
        name: row.destinationCity.name,
        countryCode: row.destinationCity.countryCode,
      },
      passageId: row.passageId,
      sentAt: row.sentAt.toISOString(),
      deliverAt: row.deliverAt.toISOString(),
      deliveredAt: (row.deliveredAt ?? row.deliverAt).toISOString(),
    };
  }

  private toCity(city: City): PostcardCityDto {
    return { id: city.id, name: city.name, countryCode: city.countryCode };
  }

  private toCitySummary(city: NonNullable<MailProfile['city']>): PostcardCityDto {
    return { id: city.id, name: city.name, countryCode: city.countryCode };
  }
}

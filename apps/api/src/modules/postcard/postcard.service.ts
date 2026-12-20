import { Inject, Injectable } from '@nestjs/common';
import type { PostcardDraft } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AccountRestrictionReaderService } from '../admin/restriction/account-restriction-reader.service';
import { AccountService } from '../auth/account.service';
import { DeliveryPolicy } from '../delivery/delivery-policy.service';
import { PassageInvitationService } from '../passage/passage-invitation.service';
import { PassageReader } from '../passage/passage-reader.service';
import { CityService } from '../profile/city.service';
import type { MailProfile } from '../profile/profile-reader.service';
import { ProfileReader } from '../profile/profile-reader.service';
import { resolvePassageRecipient } from './domain/passage-binding';
import type { ArchiveQueryDto } from './dto/archive-query.dto';
import type { ArchivePageDto } from './dto/archive-response.dto';
import type { CreatePostcardDraftDto, UpdatePostcardDraftDto } from './dto/draft.dto';
import type { PostcardListQueryDto } from './dto/list-query.dto';
import type {
  InboxItemDto,
  PostOfficeSummaryDto,
  PostcardDetailDto,
  PostcardDraftResponseDto,
  RecipientResponseDto,
  SendPostcardResponseDto,
  TransitItemDto,
} from './dto/postcard-response.dto';
import { PostcardContactService } from './postcard-contact.service';
import {
  parsePostcardIdempotencyKey,
  requireValidPostcardBody,
  toDraftResponse,
  toSendResponse,
} from './postcard-mapper';
import { PostcardQueryService } from './postcard-query.service';
import { DraftRepository } from './repositories/draft.repository';
import { PostcardRepository } from './repositories/postcard.repository';

const DEFAULT_LIMIT = 20;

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
    private readonly restrictions: AccountRestrictionReaderService,
    private readonly contact: PostcardContactService,
    private readonly queries: PostcardQueryService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  listRecipients(user: AuthenticatedUser, passageId?: string): Promise<RecipientResponseDto[]> {
    return this.contact.listRecipients(user, passageId);
  }

  getSummary(user: AuthenticatedUser): Promise<PostOfficeSummaryDto> {
    return this.queries.getSummary(user);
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
      toDraftResponse(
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
    return toDraftResponse(draft, recipient);
  }

  async createDraft(
    user: AuthenticatedUser,
    input: CreatePostcardDraftDto,
  ): Promise<PostcardDraftResponseDto> {
    const body = requireValidPostcardBody(input.body);

    let recipientId = input.recipientId ?? null;
    let passageId = input.passageId ?? null;
    let replyToPostcardId: string | null = null;

    if (input.replyToPostcardId) {
      const target = await this.postcards.findById(input.replyToPostcardId);
      if (!target) {
        throw AppError.resourceNotAccessible();
      }
      const reason = await this.contact.evaluateReply(user, target);
      if (reason) {
        throw await this.contact.replyErrorFor(user, target, reason);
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
        await this.contact.assertPassageContactAllowed(user.id, passageContext.receiverId);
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
        await this.contact.assertDraftRecipientAllowed(user, input.recipientId);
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
    return toDraftResponse(draft, recipient);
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
    const body = input.body === undefined ? undefined : requireValidPostcardBody(input.body);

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
        await this.contact.assertPassageContactAllowed(user.id, context.receiverId);
        const resolution = resolvePassageRecipient(
          context.receiverId,
          input.recipientId,
        );
        if (!resolution.ok) {
          throw AppError.validation(['recipient:passageMismatch']);
        }
        nextRecipientId = resolution.recipientId;
      } else {
        await this.contact.assertDraftRecipientAllowed(user, input.recipientId);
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
    const idempotencyKey = parsePostcardIdempotencyKey(rawIdempotencyKey);
    let draft = await this.findOwnedDraft(user, draftId);

    if (draft.sentPostcardId) {
      const existing = await this.postcards.findById(draft.sentPostcardId);
      if (existing) {
        return toSendResponse(existing);
      }
    }
    draft = await this.ensureEditableDraft(user, draft);

    const body = requireValidPostcardBody(draft.body);

    let receiverId = draft.recipientId;
    let passageId: string | null = draft.passageId;
    let reachableRecipient: MailProfile | null = null;

    if (draft.replyToPostcardId) {
      const target = await this.postcards.findById(draft.replyToPostcardId);
      if (!target) {
        throw AppError.resourceNotAccessible();
      }
      const reason = await this.contact.evaluateReply(user, target);
      if (reason) {
        throw await this.contact.replyErrorFor(user, target, reason);
      }
      receiverId = target.senderId;
      passageId = target.passageId;
    } else if (draft.passageId) {
      const context = await this.passages.findSendContext(draft.passageId, user.id);
      if (!context) {
        throw AppError.resourceNotAccessible();
      }
      await this.contact.assertPassageContactAllowed(user.id, context.receiverId);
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
      const allowed = await this.contact.allowedRecipientIds(user);
      if (!allowed.has(receiverId)) {
        throw AppError.resourceNotAccessible();
      }
      reachableRecipient = await this.contact.assertRecipientReachable(user.id, receiverId);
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
    return toSendResponse(result.postcard);
  }

  listTransit(user: AuthenticatedUser, query: PostcardListQueryDto): Promise<TransitItemDto[]> {
    return this.queries.listTransit(user, query);
  }

  listInbox(user: AuthenticatedUser, query: PostcardListQueryDto): Promise<InboxItemDto[]> {
    return this.queries.listInbox(user, query);
  }

  listArchive(user: AuthenticatedUser, query: ArchiveQueryDto): Promise<ArchivePageDto> {
    return this.queries.listArchive(user, query);
  }

  getPostcard(user: AuthenticatedUser, id: string): Promise<PostcardDetailDto> {
    return this.queries.getPostcard(user, id);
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
}

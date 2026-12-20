import type { City, Postcard, PostcardDraft } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AvatarCompositionDto } from '../../common/http/avatar-composition.dto';
import type { MailProfile } from '../profile/profile-reader.service';
import type { ArchiveDirection } from './domain/archive';
import { validatePostcardBody } from './domain/body';
import { normalizeIdempotencyKey } from './domain/idempotency';
import type { ReplyBlockReason } from './domain/reply';
import type { ArchiveItemDto } from './dto/archive-response.dto';
import type {
  DraftSummaryDto,
  PostcardCityDto,
  PostcardDraftResponseDto,
  PostcardParticipantDto,
  SendPostcardResponseDto,
  TransitSummaryDto,
} from './dto/postcard-response.dto';
import type { ArchivePostcardRow } from './repositories/postcard.repository';

export function requireValidPostcardBody(raw: string): string {
  const result = validatePostcardBody(raw);
  if (result.ok) {
    return result.body;
  }
  throw AppError.validation([result.reason === 'blank' ? 'body:blank' : 'body:length']);
}

export function parsePostcardIdempotencyKey(raw: string | undefined): string | null {
  try {
    return normalizeIdempotencyKey(raw);
  } catch {
    throw AppError.validation(['idempotencyKey:invalid']);
  }
}

export function postcardReplyError(reason: ReplyBlockReason): AppError {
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

export function toDraftResponse(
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

export function toDraftSummary(draft: PostcardDraft): DraftSummaryDto {
  return {
    id: draft.id,
    isEscrowed: draft.escrowedInvitationId !== null,
    updatedAt: draft.updatedAt.toISOString(),
  };
}

export function toTransitSummary(id: string, deliverAt: Date): TransitSummaryDto {
  return { id, deliverAt: deliverAt.toISOString(), stage: 'TRAVELING' };
}

export function toSendResponse(postcard: Postcard): SendPostcardResponseDto {
  return {
    postcardId: postcard.id,
    status: postcard.status === 'DELIVERED_SUPPRESSED' ? 'DELIVERED' : postcard.status,
    sentAt: postcard.sentAt.toISOString(),
    deliverAt: postcard.deliverAt.toISOString(),
  };
}

export function toParticipant(
  account: { id: string; nickname: string },
  avatar: AvatarCompositionDto | null,
): PostcardParticipantDto {
  return { id: account.id, nickname: account.nickname, avatar };
}

export function toArchiveItem(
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

export function toCity(city: City): PostcardCityDto {
  return { id: city.id, name: city.name, countryCode: city.countryCode };
}

export function toCitySummary(city: NonNullable<MailProfile['city']>): PostcardCityDto {
  return { id: city.id, name: city.name, countryCode: city.countryCode };
}

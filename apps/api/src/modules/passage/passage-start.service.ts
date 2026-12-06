import { Injectable } from '@nestjs/common';
import type { PassageKind } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { AccountRestrictionReaderService } from '../admin/restriction/account-restriction-reader.service';
import { PostcardEscrowService } from '../postcard/escrow/postcard-escrow.service';
import { validateInvitationTopic } from './domain/invitation';
import type { PassageSummaryDto } from './dto/passage-response.dto';
import { PassageService } from './passage.service';
import { PassageRepository } from './repositories/passage.repository';

export interface StartPassageForPairInput {
  initiator: AuthenticatedUser;
  receiverId: string;
  topic: string;
  kind?: PassageKind;
  previousPassageId?: string | null;
  firstLetterBody?: string | null;
  /** 同对用户的 ACTIVE 并发上限；信友直开为 3。 */
  maxActivePassages: number;
}

/**
 * 有效信友直开建程的窄公开服务（PASSAGE-14.4 / PENPAL-08）。
 * 只做建程本身：资格（信友 / OPEN / 封锁）由调用方 PenpalModule 判定，
 * PassageModule 不反向依赖 PenpalModule。
 */
@Injectable()
export class PassageStartService {
  constructor(
    private readonly passages: PassageRepository,
    private readonly summaries: PassageService,
    private readonly escrow: PostcardEscrowService,
    private readonly restrictions: AccountRestrictionReaderService,
  ) {}

  async startForPair(input: StartPassageForPairInput): Promise<PassageSummaryDto> {
    // U-08：信友直开建程同属发起入口，有效 INVITE_RESTRICTED / LOGIN_SUSPENDED 拒绝。
    if (
      await this.restrictions.hasActive(input.initiator.id, ['INVITE_RESTRICTED', 'LOGIN_SUSPENDED'])
    ) {
      throw AppError.accountRestricted('账号当前处于受限状态，暂时无法发起共途');
    }
    const topic = validateInvitationTopic(input.topic);
    if (!topic.ok) {
      throw AppError.validation([
        topic.reason === 'blank' ? 'topic:blank' : 'topic:length',
      ]);
    }
    const firstLetterBody =
      input.firstLetterBody === undefined || input.firstLetterBody === null
        ? null
        : this.escrow.validateBody(input.firstLetterBody);

    let previousPassageId: string | null = null;
    if (input.previousPassageId) {
      const previous = await this.passages.findForUser(
        input.previousPassageId,
        input.initiator.id,
      );
      if (
        !previous ||
        (previous.progressStatus !== 'COMPLETED' && previous.progressStatus !== 'ENDED') ||
        !previous.participants.some((p) => p.userId === input.receiverId)
      ) {
        throw AppError.resourceNotAccessible();
      }
      previousPassageId = previous.id;
    }

    const now = new Date();
    const record = await this.passages.createDirectForPair({
      topic: topic.value,
      kind: input.kind ?? 'ONE_OFF',
      participantIds: [input.initiator.id, input.receiverId],
      actorId: input.initiator.id,
      previousPassageId,
      maxActivePassages: input.maxActivePassages,
      now,
      ...(firstLetterBody !== null
        ? {
            afterCreateInTx: async (tx, passage) => {
              await this.escrow.dispatchOnPassageStart(tx, {
                passageId: passage.id,
                senderId: input.initiator.id,
                receiverId: input.receiverId,
                now,
                body: firstLetterBody,
              });
            },
          }
        : {}),
    });
    return this.summaries.get(input.initiator, record.id);
  }
}
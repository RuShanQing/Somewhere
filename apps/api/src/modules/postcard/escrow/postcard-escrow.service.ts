import { Injectable } from '@nestjs/common';
import { AppError } from '../../../common/errors/app-error';
import { DeliveryPolicy } from '../../delivery/delivery-policy.service';
import { ProfileReader } from '../../profile/profile-reader.service';
import { validatePostcardBody } from '../domain/body';
import { PostcardEscrowRepository } from './postcard-escrow.repository';

export interface CreateEscrowedDraftInput {
  ownerId: string;
  recipientId: string;
  invitationId: string;
  body: string;
}

export interface DispatchOnPassageStartInput {
  passageId: string;
  senderId: string;
  receiverId: string;
  now: Date;
  invitationId?: string;
  body?: string;
}

export type DispatchOnPassageStartResult =
  | { outcome: 'NO_LETTER' }
  | { outcome: 'DISPATCHED'; postcardId: string }
  | { outcome: 'DEGRADED_TO_DRAFT'; draftId: string };

/**
 * 托管首封明信片叶子服务：
 * - 仅依赖 PostcardEscrowRepository、DeliveryPolicy 与 ProfileReader；
 * - 负责邀请创建时的托管草稿锁定、撤回/拒绝/过期退回草稿箱、以及接受/直开建程时的自动投递（豁免当日 24h 额度）。
 */
@Injectable()
export class PostcardEscrowService {
  constructor(
    private readonly repo: PostcardEscrowRepository,
    private readonly delivery: DeliveryPolicy,
    private readonly profiles: ProfileReader,
  ) {}

  validateBody(raw: string): string {
    const result = validatePostcardBody(raw);
    if (result.ok) {
      return result.body;
    }
    throw AppError.validation([
      result.reason === 'blank' ? 'firstLetterBody:blank' : 'firstLetterBody:length',
    ]);
  }

  async createEscrowedDraft(tx: unknown, input: CreateEscrowedDraftInput): Promise<void> {
    const body = this.validateBody(input.body);
    await this.repo.createEscrowedDraft(tx, {
      ownerId: input.ownerId,
      recipientId: input.recipientId,
      invitationId: input.invitationId,
      body,
    });
  }

  async findEscrowedInvitationIds(invitationIds: string[]): Promise<Set<string>> {
    return this.repo.findEscrowedInvitationIds(invitationIds);
  }

  async listEscrowedInvitationIds(): Promise<string[]> {
    return this.repo.listEscrowedInvitationIds();
  }

  async releaseEscrowedDraftsForInvitations(
    tx: unknown,
    invitationIds: string[],
  ): Promise<number> {
    return this.repo.releaseForInvitationsTx(tx, invitationIds);
  }

  async dispatchOnPassageStart(
    tx: unknown,
    input: DispatchOnPassageStartInput,
  ): Promise<DispatchOnPassageStartResult> {
    if (input.invitationId !== undefined) {
      const draft = await this.repo.findEscrowedByInvitationTx(tx, input.invitationId);
      if (!draft || draft.sentPostcardId !== null) {
        return { outcome: 'NO_LETTER' };
      }
      const snapshots = await this.profiles.findDeliverySnapshots([
        draft.ownerId,
        input.receiverId,
      ]);
      const originCity = snapshots.get(draft.ownerId) ?? null;
      const destinationCity = snapshots.get(input.receiverId) ?? null;

      if (!originCity || !destinationCity) {
        await this.repo.degradeEscrowedDraftTx(tx, {
          draftId: draft.id,
          ownerId: draft.ownerId,
          receiverId: input.receiverId,
          passageId: input.passageId,
          invitationId: input.invitationId,
        });
        return { outcome: 'DEGRADED_TO_DRAFT', draftId: draft.id };
      }

      const plan = this.delivery.plan(
        input.now,
        { latitude: originCity.centroidLat, longitude: originCity.centroidLon },
        { latitude: destinationCity.centroidLat, longitude: destinationCity.centroidLon },
      );
      const postcardId = await this.repo.dispatchEscrowedDraftTx(tx, {
        draftId: draft.id,
        ownerId: draft.ownerId,
        receiverId: input.receiverId,
        passageId: input.passageId,
        invitationId: input.invitationId,
        body: draft.body,
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        sentAt: input.now,
        deliverAt: plan.deliverAt,
      });
      return { outcome: 'DISPATCHED', postcardId };
    }

    if (input.body !== undefined) {
      const body = this.validateBody(input.body);
      const snapshots = await this.profiles.findDeliverySnapshots([
        input.senderId,
        input.receiverId,
      ]);
      const originCity = snapshots.get(input.senderId) ?? null;
      const destinationCity = snapshots.get(input.receiverId) ?? null;

      if (!originCity || !destinationCity) {
        const draftId = await this.repo.createUnlockedPassageDraftTx(tx, {
          ownerId: input.senderId,
          recipientId: input.receiverId,
          passageId: input.passageId,
          body,
        });
        return { outcome: 'DEGRADED_TO_DRAFT', draftId };
      }

      const plan = this.delivery.plan(
        input.now,
        { latitude: originCity.centroidLat, longitude: originCity.centroidLon },
        { latitude: destinationCity.centroidLat, longitude: destinationCity.centroidLon },
      );
      const postcardId = await this.repo.createAndDispatchDirectTx(tx, {
        senderId: input.senderId,
        receiverId: input.receiverId,
        passageId: input.passageId,
        body,
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        sentAt: input.now,
        deliverAt: plan.deliverAt,
      });
      return { outcome: 'DISPATCHED', postcardId };
    }

    return { outcome: 'NO_LETTER' };
  }
}

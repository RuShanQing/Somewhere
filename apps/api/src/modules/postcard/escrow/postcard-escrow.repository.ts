import { Injectable } from '@nestjs/common';
import type { PostcardDraft, Prisma } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';

export interface CreateEscrowedDraftRecordInput {
  ownerId: string;
  recipientId: string;
  invitationId: string;
  body: string;
}

export interface DispatchEscrowedDraftRecordInput {
  draftId: string;
  ownerId: string;
  receiverId: string;
  passageId: string;
  invitationId: string;
  body: string;
  originCityId: string;
  destinationCityId: string;
  sentAt: Date;
  deliverAt: Date;
}

export interface DegradeEscrowedDraftRecordInput {
  draftId: string;
  ownerId: string;
  receiverId: string;
  passageId: string;
  invitationId: string;
}

export interface DirectPassagePostcardRecordInput {
  senderId: string;
  receiverId: string;
  passageId: string;
  body: string;
  originCityId: string;
  destinationCityId: string;
  sentAt: Date;
  deliverAt: Date;
}

export interface UnlockedPassageDraftRecordInput {
  ownerId: string;
  recipientId: string;
  passageId: string;
  body: string;
}

@Injectable()
export class PostcardEscrowRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createEscrowedDraft(
    tx: unknown,
    input: CreateEscrowedDraftRecordInput,
  ): Promise<PostcardDraft> {
    const client = tx as Prisma.TransactionClient;
    return client.postcardDraft.create({
      data: {
        ownerId: input.ownerId,
        recipientId: input.recipientId,
        escrowedInvitationId: input.invitationId,
        body: input.body,
      },
    });
  }

  async findEscrowedByInvitationTx(
    tx: unknown,
    invitationId: string,
  ): Promise<PostcardDraft | null> {
    const client = tx as Prisma.TransactionClient;
    return client.postcardDraft.findUnique({
      where: { escrowedInvitationId: invitationId },
    });
  }

  async findEscrowedInvitationIds(invitationIds: string[]): Promise<Set<string>> {
    if (invitationIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.postcardDraft.findMany({
      where: {
        escrowedInvitationId: { in: invitationIds },
        sentPostcardId: null,
      },
      select: { escrowedInvitationId: true },
    });
    const ids = new Set<string>();
    for (const row of rows) {
      if (row.escrowedInvitationId) {
        ids.add(row.escrowedInvitationId);
      }
    }
    return ids;
  }

  async listEscrowedInvitationIds(): Promise<string[]> {
    const rows = await this.prisma.postcardDraft.findMany({
      where: {
        escrowedInvitationId: { not: null },
        sentPostcardId: null,
      },
      select: { escrowedInvitationId: true },
    });
    return rows
      .map((row) => row.escrowedInvitationId)
      .filter((id): id is string => id !== null);
  }

  async releaseForInvitationsTx(tx: unknown, invitationIds: string[]): Promise<number> {
    if (invitationIds.length === 0) {
      return 0;
    }
    const client = tx as Prisma.TransactionClient;
    const result = await client.postcardDraft.updateMany({
      where: {
        escrowedInvitationId: { in: invitationIds },
        sentPostcardId: null,
      },
      data: {
        escrowedInvitationId: null,
        recipientId: null,
      },
    });
    return result.count;
  }

  async dispatchEscrowedDraftTx(
    tx: unknown,
    input: DispatchEscrowedDraftRecordInput,
  ): Promise<string> {
    const client = tx as Prisma.TransactionClient;
    const postcard = await client.postcard.create({
      data: {
        senderId: input.ownerId,
        receiverId: input.receiverId,
        passageId: input.passageId,
        replyToPostcardId: null,
        body: input.body,
        status: 'IN_TRANSIT',
        originCityId: input.originCityId,
        destinationCityId: input.destinationCityId,
        sentAt: input.sentAt,
        deliverAt: input.deliverAt,
        idempotencyKey: null,
      },
    });
    const updated = await client.postcardDraft.updateMany({
      where: {
        id: input.draftId,
        ownerId: input.ownerId,
        sentPostcardId: null,
        escrowedInvitationId: input.invitationId,
      },
      data: {
        sentPostcardId: postcard.id,
        escrowedInvitationId: null,
        passageId: input.passageId,
        recipientId: input.receiverId,
      },
    });
    if (updated.count !== 1) {
      throw AppError.invitationStateConflict();
    }
    return postcard.id;
  }

  async degradeEscrowedDraftTx(
    tx: unknown,
    input: DegradeEscrowedDraftRecordInput,
  ): Promise<void> {
    const client = tx as Prisma.TransactionClient;
    const updated = await client.postcardDraft.updateMany({
      where: {
        id: input.draftId,
        ownerId: input.ownerId,
        sentPostcardId: null,
        escrowedInvitationId: input.invitationId,
      },
      data: {
        escrowedInvitationId: null,
        passageId: input.passageId,
        recipientId: input.receiverId,
      },
    });
    if (updated.count !== 1) {
      throw AppError.invitationStateConflict();
    }
  }

  async createAndDispatchDirectTx(
    tx: unknown,
    input: DirectPassagePostcardRecordInput,
  ): Promise<string> {
    const client = tx as Prisma.TransactionClient;
    const postcard = await client.postcard.create({
      data: {
        senderId: input.senderId,
        receiverId: input.receiverId,
        passageId: input.passageId,
        replyToPostcardId: null,
        body: input.body,
        status: 'IN_TRANSIT',
        originCityId: input.originCityId,
        destinationCityId: input.destinationCityId,
        sentAt: input.sentAt,
        deliverAt: input.deliverAt,
        idempotencyKey: null,
      },
    });
    return postcard.id;
  }

  async createUnlockedPassageDraftTx(
    tx: unknown,
    input: UnlockedPassageDraftRecordInput,
  ): Promise<string> {
    const client = tx as Prisma.TransactionClient;
    const draft = await client.postcardDraft.create({
      data: {
        ownerId: input.ownerId,
        recipientId: input.recipientId,
        passageId: input.passageId,
        body: input.body,
      },
    });
    return draft.id;
  }
}

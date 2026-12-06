import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type InvitationSource,
  type PassageInvitation,
  type PassageKind,
} from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { PASSAGE_RECORD_INCLUDE, type PassageRecord } from '../passage.types';
import type { PassageInvitationState } from '../domain/invitation';

const LIST_LIMIT = 50;

/** 全来源统一的定向冷却窗口：同向被拒后 30 天内不得再邀。 */
const DECLINE_COOLDOWN_MS = 30 * 24 * 3_600_000;

const CLOSED_STATES = [
  'ACCEPTED',
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
  'CANCELLED_BY_RESTRICTION',
] as const;

function closedWindow(now: Date, since: Date): Prisma.PassageInvitationWhereInput {
  return {
    OR: [
      { state: { in: [...CLOSED_STATES] }, respondedAt: { gte: since } },
      { state: 'PENDING', expiresAt: { gte: since, lte: now } },
    ],
  };
}

function counterpartIds(
  rows: Array<{ initiatorId: string; receiverId: string }>,
  userId: string,
): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    ids.add(row.initiatorId === userId ? row.receiverId : row.initiatorId);
  }
  return ids;
}

export interface CreateInvitationInput {
  initiatorId: string;
  receiverId: string;
  storyId: string | null;
  previousPassageId?: string | null;
  source: InvitationSource;
  kind: PassageKind;
  topic: string;
  now: Date;
  expiresAt: Date;
  pendingPairKey: string;
  /** 续程时忽略上一段共途本身，只检查是否还存在别的进行中共途。 */
  excludePassageId?: string | null;
  onExpiredInTx?: (tx: unknown, expiredIds: string[]) => Promise<void>;
  afterCreateInTx?: (tx: unknown, invitation: PassageInvitation) => Promise<void>;
}

export interface AcceptInvitationCallbacks {
  onExpiredInTx?: (tx: unknown, invitationId: string) => Promise<void>;
  /** 事务内复检封锁：受邀方已封锁发起方时隐匿为 NOT_FOUND，禁止接受。 */
  isBlockedInTx?: (initiatorId: string, receiverId: string) => Promise<boolean>;
  onAcceptedInTx?: (
    tx: unknown,
    payload: {
      invitationId: string;
      passageId: string;
      initiatorId: string;
      receiverId: string;
      now: Date;
    },
  ) => Promise<void>;
}

export interface RespondInvitationCallbacks {
  onReleasedInTx?: (tx: unknown, invitationId: string) => Promise<void>;
}

export type InvitationAcceptResult =
  | { outcome: 'APPLIED'; passage: PassageRecord }
  | { outcome: 'ALREADY_ACCEPTED'; passageId: string }
  | { outcome: 'NOT_FOUND' }
  | { outcome: 'CONFLICT'; state: PassageInvitationState }
  | { outcome: 'EXPIRED' };

export type InvitationRespondResult =
  | { outcome: 'APPLIED'; state: PassageInvitationState }
  | { outcome: 'NOOP'; state: PassageInvitationState }
  | { outcome: 'NOT_FOUND' }
  | { outcome: 'CONFLICT'; state: PassageInvitationState }
  | { outcome: 'EXPIRED' };

export type InvitationInvalidationTarget =
  | { kind: 'PAIR'; initiatorId: string; receiverId: string }
  | { kind: 'STORY'; storyId: string }
  | { kind: 'INITIATOR'; initiatorId: string };

export interface InvitationInvalidationInput {
  target: InvitationInvalidationTarget;
  state: 'CANCELLED' | 'CANCELLED_BY_RESTRICTION';
  cancelReason: 'BLOCK' | 'RESTRICTION' | 'SOURCE_REMOVED';
  now: Date;
}

/**
 * 邀请持久化与接受事务。
 *
 * 接受时先锁定邀请行，再创建共途；并发接受只会有一段共途。
 * 过期只在写路径落库，GET 只按 expires_at 过滤。
 */
@Injectable()
export class PassageInvitationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async countCreatedSince(initiatorId: string, since: Date): Promise<number> {
    return this.prisma.passageInvitation.count({
      where: { initiatorId, createdAt: { gte: since } },
    });
  }

  /** 与指定用户有待回应（PENDING 且未过期）邀请的对方 ID 集合。 */
  async listPendingCounterpartIds(userId: string, now: Date): Promise<Set<string>> {
    const rows = await this.prisma.passageInvitation.findMany({
      where: {
        state: 'PENDING',
        expiresAt: { gt: now },
        OR: [{ initiatorId: userId }, { receiverId: userId }],
      },
      select: { initiatorId: true, receiverId: true },
    });
    return counterpartIds(rows, userId);
  }

  /** 任一方向曾拒绝（DECLINED）的对方 ID 集合（永久排除）。 */
  async listDeclinedCounterpartIds(userId: string): Promise<Set<string>> {
    const rows = await this.prisma.passageInvitation.findMany({
      where: {
        state: 'DECLINED',
        OR: [{ initiatorId: userId }, { receiverId: userId }],
      },
      select: { initiatorId: true, receiverId: true },
    });
    return counterpartIds(rows, userId);
  }

  async createPending(input: CreateInvitationInput): Promise<PassageInvitation> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const expiredRows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          UPDATE "passage_invitations"
          SET "state" = 'EXPIRED',
              "responded_at" = ${input.now},
              "pending_pair_key" = NULL
          WHERE "pending_pair_key" = ${input.pendingPairKey}
            AND "state" = 'PENDING'
            AND "expires_at" <= ${input.now}
          RETURNING "id"
        `);
        if (expiredRows.length > 0 && input.onExpiredInTx) {
          await input.onExpiredInTx(
            tx,
            expiredRows.map((row) => row.id),
          );
        }

        const pending = await tx.passageInvitation.findFirst({
          where: { pendingPairKey: input.pendingPairKey },
          select: { id: true },
        });
        if (pending) {
          throw AppError.invitationAlreadyPending();
        }

        const declinedRecently = await tx.passageInvitation.findFirst({
          where: {
            initiatorId: input.initiatorId,
            receiverId: input.receiverId,
            state: 'DECLINED',
            respondedAt: { gt: new Date(input.now.getTime() - DECLINE_COOLDOWN_MS) },
          },
          select: { id: true },
        });
        if (declinedRecently) {
          throw AppError.invitationCooldown();
        }

        const openPassages = await tx.passage.count({
          where: {
            progressStatus: 'ACTIVE',
            ...(input.excludePassageId
              ? { id: { not: input.excludePassageId } }
              : {}),
            AND: [
              { participants: { some: { userId: input.initiatorId } } },
              { participants: { some: { userId: input.receiverId } } },
            ],
          },
        });
        if (openPassages > 0) {
          throw AppError.invitationStateConflict(
            '你们已经有一段正在进行的共途，先完成或结束后再开始新一程',
          );
        }

        const created = await tx.passageInvitation.create({
          data: {
            initiatorId: input.initiatorId,
            receiverId: input.receiverId,
            storyId: input.storyId,
            previousPassageId: input.previousPassageId ?? null,
            source: input.source,
            kind: input.kind,
            topic: input.topic,
            expiresAt: input.expiresAt,
            pendingPairKey: input.pendingPairKey,
          },
        });
        if (input.afterCreateInTx) {
          await input.afterCreateInTx(tx, created);
        }
        return created;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw AppError.invitationAlreadyPending();
      }
      throw error;
    }
  }

  async listPendingIncoming(
    userId: string,
    now: Date,
    hiddenInitiatorIds: string[] = [],
  ): Promise<PassageInvitation[]> {
    return this.prisma.passageInvitation.findMany({
      where: {
        receiverId: userId,
        state: 'PENDING',
        expiresAt: { gt: now },
        ...(hiddenInitiatorIds.length > 0
          ? { initiatorId: { notIn: hiddenInitiatorIds } }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT,
    });
  }

  async listPendingOutgoing(userId: string, now: Date): Promise<PassageInvitation[]> {
    return this.prisma.passageInvitation.findMany({
      where: {
        initiatorId: userId,
        state: 'PENDING',
        expiresAt: { gt: now },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT,
    });
  }

  /**
   * 最近窗口内已结束的邀请：终态按回应时间计，过期但仍留在 PENDING 的按过期时间计。
   * 只读，不写库——GET 不得把 PENDING 改成 EXPIRED。
   */
  async listClosedIncoming(
    userId: string,
    now: Date,
    since: Date,
    hiddenInitiatorIds: string[] = [],
  ): Promise<PassageInvitation[]> {
    return this.prisma.passageInvitation.findMany({
      where: {
        receiverId: userId,
        ...closedWindow(now, since),
        ...(hiddenInitiatorIds.length > 0
          ? { initiatorId: { notIn: hiddenInitiatorIds } }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT,
    });
  }

  async listClosedOutgoing(
    userId: string,
    now: Date,
    since: Date,
  ): Promise<PassageInvitation[]> {
    return this.prisma.passageInvitation.findMany({
      where: { initiatorId: userId, ...closedWindow(now, since) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT,
    });
  }

  async findForUser(id: string, userId: string): Promise<PassageInvitation | null> {
    return this.prisma.passageInvitation.findFirst({
      where: {
        id,
        OR: [{ initiatorId: userId }, { receiverId: userId }],
      },
    });
  }

  async accept(
    id: string,
    receiverId: string,
    now: Date,
    callbacks?: AcceptInvitationCallbacks,
  ): Promise<InvitationAcceptResult> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await this.lockForReceiver(tx, id, receiverId);
      if (!locked) {
        return { outcome: 'NOT_FOUND' };
      }
      const invitation = await tx.passageInvitation.findUniqueOrThrow({
        where: { id },
      });

      if (invitation.state === 'ACCEPTED') {
        if (!invitation.passageId) {
          return { outcome: 'CONFLICT', state: invitation.state };
        }
        return { outcome: 'ALREADY_ACCEPTED', passageId: invitation.passageId };
      }
      if (invitation.state !== 'PENDING') {
        return { outcome: 'CONFLICT', state: invitation.state };
      }
      if (invitation.expiresAt.getTime() <= now.getTime()) {
        await tx.passageInvitation.update({
          where: { id },
          data: {
            state: 'EXPIRED',
            respondedAt: now,
            pendingPairKey: null,
          },
        });
        await callbacks?.onExpiredInTx?.(tx, id);
        return { outcome: 'EXPIRED' };
      }
      if (
        callbacks?.isBlockedInTx &&
        (await callbacks.isBlockedInTx(invitation.initiatorId, receiverId))
      ) {
        return { outcome: 'NOT_FOUND' };
      }

      const passage = await tx.passage.create({
        data: {
          topic: invitation.topic,
          kind: invitation.kind,
          previousPassageId: invitation.previousPassageId,
          participants: {
            create: [
              { userId: invitation.initiatorId },
              { userId: invitation.receiverId },
            ],
          },
          events: {
            create: {
              actorId: receiverId,
              eventType: 'CREATED',
              metadataRedacted: {
                toStatus: 'ACTIVE',
                invitationId: invitation.id,
              },
            },
          },
        },
        include: PASSAGE_RECORD_INCLUDE,
      });

      const updated = await tx.passageInvitation.updateMany({
        where: { id, state: 'PENDING', receiverId },
        data: {
          state: 'ACCEPTED',
          passageId: passage.id,
          respondedAt: now,
          pendingPairKey: null,
        },
      });
      if (updated.count !== 1) {
        throw AppError.invitationStateConflict();
      }
      await callbacks?.onAcceptedInTx?.(tx, {
        invitationId: invitation.id,
        passageId: passage.id,
        initiatorId: invitation.initiatorId,
        receiverId: invitation.receiverId,
        now,
      });
      return { outcome: 'APPLIED', passage };
    });
  }

  async decline(
    id: string,
    receiverId: string,
    now: Date,
    callbacks?: RespondInvitationCallbacks,
  ): Promise<InvitationRespondResult> {
    return this.respond(id, receiverId, 'receiver', 'DECLINED', now, callbacks);
  }

  async cancel(
    id: string,
    initiatorId: string,
    now: Date,
    callbacks?: RespondInvitationCallbacks,
  ): Promise<InvitationRespondResult> {
    return this.respond(id, initiatorId, 'initiator', 'CANCELLED', now, callbacks);
  }

  async releaseExpiredOrEndedByIds(
    ids: string[],
    now: Date,
    releaseInTx: (tx: unknown, invitationIds: string[]) => Promise<number>,
  ): Promise<number> {
    if (ids.length === 0) {
      return 0;
    }
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; state: PassageInvitationState }>
      >(Prisma.sql`
        SELECT "id", "state"
        FROM "passage_invitations"
        WHERE "id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
          AND (
            ("state" = 'PENDING' AND "expires_at" <= ${now})
            OR "state" IN ('DECLINED', 'CANCELLED', 'EXPIRED', 'CANCELLED_BY_RESTRICTION')
          )
        FOR UPDATE SKIP LOCKED
      `);
      if (locked.length === 0) {
        return 0;
      }
      const pendingExpiredIds = locked
        .filter((row) => row.state === 'PENDING')
        .map((row) => row.id);
      if (pendingExpiredIds.length > 0) {
        await tx.passageInvitation.updateMany({
          where: { id: { in: pendingExpiredIds }, state: 'PENDING' },
          data: {
            state: 'EXPIRED',
            respondedAt: now,
            pendingPairKey: null,
          },
        });
      }
      return releaseInTx(
        tx,
        locked.map((row) => row.id),
      );
    });
  }

  /**
   * 三类异步失效（封锁 / 限制单 / 源故事失效）共用的批量作废：
   * 只触碰 PENDING 行，置终态、记录 cancel_reason 并清空 pending_pair_key 释放互斥约束。
   * 返回被作废邀请的 { id, initiatorId }，供调用方退回托管草稿并通知发起人。
   */
  async invalidatePendingInTx(
    tx: unknown,
    input: InvitationInvalidationInput,
  ): Promise<Array<{ id: string; initiatorId: string }>> {
    const client = tx as Prisma.TransactionClient;
    const condition =
      input.target.kind === 'PAIR'
        ? Prisma.sql`"initiator_id" = ${input.target.initiatorId}::uuid AND "receiver_id" = ${input.target.receiverId}::uuid`
        : input.target.kind === 'STORY'
          ? Prisma.sql`"story_id" = ${input.target.storyId}::uuid`
          : Prisma.sql`"initiator_id" = ${input.target.initiatorId}::uuid`;
    const rows = await client.$queryRaw<Array<{ id: string; initiator_id: string }>>(Prisma.sql`
      UPDATE "passage_invitations"
      SET "state" = ${input.state}::"PassageInvitationState",
          "cancel_reason" = ${input.cancelReason}::"PassageInvitationCancelReason",
          "responded_at" = ${input.now},
          "pending_pair_key" = NULL
      WHERE ${condition}
        AND "state" = 'PENDING'
      RETURNING "id", "initiator_id"
    `);
    return rows.map((row) => ({ id: row.id, initiatorId: row.initiator_id }));
  }

  /** 独立事务版本：供限制单签发等没有上游事务的调用方使用。 */
  async invalidatePending(
    input: InvitationInvalidationInput,
    releaseInTx: (tx: unknown, invitationIds: string[]) => Promise<number>,
  ): Promise<string[]> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await this.invalidatePendingInTx(tx, input);
      const ids = rows.map((row) => row.id);
      if (ids.length > 0) {
        await releaseInTx(tx, ids);
      }
      return ids;
    });
  }

  private async respond(
    id: string,
    userId: string,
    role: 'receiver' | 'initiator',
    targetState: 'DECLINED' | 'CANCELLED',
    now: Date,
    callbacks?: RespondInvitationCallbacks,
  ): Promise<InvitationRespondResult> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await this.lockForUser(tx, id, userId, role);
      if (!locked) {
        return { outcome: 'NOT_FOUND' };
      }
      const invitation = await tx.passageInvitation.findUniqueOrThrow({
        where: { id },
      });

      if (invitation.state === targetState) {
        return { outcome: 'NOOP', state: invitation.state };
      }
      if (invitation.state !== 'PENDING') {
        return { outcome: 'CONFLICT', state: invitation.state };
      }
      if (invitation.expiresAt.getTime() <= now.getTime()) {
        await tx.passageInvitation.update({
          where: { id },
          data: {
            state: 'EXPIRED',
            respondedAt: now,
            pendingPairKey: null,
          },
        });
        await callbacks?.onReleasedInTx?.(tx, id);
        return { outcome: 'EXPIRED' };
      }

      await tx.passageInvitation.update({
        where: { id },
        data: {
          state: targetState,
          respondedAt: now,
          pendingPairKey: null,
        },
      });
      await callbacks?.onReleasedInTx?.(tx, id);
      return { outcome: 'APPLIED', state: targetState };
    });
  }

  private async lockForReceiver(
    tx: Prisma.TransactionClient,
    id: string,
    receiverId: string,
  ): Promise<boolean> {
    return this.lockForUser(tx, id, receiverId, 'receiver');
  }

  private async lockForUser(
    tx: Prisma.TransactionClient,
    id: string,
    userId: string,
    role: 'receiver' | 'initiator',
  ): Promise<boolean> {
    const column = role === 'receiver' ? 'receiver_id' : 'initiator_id';
    const rows = await tx.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT "id" FROM "passage_invitations" WHERE "id" = $1::uuid AND "${column}" = $2::uuid FOR UPDATE`,
      id,
      userId,
    );
    return rows.length === 1;
  }
}

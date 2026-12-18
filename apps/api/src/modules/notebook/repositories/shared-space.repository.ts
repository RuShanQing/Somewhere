import { Injectable } from '@nestjs/common';
import type {
  SharedSpace,
  SharedSpaceInvitation,
  SharedSpaceMembership,
} from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { effectiveInvitationState } from '../domain/shared-space';
import { VolumeSealRepository } from './volume-seal.repository';

export interface AcceptResult {
  space: SharedSpace;
  memberships: SharedSpaceMembership[];
  invitation: SharedSpaceInvitation;
  /** false 表示重复接受：没有重复创建成员或重新激活书房。 */
  claimed: boolean;
}

/** 书房域唯一的数据访问点；并发占座由条件更新与唯一约束在事务内保证。 */
@Injectable()
export class SharedSpaceRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly seals: VolumeSealRepository,
  ) {}

  async createPending(input: {
    ownerId: string;
    inviteeId: string;
    now: Date;
    expiresAt: Date;
  }): Promise<{ space: SharedSpace; invitation: SharedSpaceInvitation }> {
    return this.prisma.$transaction(async (tx) => {
      const space = await tx.sharedSpace.create({
        data: {
          ownerId: input.ownerId,
          state: 'PENDING_PARTNER',
          createdAt: input.now,
        },
      });
      await tx.sharedSpaceMembership.create({
        data: {
          spaceId: space.id,
          userId: input.ownerId,
          role: 'OWNER',
          acceptedAt: input.now,
        },
      });
      const invitation = await tx.sharedSpaceInvitation.create({
        data: {
          spaceId: space.id,
          inviterId: input.ownerId,
          inviteeId: input.inviteeId,
          state: 'PENDING',
          createdAt: input.now,
          expiresAt: input.expiresAt,
        },
      });
      return { space, invitation };
    });
  }

  async findInvitationById(id: string): Promise<SharedSpaceInvitation | null> {
    return this.prisma.sharedSpaceInvitation.findUnique({ where: { id } });
  }

  async findSpaceById(id: string): Promise<SharedSpace | null> {
    return this.prisma.sharedSpace.findUnique({ where: { id } });
  }

  async findMembership(spaceId: string, userId: string): Promise<SharedSpaceMembership | null> {
    return this.prisma.sharedSpaceMembership.findUnique({
      where: { spaceId_userId: { spaceId, userId } },
    });
  }

  async listMemberships(spaceId: string): Promise<SharedSpaceMembership[]> {
    return this.prisma.sharedSpaceMembership.findMany({ where: { spaceId } });
  }

  /** 校验用户仍属哪些书房（通知跳转时仅放行本人仍所属书房）。 */
  async listMemberSpaceIds(
    userId: string,
    spaceIds: readonly string[],
  ): Promise<Set<string>> {
    if (spaceIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.sharedSpaceMembership.findMany({
      where: { userId, spaceId: { in: [...spaceIds] } },
      select: { spaceId: true },
    });
    return new Set(rows.map((row) => row.spaceId));
  }

  async listSpacesForUser(userId: string): Promise<SharedSpace[]> {
    return this.prisma.sharedSpace.findMany({
      where: { memberships: { some: { userId } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async listInvitationsForSpaces(spaceIds: string[]): Promise<SharedSpaceInvitation[]> {
    if (spaceIds.length === 0) {
      return [];
    }
    return this.prisma.sharedSpaceInvitation.findMany({
      where: { spaceId: { in: spaceIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async listInvitationsForUser(
    userId: string,
  ): Promise<{ incoming: SharedSpaceInvitation[]; outgoing: SharedSpaceInvitation[] }> {
    const [incoming, outgoing] = await Promise.all([
      this.prisma.sharedSpaceInvitation.findMany({
        where: { inviteeId: userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.sharedSpaceInvitation.findMany({
        where: { inviterId: userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);
    return { incoming, outgoing };
  }

  async countInvitationsCreatedSince(inviterId: string, since: Date): Promise<number> {
    return this.prisma.sharedSpaceInvitation.count({
      where: { inviterId, createdAt: { gte: since } },
    });
  }

  /**
   * 同一对用户不允许同时存在未过期待回应邀请或已成立的书房。
   * 自然过期的邀请不再占位（PENDING_PARTNER 空壳由未过期邀请查询表达）。
   */
  async findOpenPair(firstUserId: string, secondUserId: string, now: Date): Promise<boolean> {
    const [pending, spaces] = await Promise.all([
      this.prisma.sharedSpaceInvitation.findFirst({
        where: {
          state: 'PENDING',
          expiresAt: { gt: now },
          OR: [
            { inviterId: firstUserId, inviteeId: secondUserId },
            { inviterId: secondUserId, inviteeId: firstUserId },
          ],
        },
        select: { id: true },
      }),
      this.prisma.sharedSpace.findFirst({
        where: {
          state: { in: ['ACTIVE', 'PAUSED'] },
          OR: [
            { ownerId: firstUserId, partnerId: secondUserId },
            { ownerId: secondUserId, partnerId: firstUserId },
          ],
        },
        select: { id: true },
      }),
    ]);
    return pending !== null || spaces !== null;
  }

  /** U-16 定向候选：与 findOpenPair 同口径，批量返回已有开放书房 / 未过期待回应邀请的对方 ID。 */
  async listOpenPairCounterpartIds(userId: string, now: Date): Promise<Set<string>> {
    const [invitations, spaces] = await Promise.all([
      this.prisma.sharedSpaceInvitation.findMany({
        where: {
          state: 'PENDING',
          expiresAt: { gt: now },
          OR: [{ inviterId: userId }, { inviteeId: userId }],
        },
        select: { inviterId: true, inviteeId: true },
      }),
      this.prisma.sharedSpace.findMany({
        where: {
          state: { in: ['ACTIVE', 'PAUSED'] },
          OR: [{ ownerId: userId }, { partnerId: userId }],
        },
        select: { ownerId: true, partnerId: true },
      }),
    ]);
    const ids = new Set<string>();
    for (const invitation of invitations) {
      ids.add(invitation.inviterId === userId ? invitation.inviteeId : invitation.inviterId);
    }
    for (const space of spaces) {
      const counterpart = space.ownerId === userId ? space.partnerId : space.ownerId;
      if (counterpart !== null && counterpart !== userId) {
        ids.add(counterpart);
      }
    }
    ids.delete(userId);
    return ids;
  }

  async acceptInvitation(input: {
    invitationId: string;
    viewerId: string;
    now: Date;
  }): Promise<AcceptResult> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.sharedSpaceInvitation.findUnique({
        where: { id: input.invitationId },
      });
      if (!found || found.inviteeId !== input.viewerId) {
        throw AppError.resourceNotAccessible();
      }

      const claimed = await tx.sharedSpaceInvitation.updateMany({
        where: {
          id: input.invitationId,
          state: 'PENDING',
          expiresAt: { gt: input.now },
        },
        data: { state: 'ACCEPTED', respondedAt: input.now },
      });

      const memberships = await tx.sharedSpaceMembership.findMany({
        where: { spaceId: found.spaceId },
      });
      const space = await tx.sharedSpace.findUniqueOrThrow({
        where: { id: found.spaceId },
      });

      if (claimed.count === 0) {
        const current = await tx.sharedSpaceInvitation.findUniqueOrThrow({
          where: { id: input.invitationId },
        });
        const state = effectiveInvitationState({
          state: current.state,
          expiresAt: current.expiresAt,
          now: input.now,
        });
        if (state === 'ACCEPTED' && memberships.some((item) => item.userId === input.viewerId)) {
          return { space, memberships, invitation: current, claimed: false };
        }
        throw AppError.sharedSpaceConflict(
          state === 'EXPIRED' ? '这封邀请已经过期' : '这封邀请已经不能再被接受',
        );
      }

      await tx.sharedSpaceMembership.createMany({
        data: [
          {
            spaceId: found.spaceId,
            userId: input.viewerId,
            role: 'PARTNER',
            acceptedAt: input.now,
          },
        ],
        skipDuplicates: true,
      });
      const activated = await tx.sharedSpace.updateMany({
        where: { id: found.spaceId, state: 'PENDING_PARTNER' },
        data: { state: 'ACTIVE', partnerId: input.viewerId, acceptedAt: input.now },
      });
      if (activated.count === 0) {
        throw AppError.sharedSpaceConflict('这间书房已经有两位成员');
      }
      const updatedSpace = await tx.sharedSpace.findUniqueOrThrow({
        where: { id: found.spaceId },
      });
      const updatedMemberships = await tx.sharedSpaceMembership.findMany({
        where: { spaceId: found.spaceId },
      });
      return {
        space: updatedSpace,
        memberships: updatedMemberships,
        invitation: { ...found, state: 'ACCEPTED', respondedAt: input.now },
        claimed: true,
      };
    });
  }

  /**
   * MEM2-10 结束书房：锁 `shared_spaces` 行后把关系置为 `ENDED`。
   *
   * - 幂等：已 `ENDED` 直接返回，保留第一次写入的 `ended_at`；
   * - 不改成员行（D1=A：不引入成员级历史身份），历史只读由状态推导；
   * - 锁序固定为 `shared_spaces → annual_volumes`，与条目 / 珍藏 / 合册写入口一致。
   */
  async endSpace(input: { spaceId: string; viewerId: string; now: Date }): Promise<SharedSpace> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "shared_spaces"
        WHERE "id" = ${input.spaceId}::uuid
        FOR UPDATE
      `;
      if (rows.length === 0) {
        throw AppError.resourceNotAccessible();
      }
      const membership = await tx.sharedSpaceMembership.findUnique({
        where: { spaceId_userId: { spaceId: input.spaceId, userId: input.viewerId } },
      });
      if (!membership) {
        throw AppError.resourceNotAccessible();
      }
      const current = await tx.sharedSpace.findUniqueOrThrow({ where: { id: input.spaceId } });
      if (current.state === 'ENDED') {
        return current;
      }
      const updated = await tx.sharedSpace.updateMany({
        where: { id: input.spaceId, state: { in: ['ACTIVE', 'PAUSED'] } },
        data: { state: 'ENDED', endedAt: input.now },
      });
      if (updated.count === 0) {
        throw AppError.sharedSpaceConflict('这间书房还没有成立，请先撤回邀请');
      }
      // U-16 CLOSED_UNSEALED：结束即中止合册，同事务清除全部未合册年册的确认票。
      await this.seals.deleteUnsealedConfirmationsForSpace(input.spaceId, tx);
      return tx.sharedSpace.findUniqueOrThrow({ where: { id: input.spaceId } });
    });
  }

  async cancelInvitation(input: {
    invitationId: string;
    viewerId: string;
    now: Date;
  }): Promise<SharedSpaceInvitation> {
    const found = await this.prisma.sharedSpaceInvitation.findUnique({
      where: { id: input.invitationId },
    });
    if (!found || found.inviterId !== input.viewerId) {
      throw AppError.resourceNotAccessible();
    }
    if (found.state === 'CANCELLED') {
      return found;
    }
    if (found.state !== 'PENDING') {
      throw AppError.sharedSpaceConflict('这封邀请已经不能再被撤回');
    }
    const updated = await this.prisma.sharedSpaceInvitation.updateMany({
      where: { id: input.invitationId, state: 'PENDING' },
      data: { state: 'CANCELLED', respondedAt: input.now },
    });
    if (updated.count === 0) {
      throw AppError.sharedSpaceConflict('这封邀请的状态已经变化');
    }
    return this.prisma.sharedSpaceInvitation.findUniqueOrThrow({
      where: { id: input.invitationId },
    });
  }
}

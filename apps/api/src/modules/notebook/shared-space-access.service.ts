import { Injectable } from '@nestjs/common';
import type { SharedSpaceMembership } from '@prisma/client';
import { BlockPolicy } from '../safety/block-policy.service';
import { membershipRole, type SharedSpaceRole } from './domain/shared-space';
import { SharedSpaceRepository } from './repositories/shared-space.repository';

export interface SpaceAccessResult {
  role: SharedSpaceRole;
  memberships: SharedSpaceMembership[];
  /** U-16：封锁不再 404，而是由调用方降级为 CLOSED_UNSEALED 只读呈现。 */
  blocked: boolean;
  /** 任一方向最早封锁时间；只供服务端推导附页截止点，绝不进入响应。 */
  blockedAt: Date | null;
}

/** 书房对象级 ACL 的唯一判定点：书房与年册端点共用；非成员才返回 null。 */
@Injectable()
export class SharedSpaceAccess {
  constructor(
    private readonly spaces: SharedSpaceRepository,
    private readonly blocks: BlockPolicy,
  ) {}

  /** 每次读取重新判定；非成员（含管理员与第三人）null，由调用方统一返回 404。 */
  async read(spaceId: string, viewerId: string): Promise<SpaceAccessResult | null> {
    const memberships = await this.spaces.listMemberships(spaceId);
    const role = membershipRole(viewerId, memberships);
    if (!role) {
      return null;
    }
    const counterpart = memberships.find((item) => item.userId !== viewerId)?.userId;
    // 单次查询同时得到「是否封锁」与最早封锁时间，避免两次回表。
    const blockedAt = counterpart
      ? await this.blocks.findEarliestBlockedAt(viewerId, counterpart)
      : null;
    return { role, memberships, blocked: blockedAt !== null, blockedAt };
  }
}
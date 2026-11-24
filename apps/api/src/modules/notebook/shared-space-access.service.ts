import { Injectable } from '@nestjs/common';
import type { SharedSpaceMembership } from '@prisma/client';
import { BlockPolicy } from '../safety/block-policy.service';
import { membershipRole, type SharedSpaceRole } from './domain/shared-space';
import { SharedSpaceRepository } from './repositories/shared-space.repository';

export interface SpaceAccessResult {
  role: SharedSpaceRole;
  memberships: SharedSpaceMembership[];
}

/** 书房对象级 ACL 的唯一判定点：书房与年册端点共用，封锁优先于成员资格。 */
@Injectable()
export class SharedSpaceAccess {
  constructor(
    private readonly spaces: SharedSpaceRepository,
    private readonly blocks: BlockPolicy,
  ) {}

  /** 每次读取重新判定；非成员、已封锁一律 null，由调用方统一返回 404。 */
  async read(spaceId: string, viewerId: string): Promise<SpaceAccessResult | null> {
    const memberships = await this.spaces.listMemberships(spaceId);
    const counterpart = memberships.find((item) => item.userId !== viewerId)?.userId;
    const blocked = counterpart
      ? await this.blocks.isBlockedEitherDirection(viewerId, counterpart)
      : false;
    const role = membershipRole(viewerId, memberships, blocked);
    return role ? { role, memberships } : null;
  }
}

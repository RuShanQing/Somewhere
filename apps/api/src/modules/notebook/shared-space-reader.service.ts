import { Injectable } from '@nestjs/common';
import type { SharedSpaceRole } from './domain/shared-space';
import { SharedSpaceRepository } from './repositories/shared-space.repository';

/** notebook 对其他模块公开的最小读取入口：只回答「是否仍是书房正式成员」。 */
@Injectable()
export class SharedSpaceReader {
  constructor(private readonly spaces: SharedSpaceRepository) {}

  async readMembershipRole(
    userId: string,
    spaceId: string,
  ): Promise<SharedSpaceRole | null> {
    const membership = await this.spaces.findMembership(spaceId, userId);
    return membership?.role ?? null;
  }
}

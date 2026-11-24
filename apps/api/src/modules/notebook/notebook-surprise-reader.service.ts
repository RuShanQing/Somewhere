import { Injectable } from '@nestjs/common';
import { contentHasSurpriseRef } from '../../common/memory-content';
import { NotebookEntryRepository } from './repositories/notebook-entry.repository';
import { NotebookSurpriseRepository } from './repositories/notebook-surprise.repository';
import { SharedSpaceRepository } from './repositories/shared-space.repository';

/**
 * MediaModule 需要的附页动态事实（单向导出，不反向依赖 media）。
 *
 * 每次都重新读取：附页是否仍绑定该书页、父条目是否已撤回、引用是否还在、
 * 当前读者是否仍是书房成员。任何一项失效都让秘密媒体不可读。
 */
export interface SurpriseMediaFacts {
  id: string;
  spaceId: string;
  volumeId: string;
  entryId: string;
  authorId: string;
  recipientId: string;
  unlockAt: Date;
  revokedAt: Date | null;
  entryState: 'DRAFT' | 'PUBLISHED';
  entryWithdrawnAt: Date | null;
  refPresent: boolean;
  isMember: boolean;
  spaceState: string;
}

@Injectable()
export class NotebookSurpriseReader {
  constructor(
    private readonly surprises: NotebookSurpriseRepository,
    private readonly entries: NotebookEntryRepository,
    private readonly spaces: SharedSpaceRepository,
  ) {}

  async readForMedia(viewerId: string, surpriseId: string): Promise<SurpriseMediaFacts | null> {
    const row = await this.surprises.findAnyById(surpriseId);
    if (!row) {
      return null;
    }
    const entry = await this.entries.findEntry(row.volumeId, row.entryId);
    if (!entry) {
      return null;
    }
    const [membership, space] = await Promise.all([
      this.spaces.findMembership(row.spaceId, viewerId),
      this.spaces.findSpaceById(row.spaceId),
    ]);
    if (!space) {
      return null;
    }
    return {
      id: row.id,
      spaceId: row.spaceId,
      volumeId: row.volumeId,
      entryId: row.entryId,
      authorId: row.authorId,
      recipientId: row.recipientId,
      unlockAt: row.unlockAt,
      revokedAt: row.revokedAt,
      entryState: entry.state,
      entryWithdrawnAt: entry.withdrawnAt,
      refPresent: contentHasSurpriseRef(entry.contentJson, row.id),
      isMember: membership !== null,
      spaceState: space.state,
    };
  }
}

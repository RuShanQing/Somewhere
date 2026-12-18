import { Injectable } from '@nestjs/common';
import { Prisma, type NotebookEntry } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import type { EntryListState, NotebookEntryKind } from '../domain/notebook-entry';

export interface CreateDraftInput {
  spaceId: string;
  volumeId: string;
  authorId: string;
  kind: NotebookEntryKind;
  title: string;
  content: object;
  body: string;
  eventDate: Date | null;
  parentEntryId: string | null;
  now: Date;
}

export interface ListEntriesInput {
  volumeId: string;
  viewerId: string;
  state: EntryListState;
  query?: string;
  chapterId?: string;
}

export interface UpdateEntryInput {
  id: string;
  volumeId: string;
  authorId: string;
  expectedRevision: number;
  now: Date;
  title?: string;
  content?: object;
  body?: string;
}

export interface PublishEntryInput {
  id: string;
  volumeId: string;
  authorId: string;
  chapterId: string;
  now: Date;
  placementKey: string;
}

/** 书页域唯一的数据访问点；草稿可见性、放置顺序与版本冲突都在数据库层守死。 */
@Injectable()
export class NotebookEntryRepository {
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: Prisma.TransactionClient): Prisma.TransactionClient {
    return tx ?? (this.prisma as unknown as Prisma.TransactionClient);
  }

  async createDraft(
    input: CreateDraftInput,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookEntry> {
    return this.db(tx).notebookEntry.create({
      data: {
        spaceId: input.spaceId,
        volumeId: input.volumeId,
        authorId: input.authorId,
        kind: input.kind,
        state: 'DRAFT',
        title: input.title,
        contentJson: input.content as Prisma.InputJsonObject,
        body: input.body,
        eventDate: input.eventDate,
        parentEntryId: input.parentEntryId,
        createdAt: input.now,
        updatedAt: input.now,
      },
    });
  }

  async findEntry(
    volumeId: string,
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookEntry | null> {
    return this.db(tx).notebookEntry.findFirst({ where: { id, volumeId } });
  }

  /** 通知路由定位用：仅取已发布条目的书房与年册 ID，绝不返回草稿所属位置或正文。 */
  findEntryTargetsByIds(
    entryIds: readonly string[],
  ): Promise<Array<{ id: string; spaceId: string; volumeId: string }>> {
    if (entryIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.prisma.notebookEntry.findMany({
      where: { id: { in: [...entryIds] }, state: 'PUBLISHED' },
      select: { id: true, spaceId: true, volumeId: true },
    });
  }

  async findParentSnapshot(
    volumeId: string,
    parentId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{ volumeId: string; state: 'DRAFT' | 'PUBLISHED'; kind: NotebookEntryKind } | null> {
    const row = await this.db(tx).notebookEntry.findFirst({
      where: { id: parentId, volumeId },
      select: { volumeId: true, state: true, kind: true },
    });
    return row
      ? { volumeId: row.volumeId, state: row.state, kind: row.kind as NotebookEntryKind }
      : null;
  }

  /**
   * 另一成员从列表、搜索、统计都拿不到草稿：OR 只允许已发布行或本人所写行。
   *
   * 作者撤回后行仍是 `PUBLISHED`（访问覆盖层），因此搜索必须显式排除别人的撤回页：
   * 否则对方可以用关键词命中一段自己看不到的正文，等于用搜索泄漏内容。
   */
  async listEntries(input: ListEntriesInput): Promise<NotebookEntry[]> {
    const conditions: Prisma.NotebookEntryWhereInput[] = [
      { OR: [{ state: 'PUBLISHED' }, { authorId: input.viewerId }] },
    ];
    if (input.state !== 'ALL') {
      conditions.push({ state: input.state });
    }
    if (input.chapterId) {
      conditions.push({ chapterId: input.chapterId });
    }
    if (input.query) {
      conditions.push({ body: { contains: input.query, mode: 'insensitive' } });
      conditions.push({ OR: [{ withdrawnAt: null }, { authorId: input.viewerId }] });
    }
    return this.prisma.notebookEntry.findMany({
      where: { volumeId: input.volumeId, AND: conditions },
      orderBy: [
        { placedAt: { sort: 'asc', nulls: 'last' } },
        { placementKey: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
  }

  /** U-18 导出专用：仅查询已发布书页，从数据源头不拉取任何草稿。 */
  async listPublishedByVolume(volumeId: string): Promise<NotebookEntry[]> {
    return this.prisma.notebookEntry.findMany({
      where: { volumeId, state: 'PUBLISHED' },
      orderBy: [
        { placedAt: { sort: 'asc', nulls: 'last' } },
        { placementKey: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
  }

  /** 条件更新实现乐观锁：同 revision 的并发写入只有一次生效，其余 409。 */
  async updateEntry(
    input: UpdateEntryInput,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookEntry> {
    const data: Prisma.NotebookEntryUpdateManyMutationInput = {
      revision: { increment: 1 },
      updatedAt: input.now,
    };
    if (input.title !== undefined) {
      data.title = input.title;
    }
    if (input.content !== undefined) {
      data.contentJson = input.content as Prisma.InputJsonObject;
    }
    if (input.body !== undefined) {
      data.body = input.body;
    }
    const result = await this.db(tx).notebookEntry.updateMany({
      where: {
        id: input.id,
        volumeId: input.volumeId,
        authorId: input.authorId,
        revision: input.expectedRevision,
      },
      data,
    });
    if (result.count === 0) {
      throw AppError.notebookEntryConflict('这页已经在别处被修改，请重新读取后再试');
    }
    return this.db(tx).notebookEntry.findUniqueOrThrow({ where: { id: input.id } });
  }

  /** 发布事务：placedAt / placementKey / 归章只由服务端写入，草稿状态条件更新防重复发布。 */
  async publishEntry(
    input: PublishEntryInput,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookEntry> {
    const result = await this.db(tx).notebookEntry.updateMany({
      where: {
        id: input.id,
        volumeId: input.volumeId,
        authorId: input.authorId,
        state: 'DRAFT',
      },
      data: {
        state: 'PUBLISHED',
        chapterId: input.chapterId,
        placedAt: input.now,
        placementKey: input.placementKey,
        publishedAt: input.now,
        updatedAt: input.now,
      },
    });
    if (result.count === 0) {
      throw AppError.notebookEntryConflict('这本书页已经发布或状态已经变化');
    }
    return this.db(tx).notebookEntry.findUniqueOrThrow({ where: { id: input.id } });
  }

  async findChapterByQuarter(
    volumeId: string,
    quarter: number,
    tx?: Prisma.TransactionClient,
  ): Promise<string | null> {
    const chapter = await this.db(tx).volumeChapter.findFirst({
      where: { volumeId, quarter },
      select: { id: true },
    });
    return chapter?.id ?? null;
  }

  /** 书架与章节统计只数已发布且未被撤回的行；草稿与撤回页从不进入聚合。 */
  async countPublished(volumeId: string, chapterId?: string): Promise<number> {
    return this.prisma.notebookEntry.count({
      where: {
        volumeId,
        state: 'PUBLISHED',
        withdrawnAt: null,
        ...(chapterId ? { chapterId } : {}),
      },
    });
  }

  /**
   * 作者撤回：只对「本人 + 已发布 + 尚未撤回」的行生效，重复撤回不改写时间。
   * 行与 `state` 都保留，`revision` 递增以表明内容状态确实变过一次。
   */
  async withdrawEntry(
    input: { id: string; volumeId: string; authorId: string; now: Date },
    tx?: Prisma.TransactionClient,
  ): Promise<{ row: NotebookEntry; changed: boolean }> {
    const result = await this.db(tx).notebookEntry.updateMany({
      where: {
        id: input.id,
        volumeId: input.volumeId,
        authorId: input.authorId,
        state: 'PUBLISHED',
        withdrawnAt: null,
      },
      data: {
        withdrawnAt: input.now,
        updatedAt: input.now,
        revision: { increment: 1 },
      },
    });
    const row = await this.db(tx).notebookEntry.findUniqueOrThrow({ where: { id: input.id } });
    return { row, changed: result.count > 0 };
  }
}

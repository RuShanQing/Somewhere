import { Inject, Injectable } from '@nestjs/common';
import type { NotebookEntry, NotebookSurprise } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import {
  collectMediaIds,
  collectSurpriseIds,
  findSurpriseRefs,
  memoryContentToPlainText,
  validateMemoryContent,
} from '../../common/memory-content';
import { MediaReaderService } from '../media/media-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import {
  calendarQuarter,
  entryTitleValid,
  parentEntryAllowed,
  type EntryListState,
  type NotebookEntryKind,
} from './domain/notebook-entry';
import {
  entryViewerState,
  withdrawnEntryContent,
  type EntryViewerState,
} from './domain/entry-visibility';
import { mergePageOrder } from './domain/postcard-reference';
import type {
  CreateNotebookEntryDto,
  NotebookEntryListQueryDto,
  UpdateNotebookEntryDto,
} from './dto/notebook-entry.dto';
import type { NotebookEntryDto, NotebookEntryListDto } from './dto/notebook-entry-response.dto';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { NotebookPostcardReferenceService } from './notebook-postcard-reference.service';
import { NotebookSurpriseService } from './notebook-surprise.service';
import { NotebookEntryRepository } from './repositories/notebook-entry.repository';
import { NotebookSurpriseRepository } from './repositories/notebook-surprise.repository';
import { VolumeSealRepository } from './repositories/volume-seal.repository';
import { VolumeSealInvalidationWatcher } from './volume-seal-invalidation.service';

/**
 * 原创书页：草稿隔离、发布放置、稳定序与版本控制都由服务端决定。
 *
 * MEM2-09：所有写路径先做 ACL + 阶段 / 合册快速 gate，再在 annual_volumes 行锁内复查。
 * 这样 LOCKED / SEALED 不会与合册或并发写产生竞态，也不会漏掉珍藏写入。
 */
@Injectable()
export class NotebookEntryService {
  constructor(
    private readonly entries: NotebookEntryRepository,
    private readonly volumeAccess: NotebookVolumeAccess,
    private readonly seals: VolumeSealRepository,
    private readonly references: NotebookPostcardReferenceService,
    private readonly media: MediaReaderService,
    private readonly surprises: NotebookSurpriseRepository,
    private readonly surpriseService: NotebookSurpriseService,
    private readonly sealInvalidation: VolumeSealInvalidationWatcher,
    private readonly blocks: BlockPolicy,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  async create(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    dto: CreateNotebookEntryDto,
  ): Promise<NotebookEntryDto> {
    const { counterpartId } = await this.volumeAccess.requireWritable(spaceId, volumeId, user.id);
    const kind = dto.kind as NotebookEntryKind;
    if (!entryTitleValid(dto.title)) {
      throw AppError.validation(['title:blank']);
    }
    const validated = validateMemoryContent(dto.content);
    if (!validated.ok) {
      throw AppError.validation(validated.details);
    }
    // 附页引用必须指向已经存在的附页行；新建书页时还没有 entryId，因此不允许直接携带。
    if (collectSurpriseIds(validated.value).length > 0) {
      throw AppError.validation(['content:surpriseNotAllowed']);
    }
    const mediaIds = collectMediaIds(validated.value);
    await this.media.assertInsertable(mediaIds, user.id);
    await this.media.assertNotSurpriseMedia(mediaIds);

    const row = await this.seals.withVolumeLock(spaceId, volumeId, async (tx, volume, space) => {
      const now = this.clock.now();
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, counterpartId);
      this.volumeAccess.assertSpaceWritable(space.state, blocked);
      this.volumeAccess.assertWritable(volume, this.volumeAccess.stageOf(volume, now));
      await this.media.assertNotSurpriseMedia(mediaIds, tx);
      const parent = dto.parentEntryId
        ? await this.entries.findParentSnapshot(volumeId, dto.parentEntryId, tx)
        : null;
      if (!parentEntryAllowed({ kind, volumeId, parent })) {
        throw AppError.validation(['parentEntryId:notAllowed']);
      }
      return this.entries.createDraft(
        {
          spaceId,
          volumeId,
          authorId: user.id,
          kind,
          title: dto.title.trim(),
          content: validated.value,
          body: memoryContentToPlainText(validated.value),
          eventDate: dto.eventDate ? new Date(dto.eventDate) : null,
          parentEntryId: dto.parentEntryId ?? null,
          now,
        },
        tx,
      );
    });
    await this.media.syncEntryContexts(mediaIds, user.id, row.id, spaceId, false);
    return this.toDto(row, user.id, null);
  }

  async list(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    query: NotebookEntryListQueryDto,
  ): Promise<NotebookEntryListDto> {
    // counterpartId 只来自服务端已通过的书房 ACL；下面用于复查珍藏引用的「本册双方」。
    const ctx = await this.volumeAccess.require(spaceId, volumeId, user.id);
    const { counterpartId } = ctx;
    const now = this.clock.now();
    const { lifecycleState, cutoffAt } = this.volumeAccess.closureOf(
      ctx.volume,
      ctx.space,
      ctx.access.blockedAt,
      now,
    );
    // FROZEN_UNSEALED / CLOSED_UNSEALED：未发布草稿随书册一起失效，作者也不再可见。
    const draftsClosed =
      lifecycleState === 'FROZEN_UNSEALED' || lifecycleState === 'CLOSED_UNSEALED';
    const state = (query.state ?? 'ALL') as EntryListState;
    if (draftsClosed && state === 'DRAFT') {
      return { items: [], postcardReferences: [], pageOrder: [] };
    }
    const search = query.query?.trim();
    const rows = (
      await this.entries.listEntries({
        volumeId,
        viewerId: user.id,
        state,
        query: search,
        chapterId: query.chapterId,
      })
    ).filter((row) => !draftsClosed || row.state !== 'DRAFT');
    // 珍藏引用只出现在阅读流里：搜索只命中条目正文，草稿视图也不包含引用。
    const includeReferences = !search && (state === 'ALL' || state === 'PUBLISHED');
    const postcardReferences = includeReferences
      ? await this.references.listResolved(volumeId, user.id, counterpartId, now, query.chapterId)
      : [];
    const pageOrder = mergePageOrder([
      ...rows
        .filter((row) => row.state === 'PUBLISHED' && row.placedAt !== null && row.placementKey !== null)
        .map((row) => ({
          kind: 'ENTRY' as const,
          id: row.id,
          placedAt: row.placedAt as Date,
          placementKey: row.placementKey as string,
        })),
      ...postcardReferences.map((reference) => ({
        kind: 'POSTCARD_REF' as const,
        id: reference.id,
        placedAt: new Date(reference.placedAt),
        placementKey: reference.placementKey,
      })),
    ]);
    const surpriseRows = await this.surprises.listActiveByEntryIds(
      volumeId,
      rows.map((row) => row.id),
    );
    const surpriseByEntry = new Map(surpriseRows.map((row) => [row.entryId, row]));
    return {
      items: rows.map((row) =>
        this.toDto(row, user.id, surpriseByEntry.get(row.id) ?? null, cutoffAt),
      ),
      postcardReferences,
      pageOrder,
    };
  }

  async get(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    entryId: string,
  ): Promise<NotebookEntryDto> {
    const ctx = await this.volumeAccess.require(spaceId, volumeId, user.id);
    const { lifecycleState, cutoffAt } = this.volumeAccess.closureOf(
      ctx.volume,
      ctx.space,
      ctx.access.blockedAt,
      this.clock.now(),
    );
    const row = await this.readVisible(volumeId, entryId, user.id);
    if (
      row.state === 'DRAFT' &&
      (lifecycleState === 'FROZEN_UNSEALED' || lifecycleState === 'CLOSED_UNSEALED')
    ) {
      throw AppError.resourceNotAccessible();
    }
    const surprise = await this.surprises.findActiveByEntry(volumeId, entryId);
    return this.toDto(row, user.id, surprise, cutoffAt);
  }

  /**
   * MEM2-10 作者撤回。
   *
   * - 只有作者本人、已发布的页可以撤回；他人作品与不存在一律 404，自己的草稿返回 409；
   * - 不受 `LOCKED` / `SEALED` / `ENDED` 限制：撤回是访问覆盖层，不是内容写入；
   * - 不清除 `sealedAt`，也不改写已存的 `sealed_manifest_hash`；
   * - 书页行与媒体上下文在同一个事务里收窄，不留「正文已撤回、媒体仍开放」的中间态；
   * - 重复撤回幂等，保留第一次的 `withdrawnAt`。
   */
  async withdraw(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    entryId: string,
  ): Promise<NotebookEntryDto> {
    // 撤回是作者对自己作品的隐私处置：不看阶段、不看合册，也不因对方封锁而失效。
    // 因此这里不走 requireWritable，只要求「书房存在 + 年册属于该书房 +
    // 读者仍是成员 + 是这一页的作者」。这比普通读取更窄，不扩大任何读取面。
    const { row, watch, volume, space, counterpartId } = await this.seals.withVolumeLock(
      spaceId,
      volumeId,
      async (tx, volume, space) => {
        const memberships = await this.seals.listMemberships(spaceId, tx);
        if (!memberships.some((item) => item.userId === user.id)) {
          throw AppError.resourceNotAccessible();
        }
        const counterpartId = memberships.find((item) => item.userId !== user.id)?.userId ?? null;
        const existing = await this.entries.findEntry(volumeId, entryId, tx);
        if (!existing || existing.authorId !== user.id) {
          throw AppError.resourceNotAccessible();
        }
        if (existing.state !== 'PUBLISHED') {
          throw AppError.notebookEntryConflict('草稿还没有发布，不需要撤回');
        }
        const now = this.clock.now();
        const snapshot = await this.sealInvalidation.watchInTx(tx, volume);
        const result = await this.entries.withdrawEntry(
          { id: entryId, volumeId, authorId: user.id, now },
          tx,
        );
        // 同一事务内撤销媒体上下文：对方不能再通过 entryId 取到字节或票据。
        await this.media.revokeEntryContexts(entryId, user.id, tx);
        // 附页行保留给作者预览，但秘密媒体上下文必须随撤回一起失效。
        await this.surpriseService.revokeMediaForEntryInTx(tx, entryId, user.id);
        return { row: result.row, watch: snapshot, volume, space, counterpartId };
      },
    );
    await this.sealInvalidation.notifyIfChanged(watch);

    const surprise = await this.surprises.findActiveByEntry(volumeId, entryId);
    // 截止点复用锁内已读的书房 / 年册 / 对方 ID，只补一次封锁时间查询。
    const blockedAt = counterpartId
      ? await this.blocks.findEarliestBlockedAt(user.id, counterpartId)
      : null;
    const { cutoffAt } = this.volumeAccess.closureOf(volume, space, blockedAt, this.clock.now());
    return this.toDto(row, user.id, surprise, cutoffAt);
  }

  async update(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    entryId: string,
    dto: UpdateNotebookEntryDto,
  ): Promise<NotebookEntryDto> {
    const { counterpartId } = await this.volumeAccess.requireWritable(spaceId, volumeId, user.id);
    const patch: { title?: string; content?: object; body?: string } = {};
    let mediaIds: string[] | null = null;
    let contentRefs: ReturnType<typeof findSurpriseRefs> | null = null;
    if (dto.title !== undefined) {
      if (!entryTitleValid(dto.title)) {
        throw AppError.validation(['title:blank']);
      }
      patch.title = dto.title.trim();
    }
    if (dto.content !== undefined) {
      const validated = validateMemoryContent(dto.content);
      if (!validated.ok) {
        throw AppError.validation(validated.details);
      }
      contentRefs = findSurpriseRefs(validated.value);
      mediaIds = collectMediaIds(validated.value);
      await this.media.assertInsertable(mediaIds, user.id);
      await this.media.assertNotSurpriseMedia(mediaIds);
      patch.content = validated.value;
      patch.body = memoryContentToPlainText(validated.value);
    }

    const row = await this.seals.withVolumeLock(spaceId, volumeId, async (tx, volume, space) => {
      const now = this.clock.now();
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, counterpartId);
      this.volumeAccess.assertSpaceWritable(space.state, blocked);
      this.volumeAccess.assertWritable(volume, this.volumeAccess.stageOf(volume, now));
      const own = await this.readOwn(volumeId, entryId, user.id, tx);
      if (own.withdrawnAt !== null) {
        throw AppError.notebookEntryWithdrawn();
      }
      // 绑定 / 移除附页引用与书页更新在同一事务：移除时撤销秘密上下文，到期后拒绝移除。
      const boundSurprise =
        contentRefs !== null
          ? await this.surpriseService.bindRefsInTx(tx, {
              volumeId,
              entryId,
              authorId: user.id,
              refs: contentRefs,
              now,
            })
          : await this.surprises.findActiveByEntry(volumeId, entryId, tx);
      if (mediaIds !== null) {
        await this.media.assertNotSurpriseMedia(mediaIds, tx);
      }
      const snapshot = await this.sealInvalidation.watchInTx(tx, volume);
      const updated = await this.entries.updateEntry(
        {
          id: entryId,
          volumeId,
          authorId: user.id,
          expectedRevision: dto.expectedRevision,
          now,
          ...patch,
        },
        tx,
      );
      return { updated, boundSurprise, watch: snapshot };
    });
    await this.sealInvalidation.notifyIfChanged(row.watch);
    if (mediaIds !== null) {
      // 移除卡片立即撤销上下文；已发布书页编辑后仍保持已发布。
      await this.media.syncEntryContexts(
        mediaIds,
        user.id,
        entryId,
        spaceId,
        row.updated.state === 'PUBLISHED',
      );
    }
    return this.toDto(row.updated, user.id, row.boundSurprise);
  }

  async publish(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    entryId: string,
  ): Promise<NotebookEntryDto> {
    const { counterpartId } = await this.volumeAccess.requireWritable(spaceId, volumeId, user.id);
    const { row, watch } = await this.seals.withVolumeLock(spaceId, volumeId, async (tx, volume, space) => {
      const now = this.clock.now();
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, counterpartId);
      this.volumeAccess.assertSpaceWritable(space.state, blocked);
      this.volumeAccess.assertWritable(volume, this.volumeAccess.stageOf(volume, now));
      const own = await this.readOwn(volumeId, entryId, user.id, tx);
      if (own.withdrawnAt !== null) {
        throw AppError.notebookEntryWithdrawn();
      }
      const chapterId = await this.entries.findChapterByQuarter(volumeId, calendarQuarter(now), tx);
      if (!chapterId) {
        throw AppError.resourceNotAccessible();
      }
      const snapshot = await this.sealInvalidation.watchInTx(tx, volume);
      const published = await this.entries.publishEntry(
        {
          id: entryId,
          volumeId,
          authorId: user.id,
          chapterId,
          now,
          placementKey: randomUUID(),
        },
        tx,
      );
      return { row: published, watch: snapshot };
    });
    await this.sealInvalidation.notifyIfChanged(watch);
    await this.media.publishEntryContexts(entryId, user.id);
    const surprise = await this.surprises.findActiveByEntry(volumeId, entryId);
    return this.toDto(row, user.id, surprise);
  }

  private async readVisible(
    volumeId: string,
    entryId: string,
    viewerId: string,
  ): Promise<NotebookEntry> {
    const row = await this.entries.findEntry(volumeId, entryId);
    if (!row) {
      throw AppError.resourceNotAccessible();
    }
    const view = this.viewOf(row, viewerId);
    // 他人草稿与「对方已撤回」的页统一 404：详情不提供占位，占位只出现在阅读流。
    if (view === 'HIDDEN' || view === 'WITHDRAWN_OTHER') {
      throw AppError.resourceNotAccessible();
    }
    return row;
  }

  private viewOf(row: NotebookEntry, viewerId: string): EntryViewerState {
    return entryViewerState({
      state: row.state,
      authorId: row.authorId,
      viewerId,
      withdrawnAt: row.withdrawnAt,
    });
  }

  private async readOwn(
    volumeId: string,
    entryId: string,
    viewerId: string,
    tx?: Parameters<NotebookEntryRepository['findEntry']>[2],
  ): Promise<NotebookEntry> {
    const row = await this.entries.findEntry(volumeId, entryId, tx);
    if (!row || row.authorId !== viewerId) {
      throw AppError.resourceNotAccessible();
    }
    return row;
  }

  /**
   * 撤回占位不弱化既有必填字段：对方的 `title` / `body` 是空串、`content` 是空文档，
   * 由 `withdrawn` 区分「撤回」与「确实很短的正文」。作者本人拿到完整原文。
   * 位置、章节与 `placedAt` 保留，因为它们是这本书的共享结构（`pageOrder` 已公开顺序）。
   */
  private toDto(
    row: NotebookEntry,
    viewerId: string,
    surprise: NotebookSurprise | null,
    cutoffAt: Date | null = null,
  ): NotebookEntryDto {
    const view = this.viewOf(row, viewerId);
    const placeholder = view === 'WITHDRAWN_OTHER';
    return {
      id: row.id,
      spaceId: row.spaceId,
      volumeId: row.volumeId,
      chapterId: row.chapterId,
      kind: row.kind,
      state: row.state,
      title: placeholder ? '' : row.title,
      content: placeholder
        ? withdrawnEntryContent()
        : (row.contentJson as Record<string, unknown>),
      body: placeholder ? '' : row.body,
      eventDate: placeholder ? null : (row.eventDate?.toISOString() ?? null),
      parentEntryId: row.parentEntryId,
      revision: row.revision,
      isMine: row.authorId === viewerId,
      placedAt: row.placedAt?.toISOString() ?? null,
      placementKey: row.placementKey,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      publishedAt: row.publishedAt?.toISOString() ?? null,
      withdrawn: row.state === 'PUBLISHED' && row.withdrawnAt !== null,
      withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
      // 占位页不暴露附页存在性；摘要只含 id / unlocked / 有授权的解锁时间。
      surprise: placeholder
        ? null
        : this.surpriseService.summarize(
            row.contentJson,
            surprise,
            viewerId,
            this.clock.now(),
            cutoffAt,
          ),
    };
  }
}

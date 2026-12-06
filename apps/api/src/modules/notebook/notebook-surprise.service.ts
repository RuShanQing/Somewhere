import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type NotebookSurprise } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import {
  collectMediaIds,
  collectMediaIdsFromContent,
  collectSurpriseIds,
  findSurpriseRefs,
  validateMemoryContent,
  type MemoryContentDoc,
  type SurpriseRef,
} from '../../common/memory-content';
import { MediaReaderService } from '../media/media-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import { surpriseMutationBlock, surpriseViewerState } from './domain/surprise';
import {
  formatLocalInZone,
  isSurpriseUnlocked,
  resolveUnlockAt,
} from './domain/surprise-time';
import type {
  CreateNotebookSurpriseDto,
  UpdateNotebookSurpriseDto,
} from './dto/notebook-surprise.dto';
import type { NotebookSurpriseDto } from './dto/notebook-surprise.dto';
import type { NotebookSurpriseSummaryDto } from './dto/notebook-entry-response.dto';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { NotebookEntryRepository } from './repositories/notebook-entry.repository';
import { NotebookSurpriseRepository } from './repositories/notebook-surprise.repository';
import { VolumeSealRepository } from './repositories/volume-seal.repository';

interface ValidatedPayload {
  doc: MemoryContentDoc;
  mediaIds: string[];
}

const DEFAULT_STYLE = 'ENVELOPE';
const DEFAULT_LABEL = '一份留给未来的心意';
const DEFAULT_SHOW_UNLOCK_DATE = false;

/**
 * MEM2-11 隐藏附页：作者预览、接收人到期读取、载荷 / 解锁计划修改与逻辑撤销。
 *
 * 所有写路径复用 `shared_spaces → annual_volumes` 锁序，并在锁内复查空间状态、
 * 成员、封锁、父条目作者、年册阶段、sealedAt 与附页版本。
 * 到期后（`unlockAt <= now`）载荷 / 媒体 / 接收人 / 解锁计划全部冻结。
 */
@Injectable()
export class NotebookSurpriseService {
  constructor(
    private readonly surprises: NotebookSurpriseRepository,
    private readonly entries: NotebookEntryRepository,
    private readonly media: MediaReaderService,
    private readonly volumeAccess: NotebookVolumeAccess,
    private readonly locks: VolumeSealRepository,
    private readonly blocks: BlockPolicy,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  async create(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    entryId: string,
    dto: CreateNotebookSurpriseDto,
  ): Promise<NotebookSurpriseDto> {
    await this.volumeAccess.requireWritable(spaceId, volumeId, user.id);
    const payload = this.validatePayload(dto.content);
    const now = this.clock.now();
    const unlockAt = this.resolveSchedule(dto.localDateTime, dto.timezone, now);

    const row = await this.locks.withVolumeLock(spaceId, volumeId, async (tx, volume, space) => {
      const memberships = await this.locks.listMemberships(spaceId, tx);
      const recipientId = memberships.find((item) => item.userId !== user.id)?.userId;
      if (!recipientId) {
        throw AppError.resourceNotAccessible();
      }
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, recipientId);
      this.volumeAccess.assertSpaceWritable(space.state, blocked);
      this.volumeAccess.assertWritable(volume, this.volumeAccess.stageOf(volume, now));
      const entry = await this.entries.findEntry(volumeId, entryId, tx);
      if (!entry || entry.authorId !== user.id || entry.withdrawnAt !== null) {
        throw AppError.resourceNotAccessible();
      }
      const existing = await this.surprises.findActiveByEntry(volumeId, entryId, tx);
      if (existing) {
        throw AppError.notebookSurpriseConflict('这一页已经有一个隐藏附页');
      }
      await this.media.assertInsertable(payload.mediaIds, user.id, tx);
      await this.media.assertNotEntryMedia(payload.mediaIds, tx);
      const created = await this.surprises.create(
        {
          spaceId,
          volumeId,
          entryId,
          authorId: user.id,
          recipientId,
          unlockAt,
          timezone: dto.timezone,
          payload: payload.doc,
          now,
        },
        tx,
      );
      await this.media.syncSurpriseContexts(
        payload.mediaIds,
        user.id,
        created.id,
        spaceId,
        unlockAt,
        recipientId,
        tx,
      );
      return created;
    });

    return this.toDto(row, this.defaultRef(row.id), 'AUTHOR');
  }

  async update(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    surpriseId: string,
    dto: UpdateNotebookSurpriseDto,
  ): Promise<NotebookSurpriseDto> {
    const { counterpartId } = await this.volumeAccess.requireWritable(spaceId, volumeId, user.id);
    if ((dto.localDateTime === undefined) !== (dto.timezone === undefined)) {
      throw AppError.validation(['localDateTime:timezoneRequired']);
    }
    if (
      dto.content === undefined &&
      dto.localDateTime === undefined
    ) {
      throw AppError.validation(['update:empty']);
    }
    const payload = dto.content !== undefined ? this.validatePayload(dto.content) : null;
    const now = this.clock.now();

    const updated = await this.locks.withVolumeLock(spaceId, volumeId, async (tx, volume, space) => {
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, counterpartId);
      this.volumeAccess.assertSpaceWritable(space.state, blocked);
      this.volumeAccess.assertWritable(volume, this.volumeAccess.stageOf(volume, now));
      const row = await this.surprises.findById(volumeId, surpriseId, tx);
      if (!row || row.authorId !== user.id) {
        throw AppError.resourceNotAccessible();
      }
      const entry = await this.entries.findEntry(volumeId, row.entryId, tx);
      if (!entry) {
        throw AppError.resourceNotAccessible();
      }
      const block = surpriseMutationBlock({
        viewerId: user.id,
        authorId: row.authorId,
        revokedAt: row.revokedAt,
        entryWithdrawnAt: entry.withdrawnAt,
        unlockAt: row.unlockAt,
        now,
      });
      if (block === 'unlocked') {
        throw AppError.notebookSurpriseFrozen();
      }
      if (block !== null) {
        throw AppError.resourceNotAccessible();
      }

      const unlockAt =
        dto.localDateTime !== undefined && dto.timezone !== undefined
          ? this.resolveSchedule(dto.localDateTime, dto.timezone, now)
          : undefined;
      if (payload !== null) {
        await this.media.assertInsertable(payload.mediaIds, user.id, tx);
        await this.media.assertNotEntryMedia(payload.mediaIds, tx);
      }

      const next = await this.surprises.update(
        {
          id: row.id,
          volumeId,
          entryId: row.entryId,
          authorId: user.id,
          expectedVersion: dto.expectedVersion,
          now,
          ...(payload !== null ? { payload: payload.doc } : {}),
          ...(unlockAt !== undefined ? { unlockAt } : {}),
          ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
        },
        tx,
      );

      // 载荷或解锁计划变化都要重建秘密媒体上下文（同一事务，且仍绑定原接收人）。
      if (payload !== null || unlockAt !== undefined) {
        const mediaIds =
          payload !== null
            ? payload.mediaIds
            : collectMediaIdsFromContent(next.payloadJson);
        await this.media.syncSurpriseContexts(
          mediaIds,
          user.id,
          next.id,
          spaceId,
          next.unlockAt,
          next.recipientId,
          tx,
        );
      }
      return next;
    });

    const entry = await this.entries.findEntry(volumeId, updated.entryId);
    const ref = entry ? this.refFor(entry.contentJson, updated.id) : null;
    return this.toDto(updated, ref ?? this.defaultRef(updated.id), 'AUTHOR');
  }

  /** 作者预览或接收人到期读取；未解锁 / 已撤销 / 引用已移除 / 终态截止后统一 404。 */
  async get(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    surpriseId: string,
  ): Promise<NotebookSurpriseDto> {
    const ctx = await this.volumeAccess.require(spaceId, volumeId, user.id);
    const row = await this.surprises.findById(volumeId, surpriseId);
    if (!row) {
      throw AppError.resourceNotAccessible();
    }
    // FROZEN_UNSEALED / CLOSED_UNSEALED：截止点之后才解锁的附页随书册一起失效。
    const { cutoffAt } = this.volumeAccess.closureOf(
      ctx.volume,
      ctx.space,
      ctx.access.blockedAt,
      this.clock.now(),
    );
    if (cutoffAt !== null && row.unlockAt.getTime() > cutoffAt.getTime()) {
      throw AppError.resourceNotAccessible();
    }
    const entry = await this.entries.findEntry(volumeId, row.entryId);
    if (!entry) {
      throw AppError.resourceNotAccessible();
    }
    const ref = this.refFor(entry.contentJson, row.id);
    if (!ref) {
      throw AppError.resourceNotAccessible();
    }
    const state = surpriseViewerState({
      viewerId: user.id,
      authorId: row.authorId,
      recipientId: row.recipientId,
      unlockAt: row.unlockAt,
      now: this.clock.now(),
      revokedAt: row.revokedAt,
      entryState: entry.state,
      entryWithdrawnAt: entry.withdrawnAt,
      refPresent: true,
      isMember: true,
      blocked: false,
    });
    if (state !== 'AUTHOR' && state !== 'UNLOCKED') {
      throw AppError.resourceNotAccessible();
    }
    return this.toDto(row, ref, state);
  }

  /**
   * 书页更新事务内绑定 / 移除引用。
   * 移除时在同一事务里逻辑撤销附页并撤销秘密媒体上下文；到期后移除返回 409。
   */
  async bindRefsInTx(
    tx: Prisma.TransactionClient,
    input: {
      volumeId: string;
      entryId: string;
      authorId: string;
      refs: readonly SurpriseRef[];
      now: Date;
    },
  ): Promise<NotebookSurprise | null> {
    if (input.refs.length > 1) {
      throw AppError.validation(['content:tooManySurprises']);
    }
    const active = await this.surprises.findActiveByEntry(input.volumeId, input.entryId, tx);
    if (input.refs.length === 0) {
      if (!active) {
        return null;
      }
      const block = surpriseMutationBlock({
        viewerId: input.authorId,
        authorId: active.authorId,
        revokedAt: active.revokedAt,
        entryWithdrawnAt: null,
        unlockAt: active.unlockAt,
        now: input.now,
      });
      if (block === 'unlocked') {
        throw AppError.notebookSurpriseFrozen();
      }
      if (block !== null) {
        throw AppError.resourceNotAccessible();
      }
      await this.surprises.revoke(
        {
          id: active.id,
          volumeId: input.volumeId,
          entryId: input.entryId,
          authorId: input.authorId,
          now: input.now,
        },
        tx,
      );
      await this.revokeMediaForEntryInTx(tx, input.entryId, input.authorId);
      return null;
    }

    const target = input.refs[0] as SurpriseRef;
    if (active && active.id !== target.surpriseId) {
      throw AppError.notebookSurpriseConflict('这一页已经绑定另一个隐藏附页');
    }
    const row = active?.id === target.surpriseId
      ? active
      : await this.surprises.findById(input.volumeId, target.surpriseId, tx);
    if (
      !row ||
      row.entryId !== input.entryId ||
      row.authorId !== input.authorId ||
      row.revokedAt !== null
    ) {
      throw AppError.resourceNotAccessible();
    }
    return row;
  }

  /** 父条目撤回：保留附页行供作者预览，但撤销秘密媒体上下文，对方立即失效。 */
  async revokeMediaForEntryInTx(
    tx: Prisma.TransactionClient,
    entryId: string,
    authorId: string,
  ): Promise<void> {
    const rows = await this.surprises.listIdsByEntry(entryId, tx);
    await this.media.revokeSurpriseContexts(
      rows.map((row) => row.id),
      authorId,
      tx,
    );
  }

  /** 条目 DTO 的摘要：只暴露 id / unlocked / 有授权的解锁时间，永不暴露载荷。 */
  summarize(
    content: unknown,
    surprise: NotebookSurprise | null,
    viewerId: string,
    now: Date,
    cutoffAt: Date | null = null,
  ): NotebookSurpriseSummaryDto | null {
    if (!surprise || surprise.revokedAt !== null) {
      return null;
    }
    // 终态截止点之后才解锁的附页已随书册失效，摘要不再暴露其存在性。
    if (cutoffAt !== null && surprise.unlockAt.getTime() > cutoffAt.getTime()) {
      return null;
    }
    const ref = findSurpriseRefs(content).find((item) => item.surpriseId === surprise.id);
    if (!ref) {
      return null;
    }
    const canShowDate = viewerId === surprise.authorId || ref.showUnlockDate === true;
    return {
      id: surprise.id,
      unlocked: isSurpriseUnlocked(surprise.unlockAt, now),
      unlockAt: canShowDate ? surprise.unlockAt.toISOString() : null,
    };
  }

  private validatePayload(raw: Record<string, unknown>): ValidatedPayload {
    const validated = validateMemoryContent(raw);
    if (!validated.ok) {
      throw AppError.validation(validated.details);
    }
    if (collectSurpriseIds(validated.value).length > 0) {
      throw AppError.validation(['content:surpriseNotAllowed']);
    }
    return { doc: validated.value, mediaIds: collectMediaIds(validated.value) };
  }

  private resolveSchedule(localDateTime: string, timeZone: string, now: Date): Date {
    const resolved = resolveUnlockAt({ localDateTime, timeZone, now });
    if (!resolved.ok) {
      throw AppError.validation([`unlockAt:${resolved.reason}`]);
    }
    return resolved.unlockAt;
  }

  private refFor(content: unknown, surpriseId: string): SurpriseRef | null {
    return findSurpriseRefs(content).find((ref) => ref.surpriseId === surpriseId) ?? null;
  }

  private defaultRef(surpriseId: string): SurpriseRef {
    return {
      surpriseId,
      style: DEFAULT_STYLE,
      genericLabel: DEFAULT_LABEL,
      showUnlockDate: DEFAULT_SHOW_UNLOCK_DATE,
    };
  }

  private toDto(
    row: NotebookSurprise,
    ref: SurpriseRef,
    state: 'AUTHOR' | 'UNLOCKED',
  ): NotebookSurpriseDto {
    const canShowSchedule = state === 'AUTHOR' || ref.showUnlockDate === true;
    return {
      id: row.id,
      spaceId: row.spaceId,
      volumeId: row.volumeId,
      entryId: row.entryId,
      state,
      timezone: state === 'AUTHOR' ? row.timezone : null,
      localDateTime: canShowSchedule
        ? formatLocalInZone(row.unlockAt, row.timezone)
        : null,
      style: ref.style ?? DEFAULT_STYLE,
      genericLabel: ref.genericLabel ?? DEFAULT_LABEL,
      showUnlockDate: ref.showUnlockDate ?? false,
      unlockAt:
        state === 'AUTHOR' || ref.showUnlockDate === true
          ? row.unlockAt.toISOString()
          : null,
      payload: row.payloadJson as Record<string, unknown>,
      version: row.payloadVersion,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type { SharedSpace, VolumeChapter } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { BlockPolicy } from '../safety/block-policy.service';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import {
  annualVolumeLifecycleState,
  annualVolumeStage,
  CALENDAR_QUARTERS,
  normalizeSingleLineTitle,
  normalizeVolumeEpigraph,
  resolveChapterTitle,
  resolveVolumeTitle,
  VOLUME_CHAPTER_TITLE_MAX,
  VOLUME_COVER_TITLE_MAX,
  volumeYear,
  type AnnualVolumeStage,
} from './domain/annual-volume';
import type { UpdateAnnualVolumeBindingDto } from './dto/annual-volume-binding.dto';
import type {
  AnnualVolumeDetailDto,
  AnnualVolumeDto,
  NotebookChapterDto,
  NotebookShelfDto,
} from './dto/annual-volume-response.dto';
import { AnnualVolumeRepository, type VolumeRow } from './repositories/annual-volume.repository';
import { NotebookEntryRepository } from './repositories/notebook-entry.repository';
import { SharedSpaceRepository } from './repositories/shared-space.repository';
import { VolumeSealRepository } from './repositories/volume-seal.repository';
import { SharedSpaceAccess, type SpaceAccessResult } from './shared-space-access.service';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { VolumeSealInvalidationWatcher } from './volume-seal-invalidation.service';
import { VolumeSealService } from './volume-seal.service';

/** 书架与章节框架：阶段只由服务端时钟派生，权限每次读取重新判定。 */
@Injectable()
export class AnnualVolumeService {
  constructor(
    private readonly volumes: AnnualVolumeRepository,
    private readonly entries: NotebookEntryRepository,
    private readonly spaces: SharedSpaceRepository,
    private readonly access: SharedSpaceAccess,
    private readonly seals: VolumeSealService,
    private readonly volumeAccess: NotebookVolumeAccess,
    private readonly locks: VolumeSealRepository,
    private readonly sealInvalidation: VolumeSealInvalidationWatcher,
    private readonly blocks: BlockPolicy,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async shelf(user: AuthenticatedUser, spaceId: string): Promise<NotebookShelfDto> {
    const { space, access } = await this.requireAccess(spaceId, user.id);
    const now = this.clock.now();
    const spaceClosed = space.state === 'ENDED' || access.blocked;
    const rows = await this.volumes.listVolumes(spaceId);
    return {
      spaceId,
      currentYear: volumeYear(now),
      items: await Promise.all(rows.map((row) => this.toVolumeDto(row, now, spaceClosed))),
    };
  }

  /**
   * 开启今年：与结束书房、内容写共用同一把 `shared_spaces` 行锁，
   * 避免「结束已提交后又建出一本新年册」。锁内重新判断书房状态与封锁。
   */
  async create(user: AuthenticatedUser, spaceId: string): Promise<AnnualVolumeDto> {
    const { access } = await this.volumeAccess.requireSpaceWritable(spaceId, user.id);
    const counterpartId = access.memberships.find(
      (membership) => membership.userId !== user.id,
    )?.userId;
    const now = this.clock.now();
    const volume = await this.locks.withSpaceLock(spaceId, async (tx, space) => {
      const blocked = counterpartId
        ? await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, counterpartId)
        : false;
      this.volumeAccess.assertSpaceWritable(space.state, blocked);
      return this.volumes.createVolume({ spaceId, year: volumeYear(now), now }, tx);
    });
    return this.toVolumeDto(
      { volume, chapterCount: CALENDAR_QUARTERS.length },
      now,
      false,
    );
  }

  async detail(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
  ): Promise<AnnualVolumeDetailDto> {
    const { space, access } = await this.requireAccess(spaceId, user.id);
    const counterpartId = access.memberships.find(
      (membership) => membership.userId !== user.id,
    )?.userId;
    if (!counterpartId) {
      throw AppError.resourceNotAccessible();
    }
    const now = this.clock.now();
    const row = await this.volumes.findVolume(spaceId, volumeId);
    if (!row) {
      throw AppError.resourceNotAccessible();
    }
    const chapters = await this.volumes.listChapters(volumeId);
    const stage = this.stageOf(row.volume.year, now);
    const spaceClosed = space.state === 'ENDED' || access.blocked;
    const seal = await this.seals.describe({
      volume: row.volume,
      space,
      viewerId: user.id,
      counterpartId,
      spaceClosed,
      blockedAt: access.blockedAt,
    });
    return {
      ...(await this.toVolumeDto(row, now, spaceClosed)),
      chapters: await Promise.all(
        chapters.map(async (chapter) =>
          this.toChapterDto(
            chapter,
            stage,
            await this.entries.countPublished(volumeId, chapter.id),
          ),
        ),
      ),
      seal,
    };
  }

  async chapter(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    chapterId: string,
  ): Promise<NotebookChapterDto> {
    await this.requireAccess(spaceId, user.id);
    const now = this.clock.now();
    const row = await this.volumes.findVolume(spaceId, volumeId);
    if (!row) {
      throw AppError.resourceNotAccessible();
    }
    const chapter = await this.volumes.findChapter(volumeId, chapterId);
    if (!chapter) {
      throw AppError.resourceNotAccessible();
    }
    return this.toChapterDto(
      chapter,
      this.stageOf(row.volume.year, now),
      await this.entries.countPublished(volumeId, chapterId),
    );
  }

  /**
   * O-06：开放期 / 整理期装帧定制（封面预设 / 书名 / 题词 / 章名）。
   *
   * - 任一书房成员（OWNER 或 PARTNER）在 OPEN / GRACE 未合册且书房未结束时可修改；
   * - 严格复用 `NotebookVolumeAccess.requireWritable` 与 `shared_spaces → annual_volumes` 行锁，
   *   并在锁内复查成员资格、双向封锁、书房状态、阶段与合册记录；
   * - 整理期内修改任何装帧字段都会改变 manifestHash，使既有单方合册确认自动失效。
   */
  async updateBinding(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    dto: UpdateAnnualVolumeBindingDto,
  ): Promise<AnnualVolumeDetailDto> {
    await this.volumeAccess.requireWritable(spaceId, volumeId, user.id);

    const hasMutation =
      dto.coverPreset !== undefined ||
      dto.title !== undefined ||
      dto.epigraph !== undefined ||
      dto.chapters !== undefined;
    if (!hasMutation) {
      throw AppError.validation(['binding:empty']);
    }

    let coverTitle: string | null | undefined;
    if (dto.title !== undefined) {
      const normalized = normalizeSingleLineTitle(dto.title, VOLUME_COVER_TITLE_MAX);
      if (!normalized.ok) {
        throw AppError.validation([`title:${normalized.code}`]);
      }
      coverTitle = normalized.value;
    }

    let coverEpigraph: string | null | undefined;
    if (dto.epigraph !== undefined) {
      const normalized = normalizeVolumeEpigraph(dto.epigraph);
      if (!normalized.ok) {
        throw AppError.validation([`epigraph:${normalized.code}`]);
      }
      coverEpigraph = normalized.value;
    }

    let normalizedChapters: Array<{ chapterId: string; title: string | null }> | undefined;
    if (dto.chapters !== undefined) {
      const seen = new Set<string>();
      normalizedChapters = [];
      for (const item of dto.chapters) {
        if (seen.has(item.chapterId)) {
          throw AppError.validation(['chapters:duplicate']);
        }
        seen.add(item.chapterId);
        const normalized = normalizeSingleLineTitle(item.title, VOLUME_CHAPTER_TITLE_MAX);
        if (!normalized.ok) {
          throw AppError.validation([`chapters.title:${normalized.code}`]);
        }
        normalizedChapters.push({ chapterId: item.chapterId, title: normalized.value });
      }
    }

    const watch = await this.locks.withVolumeLock(spaceId, volumeId, async (tx, volume, space) => {
      const memberships = await this.locks.listMemberships(spaceId, tx);
      if (!memberships.some((item) => item.userId === user.id)) {
        throw AppError.resourceNotAccessible();
      }
      const counterpartId = memberships.find((item) => item.userId !== user.id)?.userId;
      if (!counterpartId) {
        throw AppError.resourceNotAccessible();
      }
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, counterpartId);

      const now = this.clock.now();
      this.volumeAccess.assertSpaceWritable(space.state, blocked);
      this.volumeAccess.assertWritable(volume, this.volumeAccess.stageOf(volume, now));

      if (normalizedChapters) {
        const existingChapters = await this.volumes.listChapters(volumeId, tx);
        const chapterIds = new Set(existingChapters.map((item) => item.id));
        if (normalizedChapters.some((item) => !chapterIds.has(item.chapterId))) {
          throw AppError.resourceNotAccessible();
        }
      }

      const snapshot = await this.sealInvalidation.watchInTx(tx, volume);
      await this.volumes.updateBinding(
        {
          volumeId,
          expectedBindingRevision: dto.expectedBindingRevision,
          coverPreset: dto.coverPreset,
          coverTitle,
          coverEpigraph,
          chapters: normalizedChapters,
        },
        tx,
      );
      return snapshot;
    });
    await this.sealInvalidation.notifyIfChanged(watch);

    return this.detail(user, spaceId, volumeId);
  }

  /** 非成员、猜 ID 与后台角色统一 404；成员遇封锁按只读归档降级，不暴露书册存在性差异。 */
  private async requireAccess(
    spaceId: string,
    viewerId: string,
  ): Promise<{ space: SharedSpace; access: SpaceAccessResult }> {
    const space = await this.spaces.findSpaceById(spaceId);
    if (!space) {
      throw AppError.resourceNotAccessible();
    }
    const access = await this.access.read(spaceId, viewerId);
    if (!access) {
      throw AppError.resourceNotAccessible();
    }
    return { space, access };
  }

  private stageOf(year: number, now: Date): AnnualVolumeStage {
    return annualVolumeStage({ year, now, graceDays: this.config.notebookVolumeGraceDays });
  }

  private async toVolumeDto(
    row: VolumeRow,
    now: Date,
    spaceClosed: boolean,
  ): Promise<AnnualVolumeDto> {
    const stage = this.stageOf(row.volume.year, now);
    return {
      id: row.volume.id,
      spaceId: row.volume.spaceId,
      year: row.volume.year,
      stage,
      lifecycleState: annualVolumeLifecycleState({
        stage,
        sealedAt: row.volume.sealedAt,
        spaceClosed,
      }),
      cover: {
        preset: row.volume.coverPreset,
        title: resolveVolumeTitle(row.volume.year, row.volume.coverTitle),
        epigraph: row.volume.coverEpigraph,
      },
      stats: {
        chapterCount: row.chapterCount,
        // 只数已发布且当前获授权可读的行；草稿从不进入书架统计。
        publishedEntryCount: await this.entries.countPublished(row.volume.id),
      },
      bindingRevision: row.volume.bindingRevision,
      createdAt: row.volume.createdAt.toISOString(),
    };
  }

  private toChapterDto(
    chapter: VolumeChapter,
    stage: string,
    entryCount: number,
  ): NotebookChapterDto {
    return {
      id: chapter.id,
      volumeId: chapter.volumeId,
      quarter: chapter.quarter,
      title: resolveChapterTitle(chapter.quarter, chapter.title),
      stage,
      entryCount,
    };
  }
}

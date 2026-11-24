import { Inject, Injectable } from '@nestjs/common';
import type { SharedSpace, VolumeChapter } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import {
  annualVolumeStage,
  CALENDAR_QUARTERS,
  quarterTitle,
  volumeYear,
} from './domain/annual-volume';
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
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async shelf(user: AuthenticatedUser, spaceId: string): Promise<NotebookShelfDto> {
    await this.requireAccess(spaceId, user.id);
    const now = this.clock.now();
    const rows = await this.volumes.listVolumes(spaceId);
    return {
      spaceId,
      currentYear: volumeYear(now),
      items: await Promise.all(rows.map((row) => this.toVolumeDto(row, now))),
    };
  }

  /**
   * 开启今年：与结束书房、内容写共用同一把 `shared_spaces` 行锁，
   * 避免「结束已提交后又建出一本新年册」。锁内重新判断书房状态。
   */
  async create(user: AuthenticatedUser, spaceId: string): Promise<AnnualVolumeDto> {
    await this.volumeAccess.requireSpaceWritable(spaceId, user.id);
    const now = this.clock.now();
    const volume = await this.locks.withSpaceLock(spaceId, async (tx, space) => {
      this.volumeAccess.assertSpaceWritable(space.state);
      return this.volumes.createVolume({ spaceId, year: volumeYear(now), now }, tx);
    });
    return this.toVolumeDto(
      { volume, chapterCount: CALENDAR_QUARTERS.length },
      now,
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
    const seal = await this.seals.describe({
      volume: row.volume,
      space,
      viewerId: user.id,
      counterpartId,
    });
    return {
      ...(await this.toVolumeDto(row, now)),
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

  /** 非成员、猜 ID、已封锁与后台角色统一 404，不暴露书册存在性。 */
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

  private stageOf(year: number, now: Date): string {
    return annualVolumeStage({ year, now, graceDays: this.config.notebookVolumeGraceDays });
  }

  private async toVolumeDto(row: VolumeRow, now: Date): Promise<AnnualVolumeDto> {
    return {
      id: row.volume.id,
      spaceId: row.volume.spaceId,
      year: row.volume.year,
      stage: this.stageOf(row.volume.year, now),
      cover: {
        preset: row.volume.coverPreset,
        title: `${row.volume.year} 年 · 我们的书`,
      },
      stats: {
        chapterCount: row.chapterCount,
        // 只数已发布且当前获授权可读的行；草稿从不进入书架统计。
        publishedEntryCount: await this.entries.countPublished(row.volume.id),
      },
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
      title: quarterTitle(chapter.quarter),
      stage,
      entryCount,
    };
  }
}

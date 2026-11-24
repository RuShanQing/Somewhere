import { Inject, Injectable } from '@nestjs/common';
import type { AnnualVolume, SharedSpace } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import { annualVolumeStage, volumeWriteClosed, type AnnualVolumeStage } from './domain/annual-volume';
import { spaceWriteClosed, type SharedSpaceState } from './domain/shared-space';
import type { SpaceAccessResult } from './shared-space-access.service';
import { AnnualVolumeRepository } from './repositories/annual-volume.repository';
import { SharedSpaceRepository } from './repositories/shared-space.repository';
import { SharedSpaceAccess } from './shared-space-access.service';

export interface NotebookVolumeAccessResult {
  access: SpaceAccessResult;
  /** 书房里的另一位成员；珍藏时用来校验「这封信确实发生在这两个人之间」。 */
  counterpartId: string;
  space: SharedSpace;
  volume: AnnualVolume;
  stage: AnnualVolumeStage;
}

/**
 * 年册级访问的唯一入口：书房存在 → 当前读者仍是成员且未被封锁 → 年册属于该书房。
 * 任何一环失败都统一 404，避免用状态码差异枚举书房或年册。
 *
 * 写入口额外要求 `requireWritable`：LOCKED 与 SEALED 拒绝普通内容写入；
 * 读取（书架 / 详情 / 目录 / 条目 / 珍藏 / 媒体）继续走 `require`。
 */
@Injectable()
export class NotebookVolumeAccess {
  constructor(
    private readonly spaces: SharedSpaceRepository,
    private readonly volumes: AnnualVolumeRepository,
    private readonly access: SharedSpaceAccess,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async require(
    spaceId: string,
    volumeId: string,
    viewerId: string,
  ): Promise<NotebookVolumeAccessResult> {
    const space = await this.spaces.findSpaceById(spaceId);
    if (!space) {
      throw AppError.resourceNotAccessible();
    }
    const access = await this.access.read(spaceId, viewerId);
    if (!access) {
      throw AppError.resourceNotAccessible();
    }
    const volume = await this.volumes.findVolume(spaceId, volumeId);
    if (!volume) {
      throw AppError.resourceNotAccessible();
    }
    const counterpartId = access.memberships.find(
      (membership) => membership.userId !== viewerId,
    )?.userId;
    if (!counterpartId) {
      throw AppError.resourceNotAccessible();
    }
    return {
      access,
      counterpartId,
      space,
      volume: volume.volume,
      stage: this.stageOf(volume.volume, this.clock.now()),
    };
  }

  /**
   * 写入口：先做同样的对象级 ACL（404），再按书房关系与年册状态拒绝（409）。
   * 错误顺序保证非成员看不到「这本书已结束 / 已冻结 / 已合册」这类存在性信息。
   */
  async requireWritable(
    spaceId: string,
    volumeId: string,
    viewerId: string,
  ): Promise<NotebookVolumeAccessResult> {
    const result = await this.require(spaceId, volumeId, viewerId);
    this.assertSpaceWritable(result.space.state);
    this.assertWritable(result.volume, result.stage);
    return result;
  }

  /** 建册 / 开启今年只需要书房级 ACL：那时还不存在具体年册。 */
  async requireSpaceWritable(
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
    this.assertSpaceWritable(space.state);
    return { space, access };
  }

  /** 书房关系已结束时，一切内容写入关闭；读取不受影响。 */
  assertSpaceWritable(state: SharedSpaceState): void {
    if (spaceWriteClosed(state)) {
      throw AppError.sharedSpaceEnded();
    }
  }

  /** 事务内复查：拿到卷行锁之后再判一次，关闭与写入的竞态。 */
  assertWritable(volume: AnnualVolume, stage: AnnualVolumeStage): void {
    const reason = volumeWriteClosed({ stage, sealedAt: volume.sealedAt });
    if (reason === 'SEALED') {
      throw AppError.annualVolumeSealed();
    }
    if (reason === 'LOCKED') {
      throw AppError.annualVolumeLocked();
    }
  }

  stageOf(volume: AnnualVolume, now: Date): AnnualVolumeStage {
    return annualVolumeStage({
      year: volume.year,
      now,
      graceDays: this.config.notebookVolumeGraceDays,
    });
  }
}

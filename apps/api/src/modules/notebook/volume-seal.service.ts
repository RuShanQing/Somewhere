import { Inject, Injectable } from '@nestjs/common';
import type { AnnualVolume, SharedSpace } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { BlockPolicy } from '../safety/block-policy.service';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import { canConfirmVolumeSeal, type AnnualVolumeStage } from './domain/annual-volume';
import {
  deriveSealConfirmationView,
  hashVolumeManifest,
  type SealConfirmationFact,
} from './domain/volume-seal';
import type { AnnualVolumeSealDto } from './dto/annual-volume-response.dto';
import type { ConfirmVolumeSealDto } from './dto/volume-seal.dto';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { VolumeSealRepository } from './repositories/volume-seal.repository';

/**
 * MEM2-09 双人同版本合册。
 *
 * - 只有 ACTIVE 书房、GRACE 或 LOCKED 阶段、两位成员都已存在时才允许确认。
 * - 客户端提交它看到的 manifestHash；服务端在卷行锁内重新计算，旧版本 409。
 * - 同一哈希的两张票才写 sealed_at；单票永远不封存，也没有自动合册。
 * - 合册后 sealed_at 不撤销；作者撤回 / 封锁 / 源信失权仍是读取时的动态检查。
 */
@Injectable()
export class VolumeSealService {
  constructor(
    private readonly seals: VolumeSealRepository,
    private readonly volumeAccess: NotebookVolumeAccess,
    private readonly blocks: BlockPolicy,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  /** 年册详情里的只读合册状态；OPEN 阶段不计算 manifest，返回 null。 */
  async describe(input: {
    volume: AnnualVolume;
    space: SharedSpace;
    viewerId: string;
    counterpartId: string;
  }): Promise<AnnualVolumeSealDto | null> {
    const now = this.clock.now();
    const stage = this.volumeAccess.stageOf(input.volume, now);

    if (input.volume.sealedAt !== null && input.volume.sealedManifestHash !== null) {
      const confirmations = await this.seals.listConfirmations(input.volume.id);
      const view = deriveSealConfirmationView({
        confirmations: this.toFacts(confirmations),
        viewerId: input.viewerId,
        counterpartId: input.counterpartId,
        currentHash: input.volume.sealedManifestHash,
      });
      return {
        manifestHash: input.volume.sealedManifestHash,
        canConfirm: false,
        confirmedByMe: view.confirmedByMe,
        counterpartConfirmed: view.counterpartConfirmed,
        sealedAt: input.volume.sealedAt.toISOString(),
      };
    }

    if (stage === 'OPEN') {
      return null;
    }

    const facts = await this.seals.manifestFacts(input.volume.id);
    const manifestHash = hashVolumeManifest(facts);
    const confirmations = await this.seals.listConfirmations(input.volume.id);
    const view = deriveSealConfirmationView({
      confirmations: this.toFacts(confirmations),
      viewerId: input.viewerId,
      counterpartId: input.counterpartId,
      currentHash: manifestHash,
    });
    return {
      manifestHash,
      canConfirm: canConfirmVolumeSeal({
        stage,
        sealedAt: input.volume.sealedAt,
        spaceState: input.space.state,
        hasCounterpart: true,
      }),
      confirmedByMe: view.confirmedByMe,
      counterpartConfirmed: view.counterpartConfirmed,
      sealedAt: null,
    };
  }

  async confirm(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    dto: ConfirmVolumeSealDto,
  ): Promise<void> {
    // 事务外的快速失败只用于提前返回 404 / 409；最终判断一律在锁内重做。
    const ctx = await this.volumeAccess.require(spaceId, volumeId, user.id);
    if (ctx.volume.sealedAt !== null) {
      // 重复确认是幂等的：已合册不再写任何确认票。
      return;
    }
    this.assertConfirmable(ctx.space, ctx.volume, ctx.stage);

    await this.seals.withVolumeLock(spaceId, volumeId, async (tx, volume, space) => {
      if (volume.sealedAt !== null) {
        return;
      }
      // 锁内重新读取：空间状态、成员资格、封锁与阶段都以锁内行为准，
      // 不复用事务外的 ctx.space.state（结束书房可能与本次确认并发）。
      const memberships = await this.seals.listMemberships(spaceId, tx);
      if (!memberships.some((item) => item.userId === user.id)) {
        throw AppError.resourceNotAccessible();
      }
      const counterpartId = memberships.find((item) => item.userId !== user.id)?.userId;
      if (!counterpartId) {
        throw AppError.resourceNotAccessible();
      }
      if (await this.blocks.isBlockedEitherDirection(user.id, counterpartId)) {
        throw AppError.resourceNotAccessible();
      }
      const now = this.clock.now();
      this.assertConfirmable(space, volume, this.volumeAccess.stageOf(volume, now));

      const facts = await this.seals.manifestFacts(volumeId, tx);
      const manifestHash = hashVolumeManifest(facts);
      if (dto.manifestHash !== manifestHash) {
        throw AppError.sealVersionChanged();
      }
      await this.seals.upsertConfirmation(tx, {
        volumeId,
        userId: user.id,
        manifestHash,
        now,
      });
      const confirmedCount = await this.seals.countMatchingConfirmations(
        tx,
        volumeId,
        manifestHash,
      );
      if (confirmedCount >= 2) {
        await this.seals.sealVolume(tx, volumeId, manifestHash, now);
      }
    });
  }

  /** 结束书房优先于阶段判断：已结束时不再产生新确认，也不暴露冻结细节。 */
  private assertConfirmable(
    space: SharedSpace,
    volume: AnnualVolume,
    stage: AnnualVolumeStage,
  ): void {
    if (space.state === 'ENDED') {
      throw AppError.sharedSpaceEnded();
    }
    if (space.state !== 'ACTIVE') {
      throw AppError.sharedSpaceConflict('书房当前状态不允许合册');
    }
    if (
      !canConfirmVolumeSeal({
        stage,
        sealedAt: volume.sealedAt,
        spaceState: space.state,
        hasCounterpart: true,
      })
    ) {
      throw AppError.annualVolumeConflict('当前阶段还不能合册');
    }
  }

  private toFacts(
    rows: ReadonlyArray<{ userId: string; manifestHash: string }>,
  ): SealConfirmationFact[] {
    return rows.map((row) => ({ userId: row.userId, manifestHash: row.manifestHash }));
  }
}

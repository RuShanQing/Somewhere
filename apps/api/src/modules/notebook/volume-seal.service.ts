import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AnnualVolume, SharedSpace } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import { canConfirmVolumeSeal } from './domain/annual-volume';
import {
  deriveSealConfirmationView,
  hashVolumeManifest,
  summarizeVolumeManifest,
  type SealConfirmationFact,
} from './domain/volume-seal';
import type { AnnualVolumeSealDto } from './dto/annual-volume-response.dto';
import type { ConfirmVolumeSealDto } from './dto/volume-seal.dto';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { VolumeManifestService } from './volume-manifest.service';
import { VolumeSealRepository } from './repositories/volume-seal.repository';

/**
 * MEM2-09 双人同版本合册（U-16 收口）。
 *
 * - 只有 ACTIVE 书房、GRACE 阶段、两位成员都已存在且未封锁时才允许确认。
 * - 客户端提交它看到的 manifestHash；服务端在卷行锁内按实时 now 重新计算，旧版本 409。
 * - 同一哈希的两张票才写 sealed_at；单票永远不封存，也没有自动合册。
 * - LOCKED 未合册即 FROZEN_UNSEALED：在锁内事务清除未决确认后提交，再抛 409；
 *   结束 / 封锁降级（CLOSED_UNSEALED）统一 409 SHARED_SPACE_ENDED，不暴露封锁。
 * - 哈希不一致只清除旧版本票并提醒旧票持有人；已确认最新版本的成员不受影响。
 * - 合册后 sealed_at 不撤销；作者撤回 / 封锁 / 源信失权仍是读取时的动态检查。
 */
@Injectable()
export class VolumeSealService {
  private readonly logger = new Logger(VolumeSealService.name);

  constructor(
    private readonly seals: VolumeSealRepository,
    private readonly manifest: VolumeManifestService,
    private readonly volumeAccess: NotebookVolumeAccess,
    private readonly blocks: BlockPolicy,
    private readonly notificationWriter: NotificationWriter,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  /** 年册详情里的只读合册状态；OPEN 阶段不计算 manifest，返回 null。 */
  async describe(input: {
    volume: AnnualVolume;
    space: SharedSpace;
    viewerId: string;
    counterpartId: string;
    /** 书房已结束或遇封锁降级；CLOSED_UNSEALED 不再允许确认。 */
    spaceClosed: boolean;
    blockedAt?: Date | null;
  }): Promise<AnnualVolumeSealDto | null> {
    const now = this.clock.now();
    const stage = this.volumeAccess.stageOf(input.volume, now);

    if (input.volume.sealedAt !== null && input.volume.sealedManifestHash !== null) {
      // SEALED 口径：附页集合按 sealedAt（不超过 now，防时钟回退）冻结，
      // 书页撤回与 RESTRICTED 珍藏则按当前实时可用状态过滤，确保核对摘要与当前可读版位一致。
      const sealedAsOf =
        input.volume.sealedAt.getTime() < now.getTime() ? input.volume.sealedAt : now;
      const [confirmations, facts] = await Promise.all([
        this.seals.listConfirmations(input.volume.id),
        this.manifest.facts(input.volume.id, sealedAsOf),
      ]);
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
        manifestSummary: summarizeVolumeManifest(facts),
      };
    }

    if (stage === 'OPEN' && !input.spaceClosed) {
      return null;
    }

    // FROZEN_UNSEALED / CLOSED_UNSEALED：截止点之后解锁的附页不计入清册与哈希。
    if (stage === 'LOCKED' || input.spaceClosed) {
      const { cutoffAt } = this.volumeAccess.closureOf(
        input.volume,
        input.space,
        input.blockedAt ?? null,
        now,
      );
      const effectiveAsOf =
        cutoffAt !== null && cutoffAt.getTime() < now.getTime() ? cutoffAt : now;
      const facts = await this.manifest.facts(input.volume.id, effectiveAsOf);
      return {
        manifestHash: hashVolumeManifest(facts),
        canConfirm: false,
        confirmedByMe: false,
        counterpartConfirmed: false,
        sealedAt: null,
        manifestSummary: summarizeVolumeManifest(facts),
      };
    }

    const [facts, confirmations] = await Promise.all([
      this.manifest.facts(input.volume.id, now),
      this.seals.listConfirmations(input.volume.id),
    ]);
    const manifestHash = hashVolumeManifest(facts);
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
      manifestSummary: summarizeVolumeManifest(facts),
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
    this.assertSpaceConfirmable(ctx.space, ctx.access.blocked);

    // 锁内只记录事实；清理随事务提交，通知与 409 在事务结束后处理。
    let frozenUnsealed = false;
    let versionChanged = false;
    let stale: { manifestHash: string; holderIds: string[] } | null = null;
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
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, counterpartId);
      this.assertSpaceConfirmable(space, blocked);

      const now = this.clock.now();
      const stage = this.volumeAccess.stageOf(volume, now);
      if (
        !canConfirmVolumeSeal({
          stage,
          sealedAt: volume.sealedAt,
          spaceState: space.state,
          hasCounterpart: true,
          blocked,
        })
      ) {
        if (stage === 'LOCKED' && volume.sealedAt === null) {
          // FROZEN_UNSEALED：清理在锁内事务提交，随后在事务外抛 409。
          await this.seals.deleteConfirmationsForVolume(volume.id, tx);
          frozenUnsealed = true;
          return;
        }
        throw AppError.annualVolumeConflict('当前阶段还不能合册');
      }

      const manifestHash = await this.manifest.hash(volumeId, now, tx);
      if (dto.manifestHash !== manifestHash) {
        versionChanged = true;
        // 只失效旧版本票；已确认最新版本的成员保票且不收失效提醒。
        const confirmations = await this.seals.listConfirmations(volumeId, tx);
        const staleRows = confirmations.filter((row) => row.manifestHash !== manifestHash);
        if (staleRows.length > 0) {
          await this.seals.deleteStaleConfirmations(volumeId, manifestHash, tx);
          stale = {
            manifestHash,
            holderIds: Array.from(new Set(staleRows.map((row) => row.userId))),
          };
        }
        return;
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

    if (frozenUnsealed) {
      throw AppError.annualVolumeConflict('当前阶段还不能合册');
    }
    if (versionChanged) {
      if (stale !== null) {
        const { manifestHash, holderIds } = stale as { manifestHash: string; holderIds: string[] };
        for (const userId of holderIds) {
          try {
            await this.notificationWriter.createVolumeSealInvalidated({
              userId,
              volumeId,
              invalidationKey: manifestHash.slice(0, 16),
            });
          } catch (error) {
            this.logger.error(
              `volume_seal_invalidated_notification_failed volumeId=${volumeId}`,
              error instanceof Error ? error.stack : undefined,
            );
          }
        }
      }
      throw AppError.sealVersionChanged();
    }
  }

  /** 结束 / 封锁优先于阶段判断：统一 409 SHARED_SPACE_ENDED，不暴露封锁。 */
  private assertSpaceConfirmable(space: SharedSpace, blocked: boolean): void {
    if (space.state === 'ENDED' || blocked) {
      throw AppError.sharedSpaceEnded();
    }
    if (space.state !== 'ACTIVE') {
      throw AppError.sharedSpaceConflict('书房当前状态不允许合册');
    }
  }

  private toFacts(
    rows: ReadonlyArray<{ userId: string; manifestHash: string }>,
  ): SealConfirmationFact[] {
    return rows.map((row) => ({ userId: row.userId, manifestHash: row.manifestHash }));
  }
}
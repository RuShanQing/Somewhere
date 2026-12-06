import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PostcardReader } from '../postcard/postcard-reader.service';
import { hashVolumeManifest, type VolumeManifestFacts } from './domain/volume-seal';
import { VolumeSealRepository } from './repositories/volume-seal.repository';

/**
 * U-16 合册清单的唯一服务层入口：仓库只读本模块事实，
 * RESTRICTED 珍藏的实时回表复检在这里经 PostcardReader 完成，
 * 保持 Controller → Service → Domain → Repository 的依赖方向。
 * VolumeSealService 与 VolumeSealInvalidationWatcher 共用同一口径。
 */
@Injectable()
export class VolumeManifestService {
  constructor(
    private readonly seals: VolumeSealRepository,
    private readonly postcards: PostcardReader,
  ) {}

  async facts(
    volumeId: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<VolumeManifestFacts> {
    const facts = await this.seals.manifestFacts(volumeId, now, tx);
    const nonRestrictedIds = await this.postcards.findNonRestrictedIds(
      facts.references.map((reference) => reference.postcardId),
      tx,
    );
    return {
      ...facts,
      references: facts.references.filter((reference) => nonRestrictedIds.has(reference.postcardId)),
    };
  }

  async hash(volumeId: string, now: Date, tx?: Prisma.TransactionClient): Promise<string> {
    return hashVolumeManifest(await this.facts(volumeId, now, tx));
  }
}
import { Module } from '@nestjs/common';
import { VolumeSealRepository } from '../repositories/volume-seal.repository';
import { NotebookSealInvalidator } from './notebook-seal-invalidator.service';

/**
 * 书房合册确认失效叶子模块：只依赖全局 PrismaModule。
 * SafetyModule 依赖本模块而不依赖 NotebookModule，保持模块无环。
 */
@Module({
  providers: [NotebookSealInvalidator, VolumeSealRepository],
  exports: [NotebookSealInvalidator],
})
export class NotebookSealInvalidatorModule {}
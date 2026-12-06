import { Module } from '@nestjs/common';
import { EmbeddingService } from './embedding.service';

/** 统一 pgvector 向量引擎共享模块（ADR 0016）；对外只暴露 EmbeddingService。 */
@Module({
  providers: [EmbeddingService],
  exports: [EmbeddingService],
})
export class EmbeddingModule {}
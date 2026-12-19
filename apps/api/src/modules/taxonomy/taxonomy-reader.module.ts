import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { TaxonomyRepository } from './repositories/taxonomy.repository';
import { TaxonomyReader } from './taxonomy-reader.service';

/**
 * 独立叶子模块：供 ProfileModule 等单向导入，不反向依赖 AdminModule 或任何业务模块。
 */
@Module({
  imports: [PrismaModule],
  providers: [TaxonomyRepository, TaxonomyReader],
  exports: [TaxonomyReader, TaxonomyRepository],
})
export class TaxonomyReaderModule {}

import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { MediaReaderRepository } from './media-reader.repository';
import { MediaReaderService } from './media-reader.service';

/** 独立叶子模块：可被 NotebookModule / MemoryModule 导入，不反向依赖任何业务模块。 */
@Module({
  imports: [PrismaModule],
  providers: [MediaReaderService, MediaReaderRepository],
  exports: [MediaReaderService],
})
export class MediaReaderModule {}

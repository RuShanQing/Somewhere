import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaReaderModule } from '../media/media-reader.module';
import { NotificationWriterModule } from '../notification/writer/notification-writer.module';
import { PassageModule } from '../passage/passage.module';
import { PostcardModule } from '../postcard/postcard.module';
import { DiariesController } from './diaries.controller';
import { MemoriesController } from './memories.controller';
import { MemoryReader } from './memory-reader.service';
import { MemoryService } from './memory.service';
import { MemoryRepository } from './repositories/memory.repository';

@Module({
  imports: [AuthModule, PostcardModule, PassageModule, MediaReaderModule, NotificationWriterModule],
  controllers: [MemoriesController, DiariesController],
  providers: [MemoryService, MemoryReader, MemoryRepository],
  exports: [MemoryService, MemoryReader],
})
export class MemoryModule {}

import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { NotebookModule } from '../notebook/notebook.module';
import { SafetyModule } from '../safety/safety.module';
import { MediaCleanupService } from './media-cleanup.service';
import { MediaController } from './media.controller';
import { MediaRepository } from './media.repository';
import { MediaService } from './media.service';
import { MediaUploadGate } from './media-upload-gate.service';
import { MediaUploadGuard } from './media-upload.guard';

/** 两本书共用的独立 media 子域；只依赖其它模块导出的 Guard / Reader / Policy。 */
@Module({
  imports: [PrismaModule, AuthModule, SafetyModule, NotebookModule],
  controllers: [MediaController],
  providers: [
    MediaService,
    MediaRepository,
    MediaCleanupService,
    MediaUploadGate,
    MediaUploadGuard,
  ],
  exports: [MediaCleanupService],
})
export class MediaModule {}

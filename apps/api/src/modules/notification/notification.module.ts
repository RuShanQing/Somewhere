import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotebookModule } from '../notebook/notebook.module';
import { PostcardModule } from '../postcard/postcard.module';
import { StoryModule } from '../story/story.module';
import { NotificationService } from './notification.service';
import { NotificationsController } from './notifications.controller';
import { NotificationRepository } from './repositories/notification.repository';
import { NotificationWriterModule } from './writer/notification-writer.module';

/**
 * 通知模块：单向依赖 AuthModule、NotebookModule.NotebookSurpriseReader、
 * PostcardModule.PostcardReader、StoryModule.StoryReviewReader
 * 与独立的 NotificationWriterModule。业务模块不得反向依赖本模块。
 */
@Module({
  imports: [AuthModule, NotebookModule, PostcardModule, StoryModule, NotificationWriterModule],
  controllers: [NotificationsController],
  providers: [NotificationService, NotificationRepository],
  exports: [NotificationService],
})
export class NotificationModule {}

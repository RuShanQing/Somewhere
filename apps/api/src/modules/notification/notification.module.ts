import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PostcardModule } from '../postcard/postcard.module';
import { NotificationService } from './notification.service';
import { NotificationsController } from './notifications.controller';
import { NotificationRepository } from './repositories/notification.repository';

/**
 * 送达通知模块：单向依赖 AuthModule 与 PostcardModule.PostcardReader。
 * PostcardModule 不得反向依赖本模块；通知失败不回滚投递。
 */
@Module({
  imports: [AuthModule, PostcardModule],
  controllers: [NotificationsController],
  providers: [NotificationService, NotificationRepository],
  exports: [NotificationService],
})
export class NotificationModule {}

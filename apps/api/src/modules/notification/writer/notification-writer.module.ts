import { Module } from '@nestjs/common';
import { NotificationWriterRepository } from './notification-writer.repository';
import { NotificationWriter } from './notification-writer.service';

/**
 * 独立的通知写入模块：只依赖全局 PrismaModule。
 * StoryModule 依赖本模块做审核结论写入；NotificationModule 复用它做补发。
 */
@Module({
  providers: [NotificationWriter, NotificationWriterRepository],
  exports: [NotificationWriter],
})
export class NotificationWriterModule {}

import { Module } from '@nestjs/common';
import { DeliveryModule } from '../../delivery/delivery.module';
import { ProfileModule } from '../../profile/profile.module';
import { PostcardEscrowRepository } from './postcard-escrow.repository';
import { PostcardEscrowService } from './postcard-escrow.service';

/**
 * 托管首封明信片叶子模块：只依赖 DeliveryModule、ProfileModule 与全局 PrismaModule。
 * 不反向导入 PassageModule、PostcardModule 或 PenpalModule（ADR-0013）。
 */
@Module({
  imports: [DeliveryModule, ProfileModule],
  providers: [PostcardEscrowService, PostcardEscrowRepository],
  exports: [PostcardEscrowService],
})
export class PostcardEscrowModule {}

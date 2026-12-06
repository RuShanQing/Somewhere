import { Module } from '@nestjs/common';
import { PostcardEscrowModule } from '../../postcard/escrow/postcard-escrow.module';
import { PassageInvitationRepository } from '../repositories/passage-invitation.repository';
import { PassageInvitationInvalidator } from './passage-invitation-invalidator.service';

/**
 * 邀请异步失效叶子模块：只依赖 PostcardEscrowModule 与全局 PrismaModule。
 * SafetyModule / StoryModule 依赖本模块而不依赖 PassageModule，保持模块无环。
 */
@Module({
  imports: [PostcardEscrowModule],
  providers: [PassageInvitationInvalidator, PassageInvitationRepository],
  exports: [PassageInvitationInvalidator],
})
export class PassageInvitationInvalidatorModule {}
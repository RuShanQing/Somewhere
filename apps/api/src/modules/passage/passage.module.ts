import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PostcardEscrowModule } from '../postcard/escrow/postcard-escrow.module';
import { ProfileModule } from '../profile/profile.module';
import { SafetyModule } from '../safety/safety.module';
import { StoryModule } from '../story/story.module';
import { InvitationsController } from './invitations.controller';
import { PassageInvitationRepository } from './repositories/passage-invitation.repository';
import { PassageInvitationService } from './passage-invitation.service';
import { PassageCompletionService } from './passage-completion.service';
import { PassagePolicy } from './passage-policy.service';
import { PassageReader } from './passage-reader.service';
import { PassageRepository } from './repositories/passage.repository';
import { PassageService } from './passage.service';
import { PassagesController } from './passages.controller';

@Module({
  imports: [AuthModule, ProfileModule, SafetyModule, StoryModule, PostcardEscrowModule],
  controllers: [PassagesController, InvitationsController],
  providers: [
    PassageService,
    PassageRepository,
    PassagePolicy,
    PassageReader,
    PassageInvitationRepository,
    PassageInvitationService,
    PassageCompletionService,
  ],
  exports: [
    PassagePolicy,
    PassageReader,
    PassageCompletionService,
    PassageInvitationService,
  ],
})
export class PassageModule {}

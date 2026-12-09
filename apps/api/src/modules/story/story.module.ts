import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AccountRestrictionReaderModule } from '../admin/restriction/account-restriction-reader.module';
import { AuthModule } from '../auth/auth.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { NotificationWriterModule } from '../notification/writer/notification-writer.module';
import { PassageInvitationInvalidatorModule } from '../passage/invalidation/passage-invitation-invalidator.module';
import { ProfileModule } from '../profile/profile.module';
import { ApprovedStoryReader } from './approved-story-reader.service';
import { ModerationController } from './moderation.controller';
import { MyStoriesController } from './my-stories.controller';
import { StoryRepository } from './repositories/story.repository';
import { StoryReviewActionRepository } from './repositories/story-review-action.repository';
import { StorySemanticRepository } from './repositories/story-semantic.repository';
import { StoriesController } from './stories.controller';
import { StoryActionsController } from './story-actions.controller';
import { StoryAuditReader } from './story-audit-reader.service';
import { StoryDiscoveryService } from './story-discovery.service';
import { StoryModerationService } from './story-moderation.service';
import { StoryReviewReader } from './story-review-reader.service';
import { StoryService } from './story.service';

@Module({
  imports: [AuthModule, AdminModule, AccountRestrictionReaderModule, ProfileModule, EmbeddingModule, NotificationWriterModule, PassageInvitationInvalidatorModule],
  controllers: [
    MyStoriesController,
    StoryActionsController,
    StoriesController,
    ModerationController,
  ],
  providers: [
    StoryService,
    StoryDiscoveryService,
    StoryModerationService,
    StoryRepository,
    StorySemanticRepository,
    StoryReviewActionRepository,
    ApprovedStoryReader,
    StoryReviewReader,
    StoryAuditReader,
  ],
  exports: [StoryService, ApprovedStoryReader, StoryReviewReader, StoryAuditReader],
})
export class StoryModule {}

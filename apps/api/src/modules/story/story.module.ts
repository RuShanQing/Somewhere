import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AccountRestrictionReaderModule } from '../admin/restriction/account-restriction-reader.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationWriterModule } from '../notification/writer/notification-writer.module';
import { PassageInvitationInvalidatorModule } from '../passage/invalidation/passage-invitation-invalidator.module';
import { ProfileModule } from '../profile/profile.module';
import { ApprovedStoryReader } from './approved-story-reader.service';
import { ModerationController } from './moderation.controller';
import { MyStoriesController } from './my-stories.controller';
import { StoryRepository } from './repositories/story.repository';
import { StoriesController } from './stories.controller';
import { StoryActionsController } from './story-actions.controller';
import { StoryReviewReader } from './story-review-reader.service';
import { StoryService } from './story.service';

@Module({
  imports: [AuthModule, AdminModule, AccountRestrictionReaderModule, ProfileModule, NotificationWriterModule, PassageInvitationInvalidatorModule],
  controllers: [
    MyStoriesController,
    StoryActionsController,
    StoriesController,
    ModerationController,
  ],
  providers: [StoryService, StoryRepository, ApprovedStoryReader, StoryReviewReader],
  exports: [StoryService, ApprovedStoryReader, StoryReviewReader],
})
export class StoryModule {}

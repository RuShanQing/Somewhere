import { Module } from '@nestjs/common';
import { RolesGuard } from '../../common/http/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { StoryModule } from '../story/story.module';
import { BlockPolicy } from './block-policy.service';
import { ReportService } from './report.service';
import { ReportsModerationController } from './reports-moderation.controller';
import { BlockRepository } from './repositories/block.repository';
import { ReportRepository } from './repositories/report.repository';
import { SafetyController } from './safety.controller';
import { SafetyService } from './safety.service';

@Module({
  imports: [AuthModule, StoryModule],
  controllers: [SafetyController, ReportsModerationController],
  providers: [SafetyService, BlockRepository, BlockPolicy, ReportRepository, ReportService, RolesGuard],
  exports: [BlockPolicy],
})
export class SafetyModule {}

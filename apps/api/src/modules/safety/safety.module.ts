import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationWriterModule } from '../notification/writer/notification-writer.module';
import { NotebookSealInvalidatorModule } from '../notebook/invalidation/notebook-seal-invalidator.module';
import { PassageInvitationInvalidatorModule } from '../passage/invalidation/passage-invitation-invalidator.module';
import { PostcardSafetyModule } from '../postcard/safety/postcard-safety.module';
import { StoryModule } from '../story/story.module';
import { BlockPolicy } from './block-policy.service';
import { ReportEvidenceAuditReader } from './report-evidence-audit-reader.service';
import { ReportService } from './report.service';
import { ReportsModerationController } from './reports-moderation.controller';
import { BlockRepository } from './repositories/block.repository';
import { ReportEvidenceRepository } from './repositories/report-evidence.repository';
import { ReportRepository } from './repositories/report.repository';
import { SafetyController } from './safety.controller';
import { SafetyService } from './safety.service';

@Module({
  imports: [AuthModule, AdminModule, StoryModule, PostcardSafetyModule, NotificationWriterModule, PassageInvitationInvalidatorModule, NotebookSealInvalidatorModule],
  controllers: [SafetyController, ReportsModerationController],
  providers: [
    SafetyService,
    BlockRepository,
    BlockPolicy,
    ReportRepository,
    ReportEvidenceRepository,
    ReportService,
    ReportEvidenceAuditReader,
  ],
  exports: [BlockPolicy, ReportEvidenceAuditReader],
})
export class SafetyModule {}

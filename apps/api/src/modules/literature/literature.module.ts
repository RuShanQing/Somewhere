import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { LiteratureAuditReader } from './literature-audit-reader.service';
import { LiteratureIssueController } from './literature-issue.controller';
import { LiteratureModerationController } from './literature-moderation.controller';
import { LiteratureModerationService } from './literature-moderation.service';
import { LiteraturePublicController } from './literature-public.controller';
import { LiteraturePublicService } from './literature-public.service';
import { LiteratureRotationService } from './literature-rotation.service';
import { LiteratureModerationRepository } from './repositories/literature-moderation.repository';
import { LiteraturePublicRepository } from './repositories/literature-public.repository';
import { LiteratureRotationRepository } from './repositories/literature-rotation.repository';
import { LiteraryWorkRepository } from './repositories/literary-work.repository';

/**
 * 世界来信领域模块：公开只读 Controller + 后台极简上下架（A-04）。
 * 内容源为声明式公有领域种子库（scripts/seed-world-letters.ts），不再有文件同步服务。
 */
@Module({
  imports: [AdminModule],
  controllers: [
    LiteraturePublicController,
    LiteratureIssueController,
    LiteratureModerationController,
  ],
  providers: [
    LiteraryWorkRepository,
    LiteraturePublicRepository,
    LiteratureRotationRepository,
    LiteratureModerationRepository,
    LiteraturePublicService,
    LiteratureRotationService,
    LiteratureModerationService,
    LiteratureAuditReader,
  ],
  exports: [
    LiteraryWorkRepository,
    LiteraturePublicRepository,
    LiteratureRotationRepository,
    LiteratureRotationService,
    LiteratureAuditReader,
  ],
})
export class LiteratureModule {}
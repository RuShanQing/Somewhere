import { Module } from '@nestjs/common';
import { LiteratureIssueController } from './literature-issue.controller';
import { LiteraturePublicController } from './literature-public.controller';
import { LiteraturePublicService } from './literature-public.service';
import { LiteratureRotationService } from './literature-rotation.service';
import { LiteratureAdminRepository } from './repositories/literature-admin.repository';
import { LiteraturePublicRepository } from './repositories/literature-public.repository';
import { LiteratureRotationRepository } from './repositories/literature-rotation.repository';
import { LiteratureSyncRepository } from './repositories/literature-sync.repository';
import { LiteraryWorkRepository } from './repositories/literary-work.repository';
import { LiteratureSyncService } from './sync/literature-sync.service';

/**
 * 世界来信领域模块：公开只读 Controller + 本地工具使用的仓储。
 * 仍不提供 Worker 定时扫描或写接口。
 */
@Module({
  controllers: [LiteraturePublicController, LiteratureIssueController],
  providers: [
    LiteraryWorkRepository,
    LiteratureAdminRepository,
    LiteraturePublicRepository,
    LiteratureRotationRepository,
    LiteratureSyncRepository,
    LiteraturePublicService,
    LiteratureRotationService,
    LiteratureSyncService,
  ],
  exports: [
    LiteraryWorkRepository,
    LiteratureAdminRepository,
    LiteraturePublicRepository,
    LiteratureRotationRepository,
    LiteratureRotationService,
    LiteratureSyncRepository,
    LiteratureSyncService,
  ],
})
export class LiteratureModule {}

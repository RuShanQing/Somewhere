import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { LiteratureModule } from '../literature/literature.module';
import { SafetyModule } from '../safety/safety.module';
import { StoryModule } from '../story/story.module';
import { TaxonomyModule } from '../taxonomy/taxonomy.module';
import { AdminAuditController } from './admin-audit.controller';
import { AdminAuditService } from './admin-audit.service';

/**
 * A-05 审计检索中心：单向导入五个属主模块的公开 Reader，
 * 属主模块不得反向导入本模块；本模块不持有任何表。
 */
@Module({
  imports: [AdminModule, StoryModule, SafetyModule, LiteratureModule, TaxonomyModule],
  controllers: [AdminAuditController],
  providers: [AdminAuditService],
})
export class AdminAuditModule {}
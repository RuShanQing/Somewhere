import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AdminTaxonomyController } from './admin-taxonomy.controller';
import { TaxonomyAuditReader } from './taxonomy-audit-reader.service';
import { TaxonomyPublicController } from './taxonomy-public.controller';
import { TaxonomyReaderModule } from './taxonomy-reader.module';
import { TaxonomyService } from './taxonomy.service';

/**
 * A-07 平台动态词表模块：
 * - 公开只读 GET /api/v1/taxonomy
 * - 管理台读写 /api/v1/admin/taxonomy（AdminAuthGuard）
 * - 单向导出 TaxonomyReaderModule 与 TaxonomyAuditReader（AdminAuditModule）
 */
@Module({
  imports: [AdminModule, TaxonomyReaderModule],
  controllers: [TaxonomyPublicController, AdminTaxonomyController],
  providers: [TaxonomyService, TaxonomyAuditReader],
  exports: [TaxonomyReaderModule, TaxonomyAuditReader],
})
export class TaxonomyModule {}

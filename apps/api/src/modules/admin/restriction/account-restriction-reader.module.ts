import { Module } from '@nestjs/common';
import { AccountRestrictionReaderRepository } from './account-restriction-reader.repository';
import { AccountRestrictionReaderService } from './account-restriction-reader.service';

/**
 * 限制单只读叶子模块：只依赖全局 PrismaModule。
 * AuthModule / PostcardModule / StoryModule / EncounterModule / PassageModule
 * 依赖本模块做实时拦截；本模块不依赖任何业务模块，保持无环。
 */
@Module({
  providers: [AccountRestrictionReaderService, AccountRestrictionReaderRepository],
  exports: [AccountRestrictionReaderService],
})
export class AccountRestrictionReaderModule {}
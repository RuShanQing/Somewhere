import { Module } from '@nestjs/common';
import { PostcardSafetyReader } from './postcard-safety-reader.service';
import { PostcardSafetyRepository } from './postcard-safety.repository';

/**
 * 私人内容举报的窄读取模块：只依赖全局 PrismaModule。
 * SafetyModule 依赖本模块；本模块不反向依赖 SafetyModule 或 PostcardModule。
 */
@Module({
  providers: [PostcardSafetyReader, PostcardSafetyRepository],
  exports: [PostcardSafetyReader],
})
export class PostcardSafetyModule {}

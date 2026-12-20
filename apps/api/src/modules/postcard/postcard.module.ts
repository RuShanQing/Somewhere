import { Module } from '@nestjs/common';
import { AccountRestrictionReaderModule } from '../admin/restriction/account-restriction-reader.module';
import { AuthModule } from '../auth/auth.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { PassageModule } from '../passage/passage.module';
import { PenpalModule } from '../penpal/penpal.module';
import { ProfileModule } from '../profile/profile.module';
import { SafetyModule } from '../safety/safety.module';
import { PostOfficeController } from './post-office.controller';
import { PostcardContactService } from './postcard-contact.service';
import { PostcardDeliveryService } from './postcard-delivery.service';
import { PostcardQueryService } from './postcard-query.service';
import { PostcardReader } from './postcard-reader.service';
import { PostcardService } from './postcard.service';
import { PostcardsController } from './postcards.controller';
import { DraftRepository } from './repositories/draft.repository';
import { PostcardRepository } from './repositories/postcard.repository';

@Module({
  imports: [AuthModule, AccountRestrictionReaderModule, ProfileModule, DeliveryModule, PassageModule, PenpalModule, SafetyModule],
  controllers: [PostOfficeController, PostcardsController],
  providers: [
    PostcardService,
    PostcardContactService,
    PostcardQueryService,
    PostcardDeliveryService,
    PostcardReader,
    DraftRepository,
    PostcardRepository,
  ],
  exports: [PostcardService, PostcardDeliveryService, PostcardReader],
})
export class PostcardModule {}

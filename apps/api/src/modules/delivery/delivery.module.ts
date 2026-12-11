import { Module } from '@nestjs/common';
import { ProfileModule } from '../profile/profile.module';
import { DeliveryPolicy } from './delivery-policy.service';
import { DeliveryPreviewService } from './delivery-preview.service';
import { DeliveryController } from './delivery.controller';

@Module({
  imports: [ProfileModule],
  controllers: [DeliveryController],
  providers: [DeliveryPolicy, DeliveryPreviewService],
  exports: [DeliveryPolicy],
})
export class DeliveryModule {}
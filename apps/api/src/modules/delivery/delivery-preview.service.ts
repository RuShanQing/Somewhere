import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { CityService } from '../profile/city.service';
import { DeliveryPolicy } from './delivery-policy.service';
import type { DeliveryPlan } from './domain/distance';
import type { DeliveryPreviewResponseDto } from './dto/delivery-preview.dto';

/**
 * G-03 公开只读试算：只读城市质心并复用 DeliveryPolicy，不关联用户或明信片，
 * 响应只含城市级信息与计算结果，绝不外泄经纬度。
 */
@Injectable()
export class DeliveryPreviewService {
  constructor(
    private readonly cities: CityService,
    private readonly policy: DeliveryPolicy,
  ) {}

  async preview(
    originCityId: string,
    destinationCityId: string,
  ): Promise<DeliveryPreviewResponseDto> {
    const found = await this.cities.findManyByIds([originCityId, destinationCityId]);
    const byId = new Map(found.map((city) => [city.id, city]));
    const origin = byId.get(originCityId);
    const destination = byId.get(destinationCityId);
    if (!origin) {
      throw AppError.validation(['originCityId:notFound']);
    }
    if (!destination) {
      throw AppError.validation(['destinationCityId:notFound']);
    }

    const sentAt = new Date();
    let plan: DeliveryPlan;
    try {
      plan = this.policy.plan(
        sentAt,
        { latitude: origin.centroidLat, longitude: origin.centroidLon },
        { latitude: destination.centroidLat, longitude: destination.centroidLon },
      );
    } catch (error) {
      if (error instanceof RangeError) {
        throw AppError.serviceUnavailable();
      }
      throw error;
    }

    return {
      originCity: this.cities.toSummary(origin),
      destinationCity: this.cities.toSummary(destination),
      distanceKm: Number(plan.distanceKm.toFixed(1)),
      delayMinutes: plan.delayMinutes,
      delayHours: Number((plan.delayMinutes / 60).toFixed(1)),
      estimatedSentAt: sentAt.toISOString(),
      estimatedDeliverAt: plan.deliverAt.toISOString(),
    };
  }
}
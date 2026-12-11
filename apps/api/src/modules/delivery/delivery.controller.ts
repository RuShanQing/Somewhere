import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import { DeliveryPreviewService } from './delivery-preview.service';
import { DeliveryPreviewQueryDto, DeliveryPreviewResponseDto } from './dto/delivery-preview.dto';

@ApiTags('delivery')
@Controller('delivery')
export class DeliveryController {
  constructor(private readonly previews: DeliveryPreviewService) {}

  @Get('preview')
  @ApiOperation({
    summary: '慢邮距离时效交互试算（公开只读）',
    description:
      '基于两城质心计算大圆距离与 12–120 小时预计送达时长；不关联用户或明信片，不返回经纬度。',
  })
  @ApiOkResponse({ type: DeliveryPreviewResponseDto, description: '试算结果' })
  @ApiUnprocessableEntityResponse({
    type: ErrorResponseDto,
    description: '城市 ID 缺失、不合法或不存在',
  })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto, description: '城市坐标异常，暂无法试算' })
  preview(@Query() query: DeliveryPreviewQueryDto): Promise<DeliveryPreviewResponseDto> {
    return this.previews.preview(query.originCityId, query.destinationCityId);
  }
}
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { AppError } from '../../common/errors/app-error';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import { CurrentUser } from '../../common/http/current-user.decorator';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { SessionGuard } from '../auth/guards/session.guard';
import { JourneyBatchQueryDto, JourneyTimelineQueryDto } from './dto/journey-query.dto';
import {
  JourneyTimelineDto,
  PassageJourneyDto,
  PassageJourneyListDto,
} from './dto/journey-response.dto';
import { JourneyService } from './journey.service';

const passageIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('journeys')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller()
export class JourneyController {
  constructor(private readonly journeys: JourneyService) {}

  @Get('passages/:id/journey')
  @ApiOperation({
    summary: '一段共途的旅程摘要',
    description: '只读；仅参与者可读，非参与者与不存在的共途都返回 404。不返回信件正文。',
  })
  @ApiOkResponse({ type: PassageJourneyDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async one(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
  ): Promise<PassageJourneyDto> {
    const journey = await this.journeys.read(id, user.id);
    if (!journey) {
      throw AppError.resourceNotAccessible();
    }
    return journey;
  }

  @Get('passages/:id/timeline')
  @ApiOperation({
    summary: '一段共途的关键事件时间轴',
    description:
      '只读；仅参与者可读。停泊与恢复只出现在本人视角，受限信件不产生事件，事件内部元数据不返回。',
  })
  @ApiOkResponse({ type: JourneyTimelineDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  async timeline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
    @Query() query: JourneyTimelineQueryDto,
  ): Promise<JourneyTimelineDto> {
    const timeline = await this.journeys.readTimeline(id, user.id, query.cursor ?? null, query.limit);
    if (!timeline) {
      throw AppError.resourceNotAccessible();
    }
    return timeline;
  }

  @Get('journeys')
  @ApiOperation({
    summary: '批量读取旅程摘要',
    description: '首屏卡片用；只返回本人参与的共途，其余 ID 静默省略。',
  })
  @ApiOkResponse({ type: PassageJourneyListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  async many(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: JourneyBatchQueryDto,
  ): Promise<PassageJourneyListDto> {
    const ids = query.passageIds.split(',').filter(Boolean);
    return { items: await this.journeys.readMany(ids, user.id) };
  }
}

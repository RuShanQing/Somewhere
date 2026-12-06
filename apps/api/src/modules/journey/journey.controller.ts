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
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import { JourneyBatchQueryDto, JourneyCursorQueryDto } from './dto/journey-query.dto';
import {
  JourneyTimelineDto,
  PassageJourneyDto,
  PassageJourneyListDto,
  PassageLineageDto,
} from './dto/journey-response.dto';
import { JourneyService } from './journey.service';

const passageIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('journeys')
@ApiCookieAuth()
@UseGuards(UserAuthGuard)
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
    @Query() query: JourneyCursorQueryDto,
  ): Promise<JourneyTimelineDto> {
    const timeline = await this.journeys.readTimeline(id, user.id, query.cursor ?? null, query.limit);
    if (!timeline) {
      throw AppError.resourceNotAccessible();
    }
    return timeline;
  }

  @Get('passages/:id/lineage')
  @ApiOperation({
    summary: '一段共途的续程序列',
    description:
      '只读；沿真实续程关联双向展开。任一侧遇到无权访问的段落就截断，不返回该段任何字段。',
  })
  @ApiOkResponse({ type: PassageLineageDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  async lineage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
    @Query() query: JourneyCursorQueryDto,
  ): Promise<PassageLineageDto> {
    const lineage = await this.journeys.readLineage(id, user.id, query.cursor ?? null, query.limit);
    if (!lineage) {
      throw AppError.resourceNotAccessible();
    }
    return lineage;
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

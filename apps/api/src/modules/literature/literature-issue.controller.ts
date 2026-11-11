import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import {
  LiteratureCalendarQueryDto,
  LiteratureRecentQueryDto,
} from './dto/literature-issue.dto';
import {
  LiteratureCalendarDto,
  LiteratureIssueDto,
  LiteratureRecentIssuesDto,
} from './dto/literature-issue-response.dto';
import { LiteratureRotationService } from './literature-rotation.service';

/**
 * 文学期刊读取：匿名只读。
 *
 * 当前/历史/日历/最近都不返回正文；未来日期直接 404。
 * 生成与替补只发生在 Worker，读取不会重新洗牌。
 */
@ApiTags('literature')
@Controller('literature/issues')
export class LiteratureIssueController {
  constructor(private readonly rotation: LiteratureRotationService) {}

  @Get('current')
  @Header('Cache-Control', 'no-store, max-age=0')
  @ApiOperation({ summary: '当前 UTC 日期期刊' })
  @ApiOkResponse({ type: LiteratureIssueDto })
  current(): Promise<LiteratureIssueDto> {
    return this.rotation.current();
  }

  @Get('recent')
  @Header('Cache-Control', 'no-store, max-age=0')
  @ApiOperation({ summary: '最近期刊（含当前日期）' })
  @ApiOkResponse({ type: LiteratureRecentIssuesDto })
  recent(@Query() query: LiteratureRecentQueryDto): Promise<LiteratureRecentIssuesDto> {
    return this.rotation.recent(query.limit ?? 7);
  }

  @Get('calendar')
  @Header('Cache-Control', 'no-store, max-age=0')
  @ApiOperation({ summary: '指定 UTC 月份的文学日历' })
  @ApiOkResponse({ type: LiteratureCalendarDto })
  calendar(@Query() query: LiteratureCalendarQueryDto): Promise<LiteratureCalendarDto> {
    return this.rotation.calendar(query.month);
  }

  @Get(':date')
  @Header('Cache-Control', 'no-store, max-age=0')
  @ApiOperation({ summary: '指定日期的历史期刊' })
  @ApiOkResponse({ type: LiteratureIssueDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  byDate(@Param('date') date: string): Promise<LiteratureIssueDto> {
    return this.rotation.byDate(date);
  }
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/http/current-user.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { Roles } from '../../common/http/roles.decorator';
import { RolesGuard } from '../../common/http/roles.guard';
import { SessionGuard } from '../auth/guards/session.guard';
import { ReportDecisionDto, ReportListQueryDto } from './dto/report.dto';
import {
  ReportDecisionResponseDto,
  ReportListDto,
} from './dto/report-response.dto';
import { ReportService } from './report.service';

const reportIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('moderation')
@ApiCookieAuth()
@Controller('moderation')
@UseGuards(SessionGuard, RolesGuard)
@Roles('MODERATOR')
export class ReportsModerationController {
  constructor(private readonly reports: ReportService) {}

  @Get('reports')
  @ApiOperation({
    summary: '公开故事举报队列',
    description:
      '仅 ADMIN；只返回公开故事与举报最小字段，不读取私人明信片、共途、日记或个人记忆。默认只看待处理。',
  })
  @ApiOkResponse({ type: ReportListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  list(@Query() query: ReportListQueryDto): Promise<ReportListDto> {
    return this.reports.list(query);
  }

  @Post('reports/:id/decision')
  @HttpCode(200)
  @ApiOperation({
    summary: '驳回举报或下架被举报故事',
    description:
      '仅 ADMIN；DISMISS 只关闭举报，REMOVE_STORY 复用故事下架事务。管理员不能处理针对自己故事的举报。',
  })
  @ApiOkResponse({ type: ReportDecisionResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  decide(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', reportIdPipe) id: string,
    @Body() dto: ReportDecisionDto,
  ): Promise<ReportDecisionResponseDto> {
    return this.reports.decide(user, id, dto);
  }
}

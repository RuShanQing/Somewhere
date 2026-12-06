import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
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
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import {
  CreatePenpalPassageDto,
  PenpalConsentDto,
} from './dto/penpal.dto';
import {
  PenpalConsentResultDto,
  PenpalOverviewDto,
} from './dto/penpal-response.dto';
import { PenpalService } from './penpal.service';

const counterpartIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('penpals')
@ApiCookieAuth()
@Controller('penpals')
@UseGuards(UserAuthGuard)
export class PenpalsController {
  constructor(private readonly penpals: PenpalService) {}

  @Get()
  @ApiOperation({
    summary: '我的信友关系',
    description:
      '只返回本人视角的已建立信友、收到的请求与发出的请求；不返回对方是否撤销、日期或邮箱。',
  })
  @ApiOkResponse({ type: PenpalOverviewDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  list(@CurrentUser() user: AuthenticatedUser): Promise<PenpalOverviewDto> {
    return this.penpals.list(user);
  }

  @Post('consent')
  @HttpCode(200)
  @ApiOperation({
    summary: '记录本人持续通信意愿',
    description:
      '必须与对方至少完成过一段共途；双方分别同意后才是有效信友。重复调用幂等。',
  })
  @ApiOkResponse({ type: PenpalConsentResultDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  consent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PenpalConsentDto,
  ): Promise<PenpalConsentResultDto> {
    return this.penpals.consent(user, dto.counterpartId);
  }

  @Post(':counterpartId/passages')
  @HttpCode(201)
  @ApiOperation({
    summary: '有效信友直开新共途',
    description:
      '仅 ACTIVE 信友且对方开放接信、无封锁；直接创建进行中的新共途（同对最多 3 段 ACTIVE）。可选承接已结束旧共途、可选随建程寄出首封信；首信在送达前对收件人保持全链路在途隔离。',
  })
  // 响应复用 PassageModule 的 PassageSummaryDto；用 $ref 避免跨模块 DTO 导入。
  @ApiCreatedResponse({ schema: { $ref: '#/components/schemas/PassageSummaryDto' } })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  startPassage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('counterpartId', counterpartIdPipe) counterpartId: string,
    @Body() dto: CreatePenpalPassageDto,
  ) {
    return this.penpals.startPassage(user, counterpartId, dto);
  }

  @Delete(':counterpartId/consent')
  @HttpCode(204)
  @ApiOperation({
    summary: '撤销本人持续通信许可',
    description:
      '只撤销本人意愿；收到请求时也可用它关闭请求。重复调用幂等，不删除历史。',
  })
  @ApiNoContentResponse({ description: '已撤销或本来不存在' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('counterpartId', counterpartIdPipe) counterpartId: string,
  ): Promise<void> {
    await this.penpals.revoke(user, counterpartId);
  }
}

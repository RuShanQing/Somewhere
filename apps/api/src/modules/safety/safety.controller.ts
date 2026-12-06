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
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/http/current-user.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import { BlockUserDto } from './dto/block.dto';
import { BlockedUserDto, BlockListDto } from './dto/block-response.dto';
import { CreateReportDto } from './dto/report.dto';
import { MyReportListDto, ReportCreatedDto } from './dto/report-response.dto';
import { ReportService } from './report.service';
import { SafetyService } from './safety.service';

const userIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('safety')
@ApiCookieAuth()
@Controller('safety')
@UseGuards(UserAuthGuard)
export class SafetyController {
  constructor(
    private readonly safety: SafetyService,
    private readonly reports: ReportService,
  ) {}

  @Post('reports')
  @HttpCode(201)
  @ApiOperation({
    summary: '举报公开城市故事或本人已送达的私人明信片',
    description:
      '支持 targetType=STORY 与 POSTCARD。STORY 只接受已审核公开故事，举报不自动隐藏故事；' +
      'POSTCARD 只接受本人已送达来信，提交瞬间冻结 300 字证据（30 天有效期）。',
  })
  @ApiCreatedResponse({ type: ReportCreatedDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  report(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateReportDto,
  ): Promise<ReportCreatedDto> {
    return this.reports.create(user, dto);
  }

  @Get('reports/mine')
  @ApiOperation({
    summary: '我提交的举报',
    description:
      '只返回本人举报的状态摘要（id/targetType/reason/status/resolutionAction/createdAt/resolvedAt），' +
      '按创建时间倒序，默认最多返回最近 50 条；' +
      '不返回补充说明、证据正文、目标内容或操作管理员。',
  })
  @ApiOkResponse({ type: MyReportListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  listMine(@CurrentUser() user: AuthenticatedUser): Promise<MyReportListDto> {
    return this.reports.listMine(user);
  }

  @Get('blocks')
  @ApiOperation({
    summary: '我发起的封锁',
    description: '只返回本人主动封锁的用户；不返回谁封锁了我，也不返回邮箱。',
  })
  @ApiOkResponse({ type: BlockListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  list(@CurrentUser() user: AuthenticatedUser): Promise<BlockListDto> {
    return this.safety.list(user);
  }

  @Post('blocks')
  @HttpCode(200)
  @ApiOperation({
    summary: '封锁用户',
    description: '封锁后新的通信行为被拒绝；重复调用幂等。不能封锁自己。',
  })
  @ApiOkResponse({ type: BlockedUserDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  block(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: BlockUserDto,
  ): Promise<BlockedUserDto> {
    return this.safety.block(user, dto.userId);
  }

  @Delete('blocks/:userId')
  @HttpCode(204)
  @ApiOperation({
    summary: '解除本人发起的封锁',
    description: '只能解除本人发起的封锁；重复调用幂等。',
  })
  @ApiNoContentResponse({ description: '已解除或本来不存在' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async unblock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', userIdPipe) targetUserId: string,
  ): Promise<void> {
    await this.safety.unblock(user, targetUserId);
  }
}

import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/http/current-user.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import {
  CreateEncounterInvitationDto,
  DailyEncountersDto,
  EncounterInvitationResultDto,
} from './dto/encounter.dto';
import { EncounterService } from './encounter.service';

@ApiTags('encounters')
@ApiCookieAuth()
@Controller('encounters')
@UseGuards(UserAuthGuard)
export class EncounterController {
  constructor(private readonly encounters: EncounterService) {}

  @Get('daily')
  @ApiOperation({ summary: '每日相遇推荐', description: '本人；每日最多 3 张，当日固定；休眠时 active=false。' })
  @ApiOkResponse({ type: DailyEncountersDto, description: '今日推荐' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '未登录' })
  daily(@CurrentUser() user: AuthenticatedUser): Promise<DailyEncountersDto> {
    return this.encounters.getDaily(user);
  }

  @Post('invitations')
  @ApiOperation({ summary: '从推荐卡发起共途邀请', description: '目标须为当日推荐卡；复用邀请状态机与限额。' })
  @ApiCreatedResponse({ type: EncounterInvitationResultDto, description: '创建的邀请' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '未登录' })
  createInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEncounterInvitationDto,
  ): Promise<EncounterInvitationResultDto> {
    return this.encounters.createInvitation(user, dto);
  }
}
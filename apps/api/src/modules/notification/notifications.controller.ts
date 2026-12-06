import {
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
  ApiCookieAuth,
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
  NotificationDismissResponseDto,
  NotificationListDto,
  NotificationListQueryDto,
  NotificationUnreadCountDto,
} from './dto/notification.dto';
import { NotificationService } from './notification.service';

const notificationIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('notifications')
@ApiCookieAuth()
@Controller('notifications')
@UseGuards(UserAuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  @ApiOperation({
    summary: '我的站内通知',
    description:
      '只返回本人已到释放时间的通知（deliverAfter 为空或已到期），按创建时间倒序；不包含信件正文、寄件人、昵称、城市或坐标。',
  })
  @ApiOkResponse({ type: NotificationListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: NotificationListQueryDto,
  ): Promise<NotificationListDto> {
    return this.notifications.list(user, query);
  }

  @Get('unread-count')
  @ApiOperation({
    summary: '未读通知数量',
    description: '只统计本人未标记已处理且已到释放时间的通知，用于页头未读红点。',
  })
  @ApiOkResponse({ type: NotificationUnreadCountDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  unreadCount(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<NotificationUnreadCountDto> {
    return this.notifications.unreadCount(user);
  }

  @Post(':id/dismiss')
  @HttpCode(200)
  @ApiOperation({
    summary: '标记一条通知已处理',
    description:
      '幂等；已处理的通知保留首次处理时间；他人、不存在或未到释放时间统一 404。',
  })
  @ApiOkResponse({ type: NotificationDismissResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  dismiss(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', notificationIdPipe) id: string,
  ): Promise<NotificationDismissResponseDto> {
    return this.notifications.dismiss(user, id);
  }
}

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
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentAdmin } from '../../common/http/current-admin.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AdminContext } from '../../common/http/request.types';
import { AdminUsersService } from './admin-users.service';
import {
  IssueRestrictionDto,
  LiftRestrictionDto,
  RestrictionOrderDto,
  UserRestrictionsDto,
} from './dto/account-restriction.dto';
import { AdminUserListDto, AdminUserListQueryDto } from './dto/admin-user.dto';
import { AdminAuthGuard } from './guards/admin-auth.guard';

const idPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('admin')
@ApiCookieAuth('admin_token')
@Controller('admin')
@UseGuards(AdminAuthGuard)
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get('users')
  @ApiOperation({
    summary: '按 ID 或昵称查找前台用户',
    description:
      '管理台凭据即可访问；只返回 id / nickname / createdAt，不返回 email、掩码邮箱或邮箱域名。留空 query 时浏览最新用户。',
  })
  @ApiOkResponse({ type: AdminUserListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listUsers(@Query() query: AdminUserListQueryDto): Promise<AdminUserListDto> {
    return this.users.listUsers(query);
  }

  @Get('users/:id/restrictions')
  @ApiOperation({
    summary: '用户能力限制单：当前有效 + 完整历史',
    description:
      '脱敏只读：类型、规范原因码、生效/到期/解除时间、解除原因与操作管理员 ID/显示名；不返回邮箱或私人内容。',
  })
  @ApiOkResponse({ type: UserRestrictionsDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: '用户不存在' })
  getRestrictions(@Param('id', idPipe) id: string): Promise<UserRestrictionsDto> {
    return this.users.getRestrictions(id);
  }

  @Post('users/:id/restrictions')
  @HttpCode(201)
  @ApiOperation({
    summary: '签发能力限制单',
    description:
      '三类限制正交叠加，只插入新行不覆盖历史；签发即生效的 INVITE_RESTRICTED / LOGIN_SUSPENDED 同事务作废该用户待回应发出邀请并退回托管草稿，不中断已在邮路的普通在途明信片。',
  })
  @ApiCreatedResponse({ type: RestrictionOrderDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: '用户不存在' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  issueRestriction(
    @CurrentAdmin() admin: AdminContext,
    @Param('id', idPipe) id: string,
    @Body() dto: IssueRestrictionDto,
  ): Promise<RestrictionOrderDto> {
    return this.users.issueRestriction(admin, id, dto);
  }

  @Post('restrictions/:id/lift')
  @HttpCode(200)
  @ApiOperation({
    summary: '留痕提前解除有效限制单',
    description:
      '必填解除原因；只追加 liftedAt / liftedReason / liftedByAdminId，原签发字段不可篡改。已解除或已失效返回 409。',
  })
  @ApiOkResponse({ type: RestrictionOrderDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: '限制单不存在' })
  @ApiConflictResponse({ type: ErrorResponseDto, description: '已解除或已失效' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  liftRestriction(
    @CurrentAdmin() admin: AdminContext,
    @Param('id', idPipe) id: string,
    @Body() dto: LiftRestrictionDto,
  ): Promise<RestrictionOrderDto> {
    return this.users.liftRestriction(admin, id, dto);
  }
}
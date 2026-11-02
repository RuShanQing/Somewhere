import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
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
import {
  AdminUserDto,
  AdminUserListDto,
  AdminUserListQueryDto,
  RoleChangeListDto,
  RoleChangeListQueryDto,
  UpdateUserRoleDto,
} from './dto/admin-user.dto';
import { SessionGuard } from './guards/session.guard';
import { RoleService } from './role.service';

const userIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('admin')
@ApiCookieAuth()
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMIN')
export class AdminUsersController {
  constructor(private readonly roles: RoleService) {}

  @Get('users')
  @ApiOperation({
    summary: '按 ID 或昵称查找用户',
    description:
      '仅 ADMIN；只返回 id / nickname / role / createdAt，不返回 email、掩码邮箱或邮箱域名。留空 query 时浏览最新用户。',
  })
  @ApiOkResponse({ type: AdminUserListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listUsers(@Query() query: AdminUserListQueryDto): Promise<AdminUserListDto> {
    return this.roles.listUsers(query);
  }

  @Patch('users/:id/role')
  @HttpCode(200)
  @ApiOperation({
    summary: '修改用户角色',
    description:
      '仅 ADMIN；不能修改自己的角色，不能降级最后一名 ADMIN；重复设置同一角色幂等。变更与审计同事务写入。',
  })
  @ApiOkResponse({ type: AdminUserDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  updateRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', userIdPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
  ): Promise<AdminUserDto> {
    return this.roles.updateRole(user, id, dto);
  }

  @Get('role-changes')
  @ApiOperation({
    summary: '角色变更审计',
    description:
      '仅 ADMIN；按时间倒序游标分页。只追加，不提供修改或删除入口；不返回 email 或私人内容。',
  })
  @ApiOkResponse({ type: RoleChangeListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listRoleChanges(@Query() query: RoleChangeListQueryDto): Promise<RoleChangeListDto> {
    return this.roles.listRoleChanges(query);
  }
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { AdminRoles } from '../../common/http/admin-roles.decorator';
import { AdminRolesGuard } from '../../common/http/admin-roles.guard';
import { CurrentAdmin } from '../../common/http/current-admin.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AdminContext } from '../../common/http/request.types';
import { AdminAccountsService } from './admin-accounts.service';
import {
  AdminAccountDto,
  AdminAccountListDto,
  CreateAdminAccountDto,
  UpdateAdminAccountDto,
} from './dto/admin-account.dto';
import { AdminAuthGuard } from './guards/admin-auth.guard';

const accountIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('admin')
@ApiCookieAuth('admin_token')
@Controller('admin/accounts')
@UseGuards(AdminAuthGuard, AdminRolesGuard)
@AdminRoles('SUPER_ADMIN')
export class AdminAccountsController {
  constructor(private readonly accounts: AdminAccountsService) {}

  @Get()
  @ApiOperation({
    summary: '管理员账号池列表',
    description: '仅 SUPER_ADMIN；返回 id / displayName / role / isActive / createdAt，不返回 email。',
  })
  @ApiOkResponse({ type: AdminAccountListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto, description: 'CONTENT_MODERATOR 无权访问' })
  list(): Promise<AdminAccountListDto> {
    return this.accounts.list();
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: '创建管理员账号',
    description: '仅 SUPER_ADMIN；邮箱池内唯一，密码只存 Argon2id 哈希；创建与 CREATE 审计同事务。',
  })
  @ApiCreatedResponse({ type: AdminAccountDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: '邮箱已存在，不暴露邮箱本身' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  create(
    @CurrentAdmin() admin: AdminContext,
    @Body() dto: CreateAdminAccountDto,
  ): Promise<AdminAccountDto> {
    return this.accounts.create(admin, dto);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({
    summary: '调整管理员角色 / 启用状态',
    description:
      '仅 SUPER_ADMIN；不能停用或降级自己，不能停用或降级最后一名启用的 SUPER_ADMIN；重复提交相同状态幂等且不新增审计；变更与审计同事务。',
  })
  @ApiOkResponse({ type: AdminAccountDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  update(
    @CurrentAdmin() admin: AdminContext,
    @Param('id', accountIdPipe) id: string,
    @Body() dto: UpdateAdminAccountDto,
  ): Promise<AdminAccountDto> {
    return this.accounts.update(admin, id, dto);
  }
}
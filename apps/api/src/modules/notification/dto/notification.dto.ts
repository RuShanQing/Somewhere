import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_PAGE_DEFAULT,
  NOTIFICATION_PAGE_MAX,
  NOTIFICATION_TARGET_TYPES,
  type NotificationKind,
  type NotificationTargetType,
} from '../domain/notification';

export class NotificationListQueryDto {
  @ApiPropertyOptional({ description: '上一页返回的游标' })
  @IsOptional()
  @IsString({ message: '游标必须是字符串' })
  cursor?: string;

  @ApiPropertyOptional({
    description: `每页数量，1–${NOTIFICATION_PAGE_MAX}，默认 ${NOTIFICATION_PAGE_DEFAULT}`,
    minimum: 1,
    maximum: NOTIFICATION_PAGE_MAX,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit 必须是整数' })
  @Min(1)
  @Max(NOTIFICATION_PAGE_MAX)
  limit?: number;
}

export class NotificationTargetDto {
  @ApiProperty({
    enum: NOTIFICATION_TARGET_TYPES,
    description:
      '目标类型：POSTCARD / STORY / ACCOUNT / PASSAGE / INVITATION / PENPAL / SHARED_SPACE / ANNUAL_VOLUME / DIARY / REPORT / NOTEBOOK_ENTRY 指向对应资源；SYSTEM 为脱敏系统提示（如受限通知），targetId 不指向任何真实资源',
  })
  type!: NotificationTargetType;

  @ApiProperty({
    description:
      '目标资源 ID（多态引用，无外键）；SYSTEM 类型为随机 UUID，不代表任何可访问资源',
  })
  id!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '仅 NOTEBOOK_ENTRY 且当前读者仍是书房成员时附带所属书房 ID，用于前端直达跳转',
  })
  spaceId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '仅 NOTEBOOK_ENTRY 且当前读者仍是书房成员时附带所属年册 ID，用于跨年册定位',
  })
  volumeId?: string | null;
}

export class NotificationDto {
  @ApiProperty({ description: '通知 ID' })
  id!: string;

  @ApiProperty({
    enum: NOTIFICATION_KINDS,
    description:
      '通知类型（13 种中性事件）；只返回已到释放时间的通知，POSTCARD_RESTRICTED 经服务端随机延迟窗口脱敏派发',
  })
  kind!: NotificationKind;

  @ApiProperty({ type: () => NotificationTargetDto })
  target!: NotificationTargetDto;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '标记已处理的时间；null 表示未读',
  })
  dismissedAt!: string | null;
}

export class NotificationListDto {
  @ApiProperty({ type: () => [NotificationDto] })
  items!: NotificationDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;

  @ApiProperty({ description: '本人未读通知数量' })
  unreadCount!: number;
}

export class NotificationUnreadCountDto {
  @ApiProperty({ description: '本人未读通知数量' })
  unreadCount!: number;
}

export class NotificationDismissResponseDto {
  @ApiProperty({ description: '通知 ID' })
  id!: string;

  @ApiProperty({ description: '标记已处理的时间（UTC ISO 8601）' })
  dismissedAt!: string;
}

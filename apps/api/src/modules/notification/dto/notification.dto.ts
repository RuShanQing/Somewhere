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
  @ApiProperty({ enum: NOTIFICATION_TARGET_TYPES, description: '目标类型；当前只有 POSTCARD' })
  type!: NotificationTargetType;

  @ApiProperty({ description: '目标 ID；当前为明信片 ID' })
  id!: string;
}

export class NotificationDto {
  @ApiProperty({ description: '通知 ID' })
  id!: string;

  @ApiProperty({ enum: NOTIFICATION_KINDS, description: '通知类型' })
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

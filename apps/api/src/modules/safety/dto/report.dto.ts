import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import {
  REPORT_REASONS,
  REPORT_RESOLUTIONS,
  REPORT_TARGET_TYPES,
  type ReportReason,
  type ReportResolution,
  type ReportTargetType,
} from '../domain/report';

export class CreateReportDto {
  @ApiProperty({
    description:
      '举报目标类型；STORY 为公开城市故事，POSTCARD 为本人收到的已送达明信片',
    enum: REPORT_TARGET_TYPES,
  })
  @IsIn(REPORT_TARGET_TYPES, { message: '举报目标类型不合法' })
  targetType!: ReportTargetType;

  @ApiProperty({ description: '目标 ID；故事必须当前公开，明信片必须是本人已收到的' })
  @IsUUID('4', { message: '目标 ID 不合法' })
  targetId!: string;

  @ApiProperty({
    description: '举报原因；只写入内部审核记录',
    enum: REPORT_REASONS,
  })
  @IsIn(REPORT_REASONS, { message: '举报原因不合法' })
  reason!: ReportReason;

  @ApiPropertyOptional({
    description: '补充说明；可省略，提供时 1–500 个 Unicode 字符',
    maxLength: 500,
  })
  @IsOptional()
  @IsString({ message: '补充说明必须是字符串' })
  details?: string;
}

export class ReportListQueryDto {
  @ApiPropertyOptional({
    description: '筛选状态；默认只看待处理，ALL 包含已处理',
    enum: ['OPEN', 'ALL'],
  })
  @IsOptional()
  @IsIn(['OPEN', 'ALL'], { message: '举报状态不合法' })
  status?: 'OPEN' | 'ALL';

  @ApiPropertyOptional({ description: '每页数量，1–50，默认 20', minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit 必须是整数' })
  @Min(1, { message: 'limit 至少为 1' })
  @Max(50, { message: 'limit 最多为 50' })
  limit?: number;

  @ApiPropertyOptional({ description: '偏移量，默认 0', minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'offset 必须是整数' })
  @Min(0, { message: 'offset 不能为负数' })
  offset?: number;

  @ApiPropertyOptional({
    type: Boolean,
    description: '是否按 (targetType, targetId) 聚合分诊返回；默认 false',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null
      ? undefined
      : value === true || value === 'true'
        ? true
        : value === false || value === 'false'
          ? false
          : value,
  )
  @IsBoolean({ message: 'grouped 必须是布尔值' })
  grouped?: boolean;
}

export class ReportDecisionDto {
  @ApiProperty({
    description:
      'DISMISS 只关闭举报；REMOVE_STORY 下架被举报故事；RESTRICT_POSTCARD 把被举报明信片置为受限',
    enum: REPORT_RESOLUTIONS,
  })
  @IsIn(REPORT_RESOLUTIONS, { message: '举报处理动作不合法' })
  action!: ReportResolution;
}

export class BatchReportDecisionDto {
  @ApiProperty({
    description: '聚合目标类型；STORY 为公开城市故事，POSTCARD 为私人明信片',
    enum: REPORT_TARGET_TYPES,
  })
  @IsIn(REPORT_TARGET_TYPES, { message: '举报目标类型不合法' })
  targetType!: ReportTargetType;

  @ApiProperty({ description: '目标 ID' })
  @IsUUID('4', { message: '目标 ID 不合法' })
  targetId!: string;

  @ApiProperty({
    description:
      'DISMISS 只关闭未决举报；REMOVE_STORY 下架被举报故事；RESTRICT_POSTCARD 把被举报明信片置为受限',
    enum: REPORT_RESOLUTIONS,
  })
  @IsIn(REPORT_RESOLUTIONS, { message: '举报处理动作不合法' })
  action!: ReportResolution;
}

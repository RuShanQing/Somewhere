import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';

/**
 * 二进制上传的查询参数：文件字节在请求体里，元信息在 query 里。
 * 不用 multipart 是为了零新增依赖，并避开 `application/json` 的 base64 放大与 100 KB 默认上限。
 */
export class UploadMediaQueryDto {
  @ApiProperty({ description: '展示用文件名；不参与存储路径', maxLength: 120 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 120)
  fileName!: string;

  @ApiProperty({ description: '必须先确认版权提示才可上传', example: true })
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  @Equals(true, { message: '需要确认版权提示' })
  copyrightConfirmed!: boolean;

  @ApiPropertyOptional({ description: '幂等请求键；重复提交只结算一次', format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  requestKey?: string;
}

export class CreateMediaTicketDto {
  @ApiProperty({ description: '媒体资产 ID', format: 'uuid' })
  @IsUUID('4')
  mediaId!: string;

  @ApiPropertyOptional({ description: '书页上下文 ID（必须为已发布条目）', format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  entryId?: string;

  @ApiPropertyOptional({ description: '隐藏附页 ID（必须已解锁且是指定接收人）', format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  surpriseId?: string;
}

export class MediaUploadResponseDto {
  @ApiProperty({ description: '稳定媒体 ID；内容 JSON 只保存它', format: 'uuid' })
  mediaId!: string;

  @ApiProperty({ description: 'PENDING / READY / QUARANTINED / FAILED', enum: ['PENDING', 'READY', 'QUARANTINED', 'FAILED'] })
  state!: string;

  @ApiProperty({ description: 'IMAGE / AUDIO，由服务端从字节探测', enum: ['IMAGE', 'AUDIO'] })
  kind!: string;

  @ApiProperty({ description: '服务端探测出的 MIME' })
  mimeType!: string;

  @ApiProperty({ description: '去元数据后的字节数' })
  byteSize!: number;

  @ApiPropertyOptional({ description: '可核对的时长（毫秒）；无法可靠推导时为 null', nullable: true })
  durationMs?: number | null;

  @ApiProperty({
    description:
      '真实像素缩放宽度；O-04 未批准留空时为 null，此时不生成缩略图，thumbnail 变体读取返回 404',
    type: Number,
    nullable: true,
  })
  thumbnailWidth!: number | null;

  @ApiProperty({ description: '是否经过真实音频转码（ffprobe 重新核对时长）' })
  transcoded!: boolean;

  @ApiProperty({
    description: '本地处理模式：FFMPEG / LOCAL_PASSTHROUGH / FAILED',
    enum: ['FFMPEG', 'LOCAL_PASSTHROUGH', 'FAILED'],
  })
  processing!: string;

  @ApiProperty({ description: '本地替身与扫描状态披露；不代表生产级安全扫描' })
  disclosure!: string;
}

export class MediaTicketResponseDto {
  @ApiProperty({ description: '稳定媒体 ID', format: 'uuid' })
  mediaId!: string;

  @ApiProperty({ description: '当前资产状态' })
  state!: string;

  @ApiProperty({ description: '访问决策；只有 ALLOWED 才可能签发短时票据' })
  decision!: string;

  @ApiProperty({ description: '短时票据；TTL 未批准时为 null', type: String, nullable: true })
  ticket!: string | null;

  @ApiProperty({ description: '本地替身与扫描状态披露' })
  disclosure!: string;
}

export class MediaQuotaDto {
  @ApiProperty({ description: '已结算字节数' })
  usedBytes!: number;

  @ApiProperty({ description: '已结算资产数' })
  assetCount!: number;

  @ApiProperty({ description: '每账号上限；O-04 未批准为 null', type: Number, nullable: true })
  limitBytes!: number | null;

  @ApiProperty({ description: '上限是否保持 OPEN（未批准）' })
  open!: boolean;
}

export class ReadMediaBytesQueryDto {
  @ApiPropertyOptional({ description: '书页上下文 ID（必须为已发布条目）', format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  entryId?: string;

  @ApiPropertyOptional({ description: '隐藏附页 ID（必须已解锁且是指定接收人）', format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  surpriseId?: string;

  @ApiPropertyOptional({
    description: '读取变体：original / thumbnail',
    enum: ['original', 'thumbnail'],
  })
  @IsOptional()
  @IsIn(['original', 'thumbnail'])
  variant?: 'original' | 'thumbnail';
}

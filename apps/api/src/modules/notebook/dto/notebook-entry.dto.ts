import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ENTRY_LIST_STATES,
  NOTEBOOK_ENTRY_KINDS,
} from '../domain/notebook-entry';

export class CreateNotebookEntryDto {
  @ApiProperty({ enum: NOTEBOOK_ENTRY_KINDS, description: '书内发布类型；不产生邮局寄送' })
  @IsIn(NOTEBOOK_ENTRY_KINDS)
  kind!: string;

  @ApiProperty({ description: '标题，去首尾空白后 1–120 字符' })
  @IsString()
  @Length(1, 120)
  title!: string;

  @ApiProperty({
    description: '受控结构化正文（schemaVersion=1）；服务端白名单校验并派生纯文本',
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  content!: Record<string, unknown>;

  @ApiPropertyOptional({ description: '可选事件日期（UTC ISO 8601），只作展示，不参与归章与排序' })
  @IsOptional()
  @IsISO8601()
  eventDate?: string;

  @ApiPropertyOptional({ description: 'ECHO 的来源条目 ID；DIARY / NOTE 不得携带' })
  @IsOptional()
  @IsUUID('4')
  parentEntryId?: string;
}

export class UpdateNotebookEntryDto {
  @ApiProperty({ description: '期望的行版本号；与服务端不一致返回 409' })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiPropertyOptional({ description: '新标题；不传表示不修改' })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  title?: string;

  @ApiPropertyOptional({
    description: '新受控结构化正文；不传表示不修改',
    type: 'object',
    additionalProperties: true,
  })
  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;
}

export class NotebookEntryListQueryDto {
  @ApiPropertyOptional({ enum: ENTRY_LIST_STATES, description: '默认 ALL；他人草稿始终不可见' })
  @IsOptional()
  @IsIn(ENTRY_LIST_STATES)
  state?: string;

  @ApiPropertyOptional({ description: '按派生的纯文本正文过滤，最多 80 字；不匹配他人草稿' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  query?: string;

  @ApiPropertyOptional({ description: '按章节稳定 ID 过滤' })
  @IsOptional()
  @IsUUID('4')
  chapterId?: string;
}

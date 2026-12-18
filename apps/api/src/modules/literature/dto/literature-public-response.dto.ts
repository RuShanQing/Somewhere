import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LITERARY_FORMS, type LiteraryFormValue } from '../domain/literature-form';
import { LITERARY_MOODS, type LiteraryMoodValue } from '../domain/literature-mood';
import {
  LITERATURE_SIMILAR_STRATEGIES,
  type LiteratureSimilarStrategy,
} from '../domain/literature-similarity';

/** 列表卡片：只含公开书目信息，不含正文、审批、路径或证据。 */
export class LiteratureCardDto {
  @ApiProperty({ description: '稳定作品 ID' })
  workId!: string;

  @ApiProperty({ description: '不可变版本 ID（只用于缓存与审计，不接受作为查询参数）' })
  versionId!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '作者' })
  authorName!: string;

  @ApiProperty({ enum: LITERARY_FORMS, description: '文体' })
  form!: LiteraryFormValue;

  @ApiProperty({ enum: LITERARY_MOODS, description: '心境' })
  mood!: LiteraryMoodValue;

  @ApiProperty({ description: '展示语言（BCP-47）' })
  displayLanguage!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '来源版本（书目信息）' })
  sourceEdition!: string | null;
}

/** 详情：加入正文与版本语言信息；仍不含审批、路径与证据。 */
export class LiteratureDetailDto extends LiteratureCardDto {
  @ApiPropertyOptional({ type: String, nullable: true, description: '原题' })
  originalTitle!: string | null;

  @ApiProperty({ description: '原文语言（BCP-47）' })
  originalLanguage!: string;

  @ApiProperty({ description: 'Markdown 正文；不含原始 HTML，渲染方必须按纯文本处理' })
  bodyMarkdown!: string;

  @ApiProperty({ description: '公开时间（UTC ISO 8601）' })
  publishedAt!: string;
}

export class LiteratureListDto {
  @ApiProperty({ type: () => [LiteratureCardDto] })
  items!: LiteratureCardDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标；没有更多时为 null' })
  nextCursor!: string | null;
}

export class LiteratureSimilarListDto {
  @ApiProperty({ type: () => [LiteratureCardDto], description: '至多 4 篇公开相似作品卡片' })
  items!: LiteratureCardDto[];

  @ApiProperty({
    enum: LITERATURE_SIMILAR_STRATEGIES,
    description: '相似推荐来源：STATIC_VECTOR（离线静态向量）或 TAG_FALLBACK（心境/文体回退）',
  })
  strategy!: LiteratureSimilarStrategy;
}

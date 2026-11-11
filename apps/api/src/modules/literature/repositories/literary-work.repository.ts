import { Injectable } from '@nestjs/common';
import type { LiteraryVersion, LiteraryWork } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { LiteratureContractError } from '../domain/literature-errors';
import type { LiteratureFrontMatter } from '../domain/literature-front-matter';

export interface CreateLiteraryWorkInput {
  frontMatter: LiteratureFrontMatter;
}

export interface AppendLiteraryVersionInput {
  frontMatter: LiteratureFrontMatter;
  contentHash: string;
  contentBody: string;
  sourcePath: string;
}

/**
 * 世界来信的唯一数据访问点。
 *
 * 只提供创建与读取：正文一旦写入不可更新，唯一允许的写操作是切换当前版本指针。
 * 审批、公开资格与期刊选择的写入留给后续任务，避免本任务提前固化业务流程。
 */
@Injectable()
export class LiteraryWorkRepository {
  constructor(private readonly prisma: PrismaService) {}

  findWorkByWorkId(workId: string): Promise<LiteraryWork | null> {
    return this.prisma.literaryWork.findUnique({ where: { workId } });
  }

  findVersionByHash(workId: string, contentHash: string): Promise<LiteraryVersion | null> {
    return this.prisma.literaryVersion.findUnique({
      where: { workId_contentHash: { workId, contentHash } },
    });
  }

  listVersions(workId: string): Promise<LiteraryVersion[]> {
    return this.prisma.literaryVersion.findMany({
      where: { workId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  createWork(input: CreateLiteraryWorkInput): Promise<LiteraryWork> {
    const { frontMatter } = input;
    return this.prisma.literaryWork.create({
      data: {
        workId: frontMatter.workId,
        title: frontMatter.title,
        originalTitle: frontMatter.originalTitle,
        authorName: frontMatter.author,
        originalLanguage: frontMatter.originalLanguage,
        displayLanguage: frontMatter.displayLanguage,
        form: frontMatter.form,
        mood: frontMatter.mood,
        summary: frontMatter.summary,
      },
    });
  }

  appendVersion(input: AppendLiteraryVersionInput): Promise<LiteraryVersion> {
    const { frontMatter } = input;
    return this.prisma.literaryVersion.create({
      data: {
        workId: frontMatter.workId,
        contentHash: input.contentHash,
        schemaVersion: frontMatter.schemaVersion,
        contentBody: input.contentBody,
        sourcePath: input.sourcePath,
        sourceEdition: frontMatter.sourceEdition,
        title: frontMatter.title,
        originalTitle: frontMatter.originalTitle,
        authorName: frontMatter.author,
        originalLanguage: frontMatter.originalLanguage,
        displayLanguage: frontMatter.displayLanguage,
        form: frontMatter.form,
        mood: frontMatter.mood,
        summary: frontMatter.summary,
      },
    });
  }

  /**
   * 切换作品当前版本。版本必须属于同一作品；正文与哈希不可随之改写。
   */
  promoteCurrentVersion(workId: string, versionId: string): Promise<LiteraryWork> {
    return this.prisma.$transaction(async (tx) => {
      const version = await tx.literaryVersion.findUnique({
        where: { id: versionId },
        select: { workId: true },
      });

      if (version === null || version.workId !== workId) {
        throw new LiteratureContractError(
          'LITERATURE_VERSION_RELATION_INVALID',
          '当前版本必须属于同一作品',
          { field: 'currentVersionId' },
        );
      }

      return tx.literaryWork.update({
        where: { workId },
        data: { currentVersionId: versionId },
      });
    });
  }
}

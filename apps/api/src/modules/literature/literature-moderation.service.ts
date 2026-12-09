import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AdminContext } from '../../common/http/request.types';
import { isGrantActive } from './domain/literature-visibility';
import type {
  LiteratureModerationActionDto,
  LiteratureModerationListQueryDto,
} from './dto/literature-moderation.dto';
import type {
  LiteratureModerationActionResponseDto,
  LiteratureModerationItemDto,
  LiteratureModerationListDto,
} from './dto/literature-moderation-response.dto';
import {
  LiteratureModerationRepository,
  type LiteratureModerationOutcome,
  type LiteratureModerationWorkRow,
} from './repositories/literature-moderation.repository';

const WORK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DEFAULT_TAKEDOWN_REASON = '管理员后台下架';
const DEFAULT_RESTORE_REASON = '管理员后台恢复上线';

/**
 * A-04 世界来信后台极简上下架。
 * 公开可见性仍由 literary_public_grants 唯一谓词决定；这里只切换授权并追加审计。
 */
@Injectable()
export class LiteratureModerationService {
  constructor(private readonly repository: LiteratureModerationRepository) {}

  async list(query: LiteratureModerationListQueryDto): Promise<LiteratureModerationListDto> {
    const now = new Date();
    const rows = await this.repository.listWorks(query.query);
    const versionIds = rows
      .map((row) => row.currentVersionId)
      .filter((id): id is string => id !== null);
    const withEmbedding = await this.repository.versionIdsWithEmbedding(versionIds);

    const items = rows
      .map((row) => this.toItem(row, withEmbedding, now))
      .filter((item) => query.status === undefined || item.status === query.status);
    return { items };
  }

  async takedown(
    admin: AdminContext,
    workId: string,
    dto: LiteratureModerationActionDto,
  ): Promise<LiteratureModerationActionResponseDto> {
    this.assertWorkId(workId);
    const outcome = await this.repository.takedown({
      workId,
      actorId: admin.id,
      reason: dto.reason?.trim() || DEFAULT_TAKEDOWN_REASON,
      now: new Date(),
    });
    return this.toActionResponse(outcome, 'TAKEN_DOWN', '这篇作品已经下架，不能重复下架');
  }

  async restore(
    admin: AdminContext,
    workId: string,
    dto: LiteratureModerationActionDto,
  ): Promise<LiteratureModerationActionResponseDto> {
    this.assertWorkId(workId);
    const outcome = await this.repository.restore({
      workId,
      actorId: admin.id,
      reason: dto.reason?.trim() || DEFAULT_RESTORE_REASON,
      now: new Date(),
    });
    return this.toActionResponse(outcome, 'ONLINE', '这篇作品已经上线，不能重复恢复');
  }

  private assertWorkId(workId: string): void {
    if (!WORK_ID_PATTERN.test(workId) || workId.length > 80) {
      throw AppError.notFound();
    }
  }

  private toActionResponse(
    outcome: LiteratureModerationOutcome,
    status: 'ONLINE' | 'TAKEN_DOWN',
    conflictMessage: string,
  ): LiteratureModerationActionResponseDto {
    if (outcome.kind === 'NOT_FOUND') {
      throw AppError.notFound();
    }
    if (outcome.kind === 'CONFLICT') {
      throw AppError.literatureStateConflict(conflictMessage);
    }
    return {
      workId: outcome.workId,
      status,
      isTakenDown: status === 'TAKEN_DOWN',
      revokedAt: outcome.revokedAt?.toISOString() ?? null,
      updatedAt: outcome.updatedAt.toISOString(),
    };
  }

  private toItem(
    row: LiteratureModerationWorkRow,
    withEmbedding: ReadonlySet<string>,
    now: Date,
  ): LiteratureModerationItemDto {
    const version = row.currentVersion;
    const grant = version?.publicGrant ?? null;
    const online = grant !== null && isGrantActive(grant, now);
    return {
      workId: row.workId,
      title: row.title,
      authorName: row.authorName,
      form: row.form,
      mood: row.mood,
      publicDomainBasis: row.publicDomainBasis,
      licenseRef: row.licenseRef,
      publishDate: row.publishDate,
      status: online ? 'ONLINE' : 'TAKEN_DOWN',
      isTakenDown: !online,
      hasStaticEmbedding: version !== null && withEmbedding.has(version.id),
      currentVersionId: row.currentVersionId ?? '',
      revokedAt: grant?.revokedAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
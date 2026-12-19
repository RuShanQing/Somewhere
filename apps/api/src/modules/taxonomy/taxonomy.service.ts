import { Injectable } from '@nestjs/common';
import type { PlatformTaxonomy } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AdminContext } from '../../common/http/request.types';
import {
  normalizeAndValidateCode,
  normalizeAndValidateLabel,
  validateSortOrder,
} from './domain/taxonomy';
import type {
  AdminTaxonomyItemDto,
  AdminTaxonomyListDto,
  AdminTaxonomyListQueryDto,
  CreateTaxonomyItemDto,
  PublicTaxonomyItemDto,
  PublicTaxonomyResponseDto,
  UpdateTaxonomyItemDto,
} from './dto/taxonomy.dto';
import { TaxonomyRepository } from './repositories/taxonomy.repository';

@Injectable()
export class TaxonomyService {
  constructor(private readonly taxonomies: TaxonomyRepository) {}

  async listPublic(): Promise<PublicTaxonomyResponseDto> {
    const rows = await this.taxonomies.listActive();
    const topics: PublicTaxonomyItemDto[] = [];
    const languages: PublicTaxonomyItemDto[] = [];
    for (const row of rows) {
      const item: PublicTaxonomyItemDto = {
        id: row.id,
        kind: row.kind,
        code: row.code,
        label: row.label,
        sortOrder: row.sortOrder,
      };
      if (row.kind === 'TOPIC') {
        topics.push(item);
      } else {
        languages.push(item);
      }
    }
    return { topics, languages };
  }

  async listAdmin(query: AdminTaxonomyListQueryDto): Promise<AdminTaxonomyListDto> {
    const rows = await this.taxonomies.listAll({
      kind: query.kind,
      isActive: query.isActive,
    });
    return { items: rows.map((row) => this.toAdminDto(row)) };
  }

  async create(admin: AdminContext, dto: CreateTaxonomyItemDto): Promise<AdminTaxonomyItemDto> {
    const errors: string[] = [];
    const codeResult = normalizeAndValidateCode(dto.kind, dto.code);
    if (!codeResult.ok) {
      errors.push(codeResult.error);
    }
    const labelResult = normalizeAndValidateLabel(dto.label);
    if (!labelResult.ok) {
      errors.push(labelResult.error);
    }
    let sortOrder: number | undefined;
    if (dto.sortOrder !== undefined) {
      const sortResult = validateSortOrder(dto.sortOrder);
      if (!sortResult.ok) {
        errors.push(sortResult.error);
      } else {
        sortOrder = sortResult.value;
      }
    }
    if (errors.length > 0 || !codeResult.ok || !labelResult.ok) {
      throw AppError.validation(errors);
    }

    const created = await this.taxonomies.createWithAudit({
      actorAdminId: admin.id,
      kind: dto.kind,
      code: codeResult.value,
      label: labelResult.value,
      sortOrder,
    });
    return this.toAdminDto(created);
  }

  async update(
    admin: AdminContext,
    id: string,
    dto: UpdateTaxonomyItemDto,
  ): Promise<AdminTaxonomyItemDto> {
    if (
      dto.label === undefined &&
      dto.isActive === undefined &&
      dto.sortOrder === undefined
    ) {
      throw AppError.validation(['body:empty']);
    }
    const errors: string[] = [];
    let label: string | undefined;
    if (dto.label !== undefined) {
      const labelResult = normalizeAndValidateLabel(dto.label);
      if (!labelResult.ok) {
        errors.push(labelResult.error);
      } else {
        label = labelResult.value;
      }
    }
    let sortOrder: number | undefined;
    if (dto.sortOrder !== undefined) {
      const sortResult = validateSortOrder(dto.sortOrder);
      if (!sortResult.ok) {
        errors.push(sortResult.error);
      } else {
        sortOrder = sortResult.value;
      }
    }
    if (errors.length > 0) {
      throw AppError.validation(errors);
    }

    const result = await this.taxonomies.updateWithAudit({
      id,
      actorAdminId: admin.id,
      label,
      isActive: dto.isActive,
      sortOrder,
    });
    if (result.status === 'NOT_FOUND') {
      throw AppError.notFound();
    }
    if (result.status === 'EMPTY') {
      throw AppError.validation(['body:empty']);
    }
    return this.toAdminDto(result.item);
  }

  private toAdminDto(row: PlatformTaxonomy): AdminTaxonomyItemDto {
    return {
      id: row.id,
      kind: row.kind,
      code: row.code,
      label: row.label,
      isActive: row.isActive,
      sortOrder: row.sortOrder,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

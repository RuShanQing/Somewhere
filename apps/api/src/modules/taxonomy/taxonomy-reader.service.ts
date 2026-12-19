import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TaxonomyRepository } from './repositories/taxonomy.repository';

export interface TaxonomyValidationSnapshot {
  activeTopics: string[];
  knownTopics: string[];
  activeLanguages: string[];
  knownLanguages: string[];
}

export interface DeprecatedTaxonomyLabels {
  topics: Array<{ code: string; label: string }>;
  languages: Array<{ code: string; label: string }>;
}

/**
 * 供 ProfileModule 等单向消费的只读词表读取口。
 * 不暴露管理台审计或写方法。
 */
@Injectable()
export class TaxonomyReader {
  constructor(private readonly taxonomies: TaxonomyRepository) {}

  getValidationSnapshot(tx?: Prisma.TransactionClient): Promise<TaxonomyValidationSnapshot> {
    return this.taxonomies.listAllCodesByKind(tx);
  }

  findInactiveByCodes(input: {
    topicCodes: readonly string[];
    languageCodes: readonly string[];
  }): Promise<DeprecatedTaxonomyLabels> {
    return this.taxonomies.findInactiveByCodes(input);
  }
}

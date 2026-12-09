import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mockEmbedding } from '../../src/modules/embedding/domain/mock-embedding';
import { LITERARY_FORMS } from '../../src/modules/literature/domain/literature-form';
import { LITERARY_MOODS } from '../../src/modules/literature/domain/literature-mood';
import {
  buildWorldLettersContentHash,
  validateWorldLettersSeedBank,
  worldLettersEmbeddingText,
  WORLD_LETTERS_VECTOR_DIM,
} from '../../src/modules/literature/domain/world-letters-seed';

const SEED_DIR = resolve(process.cwd(), 'prisma/seeds/world-letters');

function loadWorks(): Array<Record<string, unknown>> {
  return JSON.parse(readFileSync(resolve(SEED_DIR, 'works.json'), 'utf8'));
}

function loadEmbeddings(): Record<string, number[]> {
  return JSON.parse(readFileSync(resolve(SEED_DIR, 'static-embeddings.json'), 'utf8'));
}

describe('声明式公有领域种子库', () => {
  it('真实种子库在 30–60 篇范围内，workId 唯一且覆盖全部心境与体裁', () => {
    const works = loadWorks();
    const entries = validateWorldLettersSeedBank(works, loadEmbeddings());

    expect(entries.length).toBeGreaterThanOrEqual(30);
    expect(entries.length).toBeLessThanOrEqual(60);
    expect(new Set(entries.map((entry) => entry.workId)).size).toBe(entries.length);
    expect(new Set(entries.map((entry) => entry.mood))).toEqual(new Set(LITERARY_MOODS));
    expect(new Set(entries.map((entry) => entry.form))).toEqual(new Set(LITERARY_FORMS));
    for (const entry of entries) {
      expect(entry.workId).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(entry.workId.length).toBeLessThanOrEqual(80);
      expect(entry.displayLanguage).toBe(entry.originalLanguage);
      expect(['zh-Hans', 'en']).toContain(entry.displayLanguage);
    }
  });

  it('每篇都有非空公有领域依据、许可与发表年代，正文安全且哈希确定', () => {
    const entries = validateWorldLettersSeedBank(loadWorks(), loadEmbeddings());
    for (const entry of entries) {
      expect(entry.publicDomainBasis.length).toBeGreaterThan(0);
      expect(entry.publicDomainBasis.length).toBeLessThanOrEqual(240);
      expect(entry.licenseRef.length).toBeGreaterThan(0);
      expect(entry.licenseRef.length).toBeLessThanOrEqual(200);
      expect(entry.publishDate.length).toBeGreaterThan(0);
      expect(entry.publishDate.length).toBeLessThanOrEqual(40);
      expect(entry.summary.length).toBeGreaterThan(0);
      expect(entry.summary.length).toBeLessThanOrEqual(280);
      expect(entry.body).not.toMatch(/<[A-Za-z!/][^>]*>/);
      expect(entry.body.trim().length).toBeGreaterThan(0);
      expect(entry.contentHash).toMatch(/^[0-9a-f]{64}$/);
      expect(entry.contentHash).toBe(buildWorldLettersContentHash(entry.body));
    }
  });

  it('静态向量是 1536 维有限非零单位向量，且与确定性离线算法一致', () => {
    const works = loadWorks();
    const embeddings = loadEmbeddings();
    const entries = validateWorldLettersSeedBank(works, embeddings);

    expect(Object.keys(embeddings).sort()).toEqual(entries.map((entry) => entry.workId).sort());
    for (const entry of entries) {
      const vector = embeddings[entry.workId]!;
      expect(vector).toHaveLength(WORLD_LETTERS_VECTOR_DIM);
      let norm = 0;
      for (const value of vector) {
        expect(Number.isFinite(value)).toBe(true);
        norm += value * value;
      }
      expect(norm).toBeGreaterThan(0);
      expect(Math.abs(Math.sqrt(norm) - 1)).toBeLessThan(1e-3);

      // 离线落盘值 = 仓库确定性算法输出保留 5 位小数；逐分量误差不超过半个最小位。
      const expected = mockEmbedding(worldLettersEmbeddingText(entry));
      for (let i = 0; i < vector.length; i += 1) {
        expect(Math.abs(vector[i]! - expected[i]!)).toBeLessThanOrEqual(5.001e-6);
      }
    }
  });

  it('拒绝条目数越界、重复 workId 与非法 workId', () => {
    const works = loadWorks();
    const embeddings = loadEmbeddings();
    expect(() => validateWorldLettersSeedBank(works.slice(0, 29), embeddings)).toThrow(
      /30–60/,
    );
    expect(() =>
      validateWorldLettersSeedBank([...works, works[0]], embeddings),
    ).toThrow(/重复/);
    const badId = works.map((work, index) =>
      index === 0 ? { ...work, workId: 'Bad_Work_ID' } : work,
    );
    expect(() => validateWorldLettersSeedBank(badId, embeddings)).toThrow(/workId/);
  });

  it('拒绝缺失公有领域元信息、语言不一致与含 HTML 的正文', () => {
    const works = loadWorks();
    const embeddings = loadEmbeddings();
    const mutate = (key: string, value: unknown) =>
      works.map((work, index) => (index === 0 ? { ...work, [key]: value } : work));

    expect(() => validateWorldLettersSeedBank(mutate('public_domain_basis', ''), embeddings)).toThrow(
      /public_domain_basis/,
    );
    expect(() => validateWorldLettersSeedBank(mutate('license_ref', null), embeddings)).toThrow(
      /license_ref/,
    );
    expect(() => validateWorldLettersSeedBank(mutate('publish_date', '  '), embeddings)).toThrow(
      /publish_date/,
    );
    expect(() =>
      validateWorldLettersSeedBank(mutate('displayLanguage', 'en'), embeddings),
    ).toThrow(/displayLanguage/);
    expect(() =>
      validateWorldLettersSeedBank(mutate('body', '正文<script>alert(1)</script>'), embeddings),
    ).toThrow(/HTML/);
  });

  it('拒绝维度错误、零向量、非有限数与未知作品的向量', () => {
    const works = loadWorks();
    const embeddings = loadEmbeddings();
    const firstId = works[0]!.workId as string;

    expect(() =>
      validateWorldLettersSeedBank(works, { ...embeddings, [firstId]: [0.1, 0.2] }),
    ).toThrow(/1536/);
    expect(() =>
      validateWorldLettersSeedBank(works, {
        ...embeddings,
        [firstId]: new Array(WORLD_LETTERS_VECTOR_DIM).fill(0),
      }),
    ).toThrow(/零向量/);
    const withNaN = [...embeddings[firstId]!];
    withNaN[3] = Number.NaN;
    expect(() =>
      validateWorldLettersSeedBank(works, { ...embeddings, [firstId]: withNaN }),
    ).toThrow(/非有限数/);
    const notUnit = embeddings[firstId]!.map((value) => value * 2);
    expect(() =>
      validateWorldLettersSeedBank(works, { ...embeddings, [firstId]: notUnit }),
    ).toThrow(/单位向量/);
    expect(() =>
      validateWorldLettersSeedBank(works, { ...embeddings, 'unknown-work': embeddings[firstId] }),
    ).toThrow(/未知作品/);
    const missing = { ...embeddings };
    delete missing[firstId];
    expect(() => validateWorldLettersSeedBank(works, missing)).toThrow(/缺少离线静态向量/);
  });
});
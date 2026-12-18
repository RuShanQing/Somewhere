import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedWorldLetters } from '../../scripts/seed-world-letters.mts';
import { EmbeddingService } from '../../src/modules/embedding/embedding.service';
import type { LiteraryFormValue } from '../../src/modules/literature/domain/literature-form';
import type { LiteraryMoodValue } from '../../src/modules/literature/domain/literature-mood';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface SeedWorkOptions {
  workId: string;
  title?: string;
  body?: string;
  form?: LiteraryFormValue;
  mood?: LiteraryMoodValue;
  grantedAt?: Date;
  expiresAt?: Date | null;
  revokedAt?: Date | null;
  createGrant?: boolean;
  setAsCurrent?: boolean;
  vectorWeights?: [number, number, number, number];
  rawVectorLiteral?: string;
}

function unitVectorLiteral(weights: [number, number, number, number]): string {
  const norm = Math.hypot(...weights);
  if (norm === 0) {
    return `[${new Array<number>(1536).fill(0).join(',')}]`;
  }
  const vec = new Array<number>(1536).fill(0);
  for (let i = 0; i < weights.length; i += 1) {
    vec[i] = weights[i]! / norm;
  }
  return `[${vec.join(',')}]`;
}

function sha256(value: string): string {
  return createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

describe('世界来信离线静态相似推荐与心境/文体筛选（ROLES-P1-04 / U-10）', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  async function seedWork(options: SeedWorkOptions): Promise<{ versionId: string }> {
    const title = options.title ?? `标题 ${options.workId}`;
    const body = options.body ?? `${options.workId} 的公开文学正文。`;
    const form = options.form ?? 'ESSAY';
    const mood = options.mood ?? 'ORDINARY_DAYS';
    const contentHash = sha256(`${options.workId}:${body}:${options.grantedAt?.toISOString() ?? 'default'}`);

    await prisma.literaryWork.upsert({
      where: { workId: options.workId },
      update: { title, form, mood },
      create: {
        workId: options.workId,
        title,
        authorName: `作者 ${options.workId}`,
        originalLanguage: 'zh-Hans',
        displayLanguage: 'zh-Hans',
        form,
        mood,
        summary: '测试摘要',
        publicDomainBasis: '公有领域测试声明',
        licenseRef: 'PD-old-100',
        publishDate: '1920',
      },
    });

    const version = await prisma.literaryVersion.create({
      data: {
        workId: options.workId,
        contentHash,
        schemaVersion: 1,
        contentBody: body,
        sourcePath: `seeds/world-letters/${options.workId}.md`,
        sourceEdition: '测试典藏本',
        title,
        authorName: `作者 ${options.workId}`,
        originalLanguage: 'zh-Hans',
        displayLanguage: 'zh-Hans',
        form,
        mood,
      },
    });

    if (options.setAsCurrent !== false) {
      await prisma.literaryWork.update({
        where: { workId: options.workId },
        data: { currentVersionId: version.id },
      });
    }

    const vectorLiteral =
      options.rawVectorLiteral ??
      (options.vectorWeights ? unitVectorLiteral(options.vectorWeights) : null);
    if (vectorLiteral !== null) {
      await prisma.$executeRaw`
        UPDATE "literary_versions"
        SET "static_embedding" = ${vectorLiteral}::vector
        WHERE "id" = ${version.id}::uuid
      `;
    }

    if (options.createGrant !== false) {
      await prisma.literaryApproval.create({
        data: {
          versionId: version.id,
          workId: options.workId,
          scope: 'ORIGINAL_TEXT',
          contentHash,
          rightsType: 'PUBLIC_DOMAIN',
          evidenceKey: `${options.workId}/${contentHash}/original.json`,
          approvedBy: 'world-letters-seed',
          approvedAt: options.grantedAt ?? new Date('2026-11-01T00:00:00.000Z'),
          expiresAt: options.expiresAt ?? null,
        },
      });
      await prisma.literaryPublicGrant.create({
        data: {
          versionId: version.id,
          workId: options.workId,
          grantedAt: options.grantedAt ?? new Date('2026-11-01T00:00:00.000Z'),
          expiresAt: options.expiresAt ?? null,
          revokedAt: options.revokedAt ?? null,
        },
      });
    }

    return { versionId: version.id };
  }

  it('基于 static_embedding 余弦距离返回至多 4 篇公开相似作品，零外部 fetch 与 EmbeddingService 调用', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.reject(new Error('严禁任何外网请求')));
    const embeddingService = app.get(EmbeddingService);
    const embedSpy = vi.spyOn(embeddingService, 'embedPublicText');

    try {
      await seedWork({
        workId: 'source-essay',
        form: 'ESSAY',
        mood: 'ORDINARY_DAYS',
        vectorWeights: [1, 0, 0, 0],
      });
      await seedWork({
        workId: 'near-1',
        form: 'LETTER',
        mood: 'CITY_AND_DISTANCE',
        vectorWeights: [0.98, 0.2, 0, 0],
      });
      await seedWork({
        workId: 'near-2',
        form: 'POEM',
        mood: 'TIME_AND_MEMORY',
        vectorWeights: [0.9, 0.43, 0, 0],
      });
      await seedWork({
        workId: 'near-3',
        form: 'EXCERPT',
        mood: 'SOLITUDE_AND_ALONENESS',
        vectorWeights: [0.8, 0.6, 0, 0],
      });
      await seedWork({
        workId: 'near-4',
        form: 'LETTER',
        mood: 'LOVE_AND_FAREWELL',
        vectorWeights: [0.7, 0.71, 0, 0],
      });
      await seedWork({
        workId: 'far-5',
        form: 'ESSAY',
        mood: 'ORDINARY_DAYS',
        vectorWeights: [0.1, 0.99, 0, 0],
      });
      // 距离更近但不可公开的候选：零向量、未授权、已下架、已过期、危险 HTML
      await seedWork({
        workId: 'bad-zero-vec',
        rawVectorLiteral: unitVectorLiteral([0, 0, 0, 0]),
      });
      await seedWork({
        workId: 'bad-no-grant',
        createGrant: false,
        vectorWeights: [0.999, 0.01, 0, 0],
      });
      await seedWork({
        workId: 'bad-revoked',
        revokedAt: new Date('2026-11-05T00:00:00.000Z'),
        vectorWeights: [0.998, 0.02, 0, 0],
      });
      await seedWork({
        workId: 'bad-expired',
        expiresAt: new Date('2026-11-02T00:00:00.000Z'),
        vectorWeights: [0.997, 0.03, 0, 0],
      });
      await seedWork({
        workId: 'bad-html',
        body: '<script>alert(1)</script>',
        vectorWeights: [0.996, 0.04, 0, 0],
      });

      const response = await request(app.getHttpServer())
        .get('/api/v1/literature/source-essay/similar')
        .expect(200);

      expect(response.headers['cache-control']).toContain('no-store');
      expect(response.body.strategy).toBe('STATIC_VECTOR');
      expect(response.body.items.map((item: { workId: string }) => item.workId)).toEqual([
        'near-1',
        'near-2',
        'near-3',
        'near-4',
      ]);

      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain('公开文学正文');
      expect(serialized).not.toContain('staticEmbedding');
      expect(serialized).not.toContain('distance');
      expect(serialized).not.toContain('score');
      expect(serialized).not.toContain('sourcePath');
      expect(serialized).not.toContain('evidenceKey');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(embedSpy).not.toHaveBeenCalled();

      // 匿名与登录态返回一致，不读取或暴露个人数据
      const reg = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(registerPayload({ email: 'sim-reader@example.test', nickname: '读者' }))
        .expect(201);
      const userCookie = sessionCookiePair(reg);
      const authed = await request(app.getHttpServer())
        .get('/api/v1/literature/source-essay/similar')
        .set('Cookie', userCookie)
        .expect(200);
      expect(authed.body).toEqual(response.body);
    } finally {
      fetchSpy.mockRestore();
      embedSpy.mockRestore();
    }
  });

  it('无静态向量时回退至 mood/form 精确匹配，并在向量候选不足时补足', async () => {
    await seedWork({
      workId: 'no-vec-source',
      form: 'POEM',
      mood: 'SEASONS_AND_WEATHER',
    });
    await seedWork({
      workId: 'unrelated-work',
      form: 'ESSAY',
      mood: 'HOMETOWN_AND_RETURN',
    });
    await seedWork({
      workId: 'same-form-only',
      form: 'POEM',
      mood: 'ORDINARY_DAYS',
      grantedAt: new Date('2026-11-08T00:00:00.000Z'),
    });
    await seedWork({
      workId: 'same-mood-only',
      form: 'LETTER',
      mood: 'SEASONS_AND_WEATHER',
      grantedAt: new Date('2026-11-02T00:00:00.000Z'),
    });
    await seedWork({
      workId: 'same-both',
      form: 'POEM',
      mood: 'SEASONS_AND_WEATHER',
      grantedAt: new Date('2026-11-01T00:00:00.000Z'),
    });

    const fallbackRes = await request(app.getHttpServer())
      .get('/api/v1/literature/no-vec-source/similar')
      .expect(200);
    expect(fallbackRes.body.strategy).toBe('TAG_FALLBACK');
    expect(fallbackRes.body.items.map((item: { workId: string }) => item.workId)).toEqual([
      'same-both',
      'same-mood-only',
      'same-form-only',
    ]);

    // 向量候选仅 1 篇时，用标签回退补足至 limit
    await seedWork({
      workId: 'hybrid-source',
      form: 'LETTER',
      mood: 'CITY_AND_DISTANCE',
      vectorWeights: [1, 0, 0, 0],
    });
    await seedWork({
      workId: 'hybrid-vec-1',
      form: 'ESSAY',
      mood: 'TIME_AND_MEMORY',
      vectorWeights: [0.95, 0.31, 0, 0],
    });
    await seedWork({
      workId: 'hybrid-tag-1',
      form: 'LETTER',
      mood: 'CITY_AND_DISTANCE',
    });

    const hybridRes = await request(app.getHttpServer())
      .get('/api/v1/literature/hybrid-source/similar?limit=2')
      .expect(200);
    expect(hybridRes.body.strategy).toBe('STATIC_VECTOR');
    expect(hybridRes.body.items.map((item: { workId: string }) => item.workId)).toEqual([
      'hybrid-vec-1',
      'hybrid-tag-1',
    ]);
  });

  it('A-04 下架即时过滤相似推荐与当前版本列表/详情，恢复后立即可见且不破坏当日期刊', async () => {
    const { versionId: issueVersionId } = await seedWork({
      workId: 'daily-anchor',
      form: 'ESSAY',
      mood: 'ORDINARY_DAYS',
      vectorWeights: [0.6, 0.8, 0, 0],
    });
    const today = new Date();
    const utcToday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const issue = await prisma.dailyIssue.create({ data: { issueDate: utcToday } });
    const rev = await prisma.dailyIssueRevision.create({
      data: {
        issueId: issue.id,
        revisionNumber: 1,
        action: 'SELECT',
        versionId: issueVersionId,
      },
    });
    await prisma.dailyIssue.update({
      where: { id: issue.id },
      data: { currentRevisionId: rev.id },
    });

    // 为 target-work 造一个旧版本保留未撤销授权 + 一个当前版本（校验下架当前版本后旧版本不会幽灵泄漏）
    const oldTarget = await seedWork({
      workId: 'target-work',
      body: '旧版本正文。',
      form: 'LETTER',
      mood: 'CITY_AND_DISTANCE',
      grantedAt: new Date('2026-10-01T00:00:00.000Z'),
      vectorWeights: [0.99, 0.14, 0, 0],
    });
    await seedWork({
      workId: 'target-work',
      body: '当前版本正文。',
      form: 'LETTER',
      mood: 'CITY_AND_DISTANCE',
      grantedAt: new Date('2026-11-01T00:00:00.000Z'),
      vectorWeights: [0.99, 0.14, 0, 0],
    });
    await seedWork({
      workId: 'reader-source',
      form: 'LETTER',
      mood: 'CITY_AND_DISTANCE',
      vectorWeights: [1, 0, 0, 0],
    });
    await seedWork({
      workId: 'backup-work',
      form: 'LETTER',
      mood: 'CITY_AND_DISTANCE',
      vectorWeights: [0.85, 0.52, 0, 0],
    });

    const before = await request(app.getHttpServer())
      .get('/api/v1/literature/reader-source/similar')
      .expect(200);
    expect(before.body.items.map((item: { workId: string }) => item.workId)).toContain('target-work');

    const { cookie: adminCookie } = await seedAdminSession(app);
    await request(app.getHttpServer())
      .post('/api/v1/admin/literature/target-work/takedown')
      .set('Cookie', adminCookie)
      .send({ reason: 'U-10 联动下架验证' })
      .expect(200);

    // 确认旧版本 grant 仍未撤销，但列表中与详情、相似均不会泄漏 target-work
    const oldGrant = await prisma.literaryPublicGrant.findUniqueOrThrow({
      where: { versionId: oldTarget.versionId },
    });
    expect(oldGrant.revokedAt).toBeNull();

    const afterTakedown = await request(app.getHttpServer())
      .get('/api/v1/literature/reader-source/similar')
      .expect(200);
    expect(afterTakedown.body.items.map((item: { workId: string }) => item.workId)).not.toContain(
      'target-work',
    );
    expect(afterTakedown.body.items.map((item: { workId: string }) => item.workId)).toContain(
      'backup-work',
    );

    const archiveList = await request(app.getHttpServer())
      .get('/api/v1/literature?form=LETTER&mood=CITY_AND_DISTANCE')
      .expect(200);
    expect(archiveList.body.items.map((item: { workId: string }) => item.workId)).not.toContain(
      'target-work',
    );

    await request(app.getHttpServer()).get('/api/v1/literature/target-work').expect(404);
    await request(app.getHttpServer()).get('/api/v1/literature/target-work/similar').expect(404);

    // 当日期刊不受影响
    const currentIssue = await request(app.getHttpServer())
      .get('/api/v1/literature/issues/current')
      .expect(200);
    expect(currentIssue.body.status).toBe('PUBLISHED');
    expect(currentIssue.body.version.workId).toBe('daily-anchor');

    // 恢复上线后立即可见
    await request(app.getHttpServer())
      .post('/api/v1/admin/literature/target-work/restore')
      .set('Cookie', adminCookie)
      .send({ reason: '复核通过' })
      .expect(200);

    const afterRestore = await request(app.getHttpServer())
      .get('/api/v1/literature/reader-source/similar')
      .expect(200);
    expect(afterRestore.body.items[0].workId).toBe('target-work');
  });

  it('参数校验：非法/不存在 workId 统一 404，非法 limit 返回 422，列表 form+mood 联合过滤精准', async () => {
    await seedWork({ workId: 'combo-poem', form: 'POEM', mood: 'CITY_AND_DISTANCE' });
    await seedWork({ workId: 'combo-essay', form: 'ESSAY', mood: 'CITY_AND_DISTANCE' });
    await seedWork({ workId: 'combo-poem-other', form: 'POEM', mood: 'ORDINARY_DAYS' });

    const combo = await request(app.getHttpServer())
      .get('/api/v1/literature?form=poem&mood=city-and-distance')
      .expect(200);
    expect(combo.body.items.map((item: { workId: string }) => item.workId)).toEqual(['combo-poem']);

    const bad404 = await request(app.getHttpServer())
      .get('/api/v1/literature/Bad_ID!/similar')
      .expect(404);
    const missing404 = await request(app.getHttpServer())
      .get('/api/v1/literature/not-existing-work/similar')
      .expect(404);
    expect(bad404.body.code).toBe(missing404.body.code);
    expect(bad404.body.message).toBe(missing404.body.message);

    await request(app.getHttpServer())
      .get('/api/v1/literature/combo-poem/similar?limit=0')
      .expect(422);
    await request(app.getHttpServer())
      .get('/api/v1/literature/combo-poem/similar?limit=5')
      .expect(422);
    await request(app.getHttpServer())
      .get('/api/v1/literature/combo-poem/similar?limit=abc')
      .expect(422);
    await request(app.getHttpServer())
      .get('/api/v1/literature?form=POEM&form=ESSAY')
      .expect(422);
  });

  it('独立验证全零向量 NaN 过滤、源作品零向量回退、空结果与异常源作品 404', async () => {
    await seedWork({
      workId: 'solo-vec-src',
      form: 'ESSAY',
      mood: 'HOMETOWN_AND_RETURN',
      vectorWeights: [1, 0, 0, 0],
    });
    // 与源作品无同心境/同文体且为全零向量：只能依赖 <> 'NaN'::float8 排除，不能被 LIMIT 4 掩盖
    await seedWork({
      workId: 'only-zero-cand',
      form: 'POEM',
      mood: 'LOVE_AND_FAREWELL',
      rawVectorLiteral: unitVectorLiteral([0, 0, 0, 0]),
    });

    const soloRes = await request(app.getHttpServer())
      .get('/api/v1/literature/solo-vec-src/similar')
      .expect(200);
    expect(soloRes.body).toEqual({ items: [], strategy: 'TAG_FALLBACK' });

    // 源作品本身为全零向量时，不因 NaN 距离崩溃，正确回退 TAG_FALLBACK
    await seedWork({
      workId: 'zero-src',
      form: 'LETTER',
      mood: 'TIME_AND_MEMORY',
      rawVectorLiteral: unitVectorLiteral([0, 0, 0, 0]),
    });
    await seedWork({
      workId: 'tag-partner',
      form: 'LETTER',
      mood: 'TIME_AND_MEMORY',
      vectorWeights: [0.5, 0.86, 0, 0],
    });
    const zeroSrcRes = await request(app.getHttpServer())
      .get('/api/v1/literature/zero-src/similar')
      .expect(200);
    expect(zeroSrcRes.body.strategy).toBe('TAG_FALLBACK');
    expect(zeroSrcRes.body.items.map((item: { workId: string }) => item.workId)).toEqual([
      'tag-partner',
    ]);

    // 源作品未授权 / 授权过期 / 含 HTML 均返回与不存在一致的 404
    await seedWork({ workId: 'src-ungranted', createGrant: false });
    await seedWork({
      workId: 'src-expired',
      expiresAt: new Date('2026-11-02T00:00:00.000Z'),
    });
    await seedWork({ workId: 'src-html', body: '<script>alert(1)</script>' });

    for (const badWorkId of ['src-ungranted', 'src-expired', 'src-html']) {
      const errRes = await request(app.getHttpServer())
        .get(`/api/v1/literature/${badWorkId}/similar`)
        .expect(404);
      expect(errRes.body).toMatchObject({
        code: 'RESOURCE_NOT_ACCESSIBLE',
        message: '当前内容不可访问',
      });
    }
  });

  it('SQL 标签回退覆盖 tier-0/1/2 与 workId 字典序破平局，列表筛选游标分页无重复', async () => {
    const sameGrant = new Date('2026-11-10T00:00:00.000Z');
    await seedWork({ workId: 'tie-src', form: 'POEM', mood: 'SEASONS_AND_WEATHER' });
    await seedWork({
      workId: 'b-form-only',
      form: 'POEM',
      mood: 'ORDINARY_DAYS',
      grantedAt: sameGrant,
    });
    await seedWork({
      workId: 'a-form-only',
      form: 'POEM',
      mood: 'TIME_AND_MEMORY',
      grantedAt: sameGrant,
    });
    await seedWork({
      workId: 'm-mood-only',
      form: 'ESSAY',
      mood: 'SEASONS_AND_WEATHER',
      grantedAt: sameGrant,
    });
    await seedWork({
      workId: 'z-both-match',
      form: 'POEM',
      mood: 'SEASONS_AND_WEATHER',
      grantedAt: sameGrant,
    });

    const tieRes = await request(app.getHttpServer())
      .get('/api/v1/literature/tie-src/similar')
      .expect(200);
    expect(tieRes.body.strategy).toBe('TAG_FALLBACK');
    expect(tieRes.body.items.map((item: { workId: string }) => item.workId)).toEqual([
      'z-both-match',
      'm-mood-only',
      'a-form-only',
      'b-form-only',
    ]);

    // 筛选 + 游标分页稳定无重复且只返回命中筛选条件的作品
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 4; i += 1) {
      const qs = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
      const page = await request(app.getHttpServer())
        .get(`/api/v1/literature?form=poem&limit=1${qs}`)
        .expect(200);
      seen.push(...(page.body.items as Array<{ workId: string }>).map((item) => item.workId));
      cursor = page.body.nextCursor as string | null;
      if (cursor === null) {
        break;
      }
    }
    expect(seen).toHaveLength(4);
    expect(new Set(seen).size).toBe(4);
    expect(seen).not.toContain('m-mood-only');
  });

  it('真实 36 篇声明式种子库支持零线上调用静态相似推荐并与 A-04 下架/恢复联动', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.reject(new Error('严禁任何外网请求')));
    const embedSpy = vi.spyOn(app.get(EmbeddingService), 'embedPublicText');

    try {
      const seeded = await seedWorldLetters(prisma);
      expect(seeded.works).toBe(36);

      const similarRes = await request(app.getHttpServer())
        .get('/api/v1/literature/john-keats-to-autumn/similar')
        .expect(200);
      expect(similarRes.body.strategy).toBe('STATIC_VECTOR');
      expect(similarRes.body.items).toHaveLength(4);
      const similarIds = (similarRes.body.items as Array<{ workId: string }>).map(
        (item) => item.workId,
      );
      expect(similarIds).not.toContain('john-keats-to-autumn');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(embedSpy).not.toHaveBeenCalled();

      const topSimilarId = similarIds[0]!;
      const { cookie: adminCookie } = await seedAdminSession(app);
      await request(app.getHttpServer())
        .post(`/api/v1/admin/literature/${topSimilarId}/takedown`)
        .set('Cookie', adminCookie)
        .send({ reason: '真实种子库联动下架验证' })
        .expect(200);

      const afterTakedown = await request(app.getHttpServer())
        .get('/api/v1/literature/john-keats-to-autumn/similar')
        .expect(200);
      expect(
        (afterTakedown.body.items as Array<{ workId: string }>).map((item) => item.workId),
      ).not.toContain(topSimilarId);
      await request(app.getHttpServer()).get(`/api/v1/literature/${topSimilarId}`).expect(404);

      await request(app.getHttpServer())
        .post(`/api/v1/admin/literature/${topSimilarId}/restore`)
        .set('Cookie', adminCookie)
        .send({ reason: '恢复验证' })
        .expect(200);

      const afterRestore = await request(app.getHttpServer())
        .get('/api/v1/literature/john-keats-to-autumn/similar')
        .expect(200);
      expect(afterRestore.body.items[0].workId).toBe(topSimilarId);
    } finally {
      fetchSpy.mockRestore();
      embedSpy.mockRestore();
    }
  });
});

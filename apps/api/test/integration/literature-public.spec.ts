import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { closeTestApp, resetDatabase, startTestApp } from './helpers';

interface SeedOptions {
  workId: string;
  title?: string;
  body?: string;
  form?: 'ESSAY' | 'POEM' | 'LETTER' | 'EXCERPT';
  mood?: 'ORDINARY_DAYS' | 'SOLITUDE_AND_ALONENESS' | 'CITY_AND_DISTANCE';
  grantedAt?: Date;
  expiresAt?: Date | null;
  revokedAt?: Date | null;
  sourceEdition?: string | null;
  contentHash?: string;
  keepPreviousVersion?: boolean;
}

interface Seeded {
  versionId: string;
}

const DEFAULT_GRANT = new Date('2026-11-01T00:00:00.000Z');

function hashOf(value: string): string {
  return createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

describe('公开文学查询', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  async function seed(options: SeedOptions): Promise<Seeded> {
    const title = options.title ?? `作品 ${options.workId}`;
    const form = options.form ?? 'ESSAY';
    const mood = options.mood ?? 'ORDINARY_DAYS';
    const body = options.body ?? `这是 ${options.workId} 的公开正文。`;

    await prisma.literaryWork.upsert({
      where: { workId: options.workId },
      update: {},
      create: {
        workId: options.workId,
        title,
        authorName: '测试作者',
        originalLanguage: 'zh-Hans',
        displayLanguage: 'zh-Hans',
        form,
        mood,
        summary: null,
      },
    });

    const contentHash = options.contentHash ?? hashOf(`${options.workId}:${body}:${Date.now()}`);
    const version = await prisma.literaryVersion.create({
      data: {
        workId: options.workId,
        contentHash,
        schemaVersion: 1,
        contentBody: body,
        sourcePath: `review/${options.workId}.candidate.md`,
        sourceEdition: options.sourceEdition ?? '示例版本',
        title,
        authorName: '测试作者',
        originalLanguage: 'zh-Hans',
        displayLanguage: 'zh-Hans',
        form,
        mood,
      },
    });

    await prisma.literaryWork.update({
      where: { workId: options.workId },
      data: { currentVersionId: version.id },
    });

    if (options.revokedAt !== null) {
      await prisma.literaryPublicGrant.create({
        data: {
          versionId: version.id,
          workId: options.workId,
          grantedAt: options.grantedAt ?? DEFAULT_GRANT,
          expiresAt: options.expiresAt ?? null,
          revokedAt: options.revokedAt ?? null,
        },
      });
    }

    return { versionId: version.id };
  }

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

  it('已发布作品可匿名读取列表与详情', async () => {
    const { versionId } = await seed({ workId: 'a-window-at-dusk' });

    const list = await request(app.getHttpServer()).get('/api/v1/literature').expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({
      workId: 'a-window-at-dusk',
      versionId,
      title: '作品 a-window-at-dusk',
      authorName: '测试作者',
      form: 'ESSAY',
      mood: 'ORDINARY_DAYS',
      displayLanguage: 'zh-Hans',
      sourceEdition: '示例版本',
    });
    expect(JSON.stringify(list.body)).not.toContain('这是 a-window-at-dusk 的公开正文');

    const detail = await request(app.getHttpServer())
      .get('/api/v1/literature/a-window-at-dusk')
      .expect(200);
    expect(detail.body).toMatchObject({
      workId: 'a-window-at-dusk',
      versionId,
      bodyMarkdown: '这是 a-window-at-dusk 的公开正文。',
      originalLanguage: 'zh-Hans',
    });
    expect(detail.headers['cache-control']).toContain('no-store');
  });

  it('未批准 / 未发布内容不可读，也不出现在档案', async () => {
    await seed({ workId: 'unpublished-work', revokedAt: null });

    await request(app.getHttpServer())
      .get('/api/v1/literature/unpublished-work')
      .expect(404);
    const list = await request(app.getHttpServer()).get('/api/v1/literature').expect(200);
    expect(list.body.items).toHaveLength(0);
  });

  it('撤回、授权失效与不存在统一返回不可访问', async () => {
    await seed({
      workId: 'withdrawn-work',
      revokedAt: new Date('2026-11-05T00:00:00.000Z'),
    });
    await seed({
      workId: 'expired-work',
      expiresAt: new Date('2026-11-02T00:00:00.000Z'),
    });

    for (const workId of ['withdrawn-work', 'expired-work', 'missing-work']) {
      await request(app.getHttpServer()).get(`/api/v1/literature/${workId}`).expect(404);
    }

    const list = await request(app.getHttpServer()).get('/api/v1/literature').expect(200);
    expect(list.body.items).toHaveLength(0);
  });

  it('ROLES-P0-05 非法 ID、未发布、撤回、过期与不存在的 404 结构完全一致', async () => {
    await seed({ workId: 'unpublished-probe', revokedAt: null });
    await seed({
      workId: 'withdrawn-probe',
      revokedAt: new Date('2026-11-05T00:00:00.000Z'),
    });
    await seed({
      workId: 'expired-probe',
      expiresAt: new Date('2026-11-02T00:00:00.000Z'),
    });

    const workIds = [
      'Bad_ID!',
      'UPPERCASE',
      'x'.repeat(81),
      'missing-probe',
      'unpublished-probe',
      'withdrawn-probe',
      'expired-probe',
    ];
    const shapes: Array<{ code: string; message: string }> = [];
    for (const workId of workIds) {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/literature/${workId}`)
        .expect(404);
      const body = response.body as { code: string; message: string; requestId: string };
      expect(body.code).toBe('RESOURCE_NOT_ACCESSIBLE');
      expect(body.message).toBe('当前内容不可访问');
      expect(typeof body.requestId).toBe('string');
      expect(Object.keys(body).sort()).toEqual(['code', 'message', 'requestId']);
      shapes.push({ code: body.code, message: body.message });
    }
    for (const shape of shapes) {
      expect(shape).toEqual(shapes[0]);
    }
  });

  it('历史版本参数不能绕过当前公开资格', async () => {
    const old = await seed({ workId: 'two-versions', body: '旧版本正文。' });
    await prisma.literaryPublicGrant.updateMany({
      where: { versionId: old.versionId },
      data: { revokedAt: new Date('2026-11-03T00:00:00.000Z') },
    });
    const current = await seed({
      workId: 'two-versions',
      body: '新版本正文。',
      grantedAt: new Date('2026-11-04T00:00:00.000Z'),
    });

    const detail = await request(app.getHttpServer())
      .get('/api/v1/literature/two-versions')
      .expect(200);
    expect(detail.body.versionId).toBe(current.versionId);
    expect(detail.body.bodyMarkdown).toBe('新版本正文。');
    expect(JSON.stringify(detail.body)).not.toContain('旧版本正文');

    const withOldParam = await request(app.getHttpServer())
      .get('/api/v1/literature/two-versions?versionId=' + old.versionId)
      .expect(200);
    expect(withOldParam.body.versionId).toBe(current.versionId);
    expect(JSON.stringify(withOldParam.body)).not.toContain('旧版本正文');
  });

  it('文体与心境筛选正确，非法值返回 422', async () => {
    await seed({ workId: 'essay-day', form: 'ESSAY', mood: 'ORDINARY_DAYS' });
    await seed({ workId: 'poem-night', form: 'POEM', mood: 'SOLITUDE_AND_ALONENESS' });

    const poems = await request(app.getHttpServer())
      .get('/api/v1/literature?form=poem')
      .expect(200);
    expect(poems.body.items.map((item: { workId: string }) => item.workId)).toEqual(['poem-night']);

    const uppercase = await request(app.getHttpServer())
      .get('/api/v1/literature?form=POEM')
      .expect(200);
    expect(uppercase.body.items).toHaveLength(1);

    const mood = await request(app.getHttpServer())
      .get('/api/v1/literature?mood=solitude-and-aloneness')
      .expect(200);
    expect(mood.body.items.map((item: { workId: string }) => item.workId)).toEqual(['poem-night']);

    await request(app.getHttpServer()).get('/api/v1/literature?form=novel').expect(422);
    await request(app.getHttpServer()).get('/api/v1/literature?mood=happy').expect(422);
    await request(app.getHttpServer()).get('/api/v1/literature?cursor=broken').expect(422);
  });

  async function seedMany(count: number): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const workId = `paged-work-${index}`;
      await seed({
        workId,
        body: `${workId} 正文。`,
        grantedAt: new Date(`2026-11-0${index + 1}T00:00:00.000Z`),
      });
      ids.push(workId);
    }
    return ids;
  }

  it('游标分页稳定且无重复', async () => {
    await seedMany(5);
    const seen: string[] = [];
    let cursor: string | null = null;

    for (let page = 0; page < 4; page += 1) {
      const query: string = `?limit=2${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`;
      const response = await request(app.getHttpServer())
        .get(`/api/v1/literature${query}`)
        .expect(200);
      const items = response.body.items as Array<{ workId: string }>;
      seen.push(...items.map((item) => item.workId));
      cursor = response.body.nextCursor as string | null;
      if (cursor === null) {
        break;
      }
    }

    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('列表不返回正文、审批、路径或证据字段', async () => {
    await seed({
      workId: 'sanitized-card',
      body: '这段正文不应出现在列表。',
      sourceEdition: '示例出版社',
    });

    const response = await request(app.getHttpServer()).get('/api/v1/literature').expect(200);
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain('这段正文不应出现在列表');
    expect(serialized).not.toContain('approvedBy');
    expect(serialized).not.toContain('evidenceKey');
    expect(serialized).not.toContain('sourcePath');
    expect(serialized).not.toContain('rightsType');
    expect(serialized).not.toContain('@example.test');
  });

  it('危险 HTML 正文不会通过详情泄露', async () => {
    await seed({
      workId: 'unsafe-body',
      body: '<script>alert(1)</script>',
    });

    await request(app.getHttpServer())
      .get('/api/v1/literature/unsafe-body')
      .expect(404);
  });

  it('撤回后请求立即 404，旧缓存头允许重新验证', async () => {
    const { versionId } = await seed({ workId: 'cache-work' });

    const first = await request(app.getHttpServer())
      .get('/api/v1/literature/cache-work')
      .expect(200);
    expect(first.headers['cache-control']).toContain('no-store');

    await prisma.literaryPublicGrant.updateMany({
      where: { versionId },
      data: { revokedAt: new Date() },
    });

    await request(app.getHttpServer())
      .get('/api/v1/literature/cache-work')
      .expect(404);
  });

  it('带会话 Cookie 与匿名读取返回同一公开形状，不提升私人数据', async () => {
    await seed({ workId: 'same-shape' });

    const anonymous = await request(app.getHttpServer())
      .get('/api/v1/literature/same-shape')
      .expect(200);

    const withCookie = await request(app.getHttpServer())
      .get('/api/v1/literature/same-shape')
      .set('Cookie', 'user_token=invalid-session-value')
      .expect(200);

    expect(withCookie.body).toEqual(anonymous.body);
    expect(JSON.stringify(withCookie.body)).not.toMatch(/email|userId|authorId/i);
  });
});

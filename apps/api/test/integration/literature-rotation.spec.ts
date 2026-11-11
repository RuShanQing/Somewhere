import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { APP_CONFIG, type AppConfig } from '../../src/config/app-config';
import {
  formatIssueDate,
  parseMonth,
  utcDateOnly,
} from '../../src/modules/literature/domain/literature-issue-date';
import { LiteratureRotationService } from '../../src/modules/literature/literature-rotation.service';
import { LiteratureRotationRepository } from '../../src/modules/literature/repositories/literature-rotation.repository';
import { PrismaService } from '../../src/prisma/prisma.service';
import { closeTestApp, resetDatabase, startTestApp } from './helpers';

interface SeedOptions {
  workId: string;
  authorName?: string;
  form?: 'ESSAY' | 'POEM' | 'LETTER' | 'EXCERPT';
  body?: string;
  contentHash?: string;
  grantedAt?: Date;
  expiresAt?: Date | null;
  approvalExpiresAt?: Date | null;
}

interface Seeded {
  versionId: string;
  contentHash: string;
}

const FIXED_NOW = new Date('2026-11-11T12:00:00.000Z');

function hashOf(value: string): string {
  return createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

describe('世界来信每日轮换', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let service: LiteratureRotationService;
  let repository: LiteratureRotationRepository;

  async function seed(options: SeedOptions): Promise<Seeded> {
    const workId = options.workId;
    const body = options.body ?? `这是 ${workId} 的正文。`;
    const contentHash = options.contentHash ?? hashOf(`${workId}:${body}`);
    const form = options.form ?? 'ESSAY';
    const authorName = options.authorName ?? `${workId} 作者`;

    await prisma.literaryWork.upsert({
      where: { workId },
      update: {},
      create: {
        workId,
        title: `作品 ${workId}`,
        authorName,
        originalLanguage: 'zh-Hans',
        displayLanguage: 'zh-Hans',
        form,
        mood: 'ORDINARY_DAYS',
      },
    });

    const version = await prisma.literaryVersion.create({
      data: {
        workId,
        contentHash,
        schemaVersion: 1,
        contentBody: body,
        sourcePath: `approved/${workId}.md`,
        title: `作品 ${workId}`,
        authorName,
        originalLanguage: 'zh-Hans',
        displayLanguage: 'zh-Hans',
        form,
        mood: 'ORDINARY_DAYS',
      },
    });

    await prisma.literaryWork.update({
      where: { workId },
      data: { currentVersionId: version.id },
    });

    await prisma.literaryApproval.create({
      data: {
        versionId: version.id,
        workId,
        scope: 'ORIGINAL_TEXT',
        contentHash,
        rightsType: 'LICENSED',
        evidenceKey: `${workId}/${contentHash}/original.json`,
        approvedBy: '维护者',
        approvedAt: new Date('2026-01-01T00:00:00.000Z'),
        expiresAt: options.approvalExpiresAt ?? null,
      },
    });

    await prisma.literaryPublicGrant.create({
      data: {
        versionId: version.id,
        workId,
        grantedAt: options.grantedAt ?? new Date('2026-01-02T00:00:00.000Z'),
        expiresAt: options.expiresAt ?? null,
      },
    });

    return { versionId: version.id, contentHash };
  }

  async function issueAt(date: Date, versionId: string): Promise<void> {
    await repository.createIssue(utcDateOnly(date), versionId);
  }

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    service = app.get(LiteratureRotationService);
    repository = app.get(LiteratureRotationRepository);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  it('首次确保生成当日期刊，重复执行不洗牌', async () => {
    const first = await seed({ workId: 'a-work' });
    await seed({ workId: 'b-work' });

    const created = await service.ensureCurrentIssue(FIXED_NOW);
    expect(created.status).toBe('PUBLISHED');
    expect(created.action).toBe('CREATED');
    expect(created.versionId).toBe(first.versionId);

    const again = await service.ensureCurrentIssue(FIXED_NOW);
    expect(again.action).toBe('UNCHANGED');
    expect(again.versionId).toBe(first.versionId);

    const issues = await prisma.dailyIssue.findMany({ include: { revisions: true } });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.revisions).toHaveLength(1);
    expect(issues[0]?.revisions[0]?.action).toBe('SELECT');
  });

  it('同日新增作品不会重选当前期刊', async () => {
    const first = await seed({ workId: 'a-work' });
    await service.ensureCurrentIssue(FIXED_NOW);

    await seed({ workId: 'aa-new-work' });
    const result = await service.ensureCurrentIssue(FIXED_NOW);

    expect(result.action).toBe('UNCHANGED');
    expect(result.versionId).toBe(first.versionId);
  });

  it('候选充足时按 workId 稳定排序', async () => {
    await seed({ workId: 'b-work' });
    await seed({ workId: 'a-work' });

    const result = await service.ensureCurrentIssue(FIXED_NOW);
    const issue = await repository.findIssueByDate(utcDateOnly(FIXED_NOW));
    expect(issue?.currentRevision?.version?.workId).toBe('a-work');
    expect(result.versionId).toBe(issue?.currentRevision?.version?.id);
  });

  it('Worker 重启后保持同一版本', async () => {
    const first = await seed({ workId: 'a-work' });
    await service.ensureCurrentIssue(FIXED_NOW);

    const restarted = new LiteratureRotationService(
      app.get(LiteratureRotationRepository),
      app.get<AppConfig>(APP_CONFIG),
    );
    const result = await restarted.ensureCurrentIssue(FIXED_NOW);

    expect(result.action).toBe('UNCHANGED');
    expect(result.versionId).toBe(first.versionId);
  });

  it('只有一篇可用作品时也能生成', async () => {
    const only = await seed({ workId: 'only-work' });
    const result = await service.ensureCurrentIssue(FIXED_NOW);
    expect(result.status).toBe('PUBLISHED');
    expect(result.versionId).toBe(only.versionId);
  });

  it('所有作品都曾入选时选择最久未推荐者', async () => {
    const older = await seed({ workId: 'older-work', authorName: '甲', form: 'ESSAY' });
    const middle = await seed({ workId: 'middle-work', authorName: '乙', form: 'POEM' });
    const recent = await seed({ workId: 'recent-work', authorName: '丙', form: 'LETTER' });

    await issueAt(new Date('2026-11-03T00:00:00.000Z'), older.versionId);
    await issueAt(new Date('2026-11-05T00:00:00.000Z'), middle.versionId);
    await issueAt(new Date('2026-11-09T00:00:00.000Z'), recent.versionId);

    const result = await service.ensureCurrentIssue(FIXED_NOW);
    expect(result.versionId).toBe(older.versionId);
  });

  it('候选充足时避开最近三期的作者', async () => {
    const sameAuthorOld = await seed({
      workId: 'same-author-old',
      authorName: '甲',
      form: 'ESSAY',
    });
    const otherAuthor = await seed({
      workId: 'other-author',
      authorName: '乙',
      form: 'POEM',
    });
    const recentOne = await seed({ workId: 'recent-one', authorName: '甲', form: 'LETTER' });
    const recentTwo = await seed({ workId: 'recent-two', authorName: '丙', form: 'EXCERPT' });
    const recentThree = await seed({ workId: 'recent-three', authorName: '丁', form: 'ESSAY' });

    await issueAt(new Date('2026-11-01T00:00:00.000Z'), sameAuthorOld.versionId);
    await issueAt(new Date('2026-11-06T00:00:00.000Z'), otherAuthor.versionId);
    await issueAt(new Date('2026-11-08T00:00:00.000Z'), recentOne.versionId);
    await issueAt(new Date('2026-11-09T00:00:00.000Z'), recentTwo.versionId);
    await issueAt(new Date('2026-11-10T00:00:00.000Z'), recentThree.versionId);

    const result = await service.ensureCurrentIssue(FIXED_NOW);
    expect(result.versionId).toBe(otherAuthor.versionId);
  });

  it('候选充足时优先避开最近文体', async () => {
    const essayOld = await seed({
      workId: 'essay-old',
      authorName: '甲',
      form: 'ESSAY',
    });
    const poem = await seed({
      workId: 'poem-work',
      authorName: '乙',
      form: 'POEM',
    });
    const essayRecent = await seed({
      workId: 'essay-recent',
      authorName: '丙',
      form: 'ESSAY',
    });
    const letterRecent = await seed({
      workId: 'letter-recent',
      authorName: '丁',
      form: 'LETTER',
    });
    const excerptRecent = await seed({
      workId: 'excerpt-recent',
      authorName: '戊',
      form: 'EXCERPT',
    });

    await issueAt(new Date('2026-11-01T00:00:00.000Z'), essayOld.versionId);
    await issueAt(new Date('2026-11-06T00:00:00.000Z'), poem.versionId);
    await issueAt(new Date('2026-11-08T00:00:00.000Z'), essayRecent.versionId);
    await issueAt(new Date('2026-11-09T00:00:00.000Z'), letterRecent.versionId);
    await issueAt(new Date('2026-11-10T00:00:00.000Z'), excerptRecent.versionId);

    const result = await service.ensureCurrentIssue(FIXED_NOW);
    expect(result.versionId).toBe(poem.versionId);
  });

  it('当前期刊撤回后按规则替补并记录新修订', async () => {
    const first = await seed({ workId: 'a-work' });
    const second = await seed({ workId: 'b-work' });
    await service.ensureCurrentIssue(FIXED_NOW);

    await prisma.literaryPublicGrant.updateMany({
      where: { versionId: first.versionId },
      data: { revokedAt: new Date('2026-11-11T13:00:00.000Z') },
    });

    const replaced = await service.ensureCurrentIssue(FIXED_NOW);
    expect(replaced.action).toBe('REPLACED');
    expect(replaced.versionId).toBe(second.versionId);

    const issue = await repository.findIssueByDate(utcDateOnly(FIXED_NOW));
    expect(issue?.currentRevision?.version?.id).toBe(second.versionId);
    const revisions = await prisma.dailyIssueRevision.findMany({
      orderBy: { revisionNumber: 'asc' },
    });
    expect(revisions.map((revision) => revision.action)).toEqual(['SELECT', 'REPLACE']);

    await prisma.literaryPublicGrant.updateMany({
      where: { versionId: second.versionId },
      data: { revokedAt: new Date('2026-11-11T14:00:00.000Z') },
    });
    const unavailable = await service.ensureCurrentIssue(FIXED_NOW);
    expect(unavailable.action).toBe('WITHDRAWN');
    expect(unavailable.status).toBe('UNAVAILABLE');

    const current = await service.current(FIXED_NOW);
    expect(current.status).toBe('UNAVAILABLE');
    expect(current.version).toBeNull();
  });

  it('没有替补时明确不可用且只追加一次撤回', async () => {
    const only = await seed({ workId: 'only-work' });
    await service.ensureCurrentIssue(FIXED_NOW);
    await prisma.literaryPublicGrant.updateMany({
      where: { versionId: only.versionId },
      data: { revokedAt: new Date('2026-11-11T13:00:00.000Z') },
    });

    const first = await service.ensureCurrentIssue(FIXED_NOW);
    const second = await service.ensureCurrentIssue(FIXED_NOW);
    expect(first.action).toBe('WITHDRAWN');
    expect(second.action).toBe('NONE');

    const revisions = await prisma.dailyIssueRevision.findMany();
    expect(revisions.map((revision) => revision.action)).toEqual(['SELECT', 'WITHDRAW']);
    expect((await service.current(FIXED_NOW)).reason).toBe('NO_SUBSTITUTE');
  });

  it('授权过期的作品不进入候选池', async () => {
    await seed({
      workId: 'expired-work',
      expiresAt: new Date('2026-11-01T00:00:00.000Z'),
    });

    const result = await service.ensureCurrentIssue(FIXED_NOW);
    expect(result.status).toBe('EMPTY');
    expect(await prisma.dailyIssue.count()).toBe(0);
  });

  it('停机跨日只生成当日，不为遗漏日期伪造期刊', async () => {
    const first = await seed({ workId: 'a-work' });
    await service.ensureCurrentIssue(new Date('2026-11-08T12:00:00.000Z'));

    await service.ensureCurrentIssue(FIXED_NOW);

    const issues = await prisma.dailyIssue.findMany({ orderBy: { issueDate: 'asc' } });
    expect(issues.map((issue) => formatIssueDate(issue.issueDate))).toEqual([
      '2026-11-08',
      '2026-11-11',
    ]);

    const missed = await service.byDate('2026-11-09', FIXED_NOW);
    expect(missed.status).toBe('EMPTY');
    expect(missed.version).toBeNull();

    const history = await service.byDate('2026-11-08', FIXED_NOW);
    expect(history.status).toBe('PUBLISHED');
    expect(history.version?.versionId).toBe(first.versionId);
  });

  it('历史期刊不因新增作品重排', async () => {
    const historical = await seed({ workId: 'historical-work' });
    await service.ensureCurrentIssue(new Date('2026-11-10T12:00:00.000Z'));

    await seed({ workId: 'new-work' });
    await service.ensureCurrentIssue(FIXED_NOW);

    const history = await service.byDate('2026-11-10', FIXED_NOW);
    expect(history.version?.versionId).toBe(historical.versionId);
  });

  it('未来日期不可读取，日历标记 FUTURE', async () => {
    await seed({ workId: 'a-work' });
    await service.ensureCurrentIssue(FIXED_NOW);

    await expect(service.byDate('2026-11-12', FIXED_NOW)).rejects.toMatchObject({ status: 404 });

    const calendar = await service.calendar('2026-11', FIXED_NOW);
    expect(calendar.days.find((day) => day.date === '2026-11-12')?.status).toBe('FUTURE');
    expect(calendar.days.find((day) => day.date === '2026-11-11')?.status).toBe('PUBLISHED');
  });

  it('版本更新后当日与历史期刊都不变', async () => {
    const first = await seed({ workId: 'a-work', body: '旧正文。' });
    await service.ensureCurrentIssue(FIXED_NOW);

    await seed({
      workId: 'a-work',
      body: '新正文。',
      contentHash: hashOf('a-work:new'),
      grantedAt: new Date('2026-11-11T13:00:00.000Z'),
    });

    const result = await service.ensureCurrentIssue(FIXED_NOW);
    expect(result.action).toBe('UNCHANGED');
    expect(result.versionId).toBe(first.versionId);

    const history = await service.byDate('2026-11-11', FIXED_NOW);
    expect(history.version?.versionId).toBe(first.versionId);
  });

  it('UTC 23:59:59 与次日 00:00:00 分属不同期刊', async () => {
    await seed({ workId: 'a-work' });
    await seed({ workId: 'b-work' });

    const before = await service.ensureCurrentIssue(new Date('2026-11-11T23:59:59.999Z'));
    const after = await service.ensureCurrentIssue(new Date('2026-11-12T00:00:00.000Z'));

    expect(before.issueDate).toBe('2026-11-11');
    expect(after.issueDate).toBe('2026-11-12');
    expect(await prisma.dailyIssue.count()).toBe(2);
  });

  it('同一日期并发确保只生成一份期刊', async () => {
    await seed({ workId: 'a-work' });
    await seed({ workId: 'b-work' });

    const results = await Promise.all([
      service.ensureCurrentIssue(FIXED_NOW),
      service.ensureCurrentIssue(FIXED_NOW),
    ]);

    expect(results.every((result) => result.status === 'PUBLISHED')).toBe(true);
    expect(await prisma.dailyIssue.count()).toBe(1);
    expect(await prisma.dailyIssueRevision.count()).toBe(1);
    const issue = await repository.findIssueByDate(utcDateOnly(FIXED_NOW));
    expect(results.map((result) => result.versionId)).toContain(issue?.currentRevision?.version?.id);
  });

  it('当前/历史/日历/最近 API 返回真实日期且不含正文', async () => {
    const today = utcDateOnly(new Date());
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
    const first = await seed({ workId: 'http-work', body: 'API 正文不应泄露。' });
    await repository.createIssue(yesterday, first.versionId);

    await service.ensureCurrentIssue(new Date());

    const current = await request(app.getHttpServer())
      .get('/api/v1/literature/issues/current')
      .expect(200);
    expect(current.body.status).toBe('PUBLISHED');
    expect(current.body.issueDate).toBe(formatIssueDate(today));
    expect(JSON.stringify(current.body)).not.toContain('API 正文不应泄露');
    expect(current.body.version).not.toHaveProperty('bodyMarkdown');

    const historical = await request(app.getHttpServer())
      .get(`/api/v1/literature/issues/${formatIssueDate(yesterday)}`)
      .expect(200);
    expect(historical.body.issueDate).toBe(formatIssueDate(yesterday));

    const month = formatIssueDate(today).slice(0, 7);
    const calendar = await request(app.getHttpServer())
      .get(`/api/v1/literature/issues/calendar?month=${month}`)
      .expect(200);
    expect(calendar.body.days).toHaveLength(parseMonth(month)?.dates.length ?? 0);
    expect(calendar.body.days.find((day: { date: string }) => day.date === formatIssueDate(today))?.status).toBe(
      'PUBLISHED',
    );

    const recent = await request(app.getHttpServer())
      .get('/api/v1/literature/issues/recent?limit=2')
      .expect(200);
    expect(recent.body.items.length).toBeLessThanOrEqual(2);
    expect(recent.body.items[0].issueDate).toBe(formatIssueDate(today));

    const future = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    await request(app.getHttpServer())
      .get(`/api/v1/literature/issues/${formatIssueDate(future)}`)
      .expect(404);
    await request(app.getHttpServer())
      .get('/api/v1/literature/issues/calendar?month=2026-13')
      .expect(422);
    await request(app.getHttpServer())
      .get('/api/v1/literature/issues/not-a-date')
      .expect(422);
  });

  it('同一作品多版本只占一个候选名额', async () => {
    await seed({ workId: 'a-work', body: '旧正文。' });
    await seed({
      workId: 'a-work',
      body: '新正文。',
      contentHash: hashOf('a-work:v2'),
      grantedAt: new Date('2026-01-03T00:00:00.000Z'),
    });
    await seed({ workId: 'b-work' });

    await service.ensureCurrentIssue(FIXED_NOW);
    const issue = await repository.findIssueByDate(utcDateOnly(FIXED_NOW));
    const workIds = await prisma.dailyIssueRevision.findMany({
      where: { versionId: { not: null } },
      select: { version: { select: { workId: true } } },
    });
    expect(workIds).toHaveLength(1);
    expect(issue?.currentRevision?.version?.workId).toBe('a-work');
  });
});

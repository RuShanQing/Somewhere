import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseLiteratureDocument } from '../../src/modules/literature/domain/literature-front-matter';
import { LiteraryWorkRepository } from '../../src/modules/literature/repositories/literary-work.repository';
import { PrismaService } from '../../src/prisma/prisma.service';
import { closeTestApp, resetDatabase, startTestApp } from './helpers';

const WORK_ID = 'a-window-at-dusk';
const TEST_BODY = '测试专用短句，不是真实作品。\n\n风从走廊尽头吹过来。';

function parsedDocument(overrides: { workId?: string; title?: string; suffix?: string } = {}) {
  const workId = overrides.workId ?? WORK_ID;
  const title = overrides.title ?? '黄昏的窗';
  const suffix = overrides.suffix ?? '';
  const raw = [
    '---',
    'schemaVersion: 1',
    `workId: ${workId}`,
    `title: ${title}`,
    'author: 测试写作者',
    'originalLanguage: zh-Hans',
    'displayLanguage: zh-Hans',
    'form: essay',
    'mood: ordinary-days',
    '---',
    '',
    `${TEST_BODY}${suffix}`,
    '',
  ].join('\n');

  return parseLiteratureDocument({ fileName: `${workId}.md`, raw });
}

async function expectPrismaCode(action: Promise<unknown>, code: string): Promise<void> {
  try {
    await action;
  } catch (error) {
    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((error as Prisma.PrismaClientKnownRequestError).code).toBe(code);
    return;
  }
  throw new Error(`预期 Prisma 错误 ${code}，但没有抛错`);
}

async function seedWork(
  repository: LiteraryWorkRepository,
  overrides: { workId?: string; title?: string } = {},
) {
  const document = parsedDocument(overrides);
  const work = await repository.createWork({ frontMatter: document.frontMatter });
  const version = await repository.appendVersion({
    frontMatter: document.frontMatter,
    contentHash: document.contentHash,
    contentBody: document.body,
    sourcePath: `${document.frontMatter.workId}.md`,
  });
  return { document, work, version };
}

describe('世界来信数据模型', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let repository: LiteraryWorkRepository;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    repository = app.get(LiteraryWorkRepository);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  it('迁移创建了七张文学表', async () => {
    const tables = [
      'literary_works',
      'literary_versions',
      'literary_approvals',
      'literary_public_grants',
      'literary_daily_issues',
      'literary_daily_issue_revisions',
      'literature_sync_records',
    ];

    const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = ANY(${tables}::text[])
    `;

    expect(rows.map((row) => row.table_name).sort()).toEqual([...tables].sort());
  });

  it('workId 与 (workId, sha256) 唯一', async () => {
    const { document } = await seedWork(repository);

    await expectPrismaCode(
      repository.createWork({ frontMatter: document.frontMatter }),
      'P2002',
    );
    await expectPrismaCode(
      repository.appendVersion({
        frontMatter: document.frontMatter,
        contentHash: document.contentHash,
        contentBody: document.body,
        sourcePath: 'a-window-at-dusk.md',
      }),
      'P2002',
    );
  });

  it('UTC 期刊日期唯一', async () => {
    const issueDate = new Date('2026-11-10T00:00:00.000Z');

    await prisma.dailyIssue.create({ data: { issueDate } });
    await expectPrismaCode(prisma.dailyIssue.create({ data: { issueDate } }), 'P2002');
  });

  it('已创建版本的正文与来源不可更新，版本不可删除', async () => {
    const { version } = await seedWork(repository);

    await expect(
      prisma.$executeRaw`UPDATE "literary_versions" SET "content_body" = '被改写' WHERE "id" = ${version.id}::uuid`,
    ).rejects.toThrow(/不可修改/);

    await expect(
      prisma.$executeRaw`UPDATE "literary_versions" SET "source_path" = '/etc/passwd' WHERE "id" = ${version.id}::uuid`,
    ).rejects.toThrow(/不可修改/);

    await expect(
      prisma.$executeRaw`DELETE FROM "literary_versions" WHERE "id" = ${version.id}::uuid`,
    ).rejects.toThrow(/不可删除/);
  });

  it('审批哈希必须与版本一致，作品必须与版本一致', async () => {
    const { document, version } = await seedWork(repository);

    await expect(
      prisma.literaryApproval.create({
        data: {
          versionId: version.id,
          workId: WORK_ID,
          scope: 'ORIGINAL_TEXT',
          contentHash: 'a'.repeat(64),
          rightsType: 'PUBLIC_DOMAIN',
          evidenceKey: `${WORK_ID}/${document.contentHash}/original.json`,
          approvedBy: '维护者',
          approvedAt: new Date('2026-11-01T00:00:00.000Z'),
        },
      }),
    ).rejects.toThrow(/审批哈希/);

    const other = await seedWork(repository, { workId: 'another-work', title: '另一扇窗' });
    await expect(
      prisma.literaryApproval.create({
        data: {
          versionId: version.id,
          workId: other.document.frontMatter.workId,
          scope: 'ORIGINAL_TEXT',
          contentHash: document.contentHash,
          rightsType: 'PUBLIC_DOMAIN',
          evidenceKey: `${other.document.frontMatter.workId}/${other.document.contentHash}/original.json`,
          approvedBy: '维护者',
          approvedAt: new Date('2026-11-01T00:00:00.000Z'),
        },
      }),
    ).rejects.toThrow(/作品与版本不一致/);
  });

  it('公开资格不能指向别的作品的版本', async () => {
    const { version } = await seedWork(repository);
    const other = await seedWork(repository, { workId: 'another-work', title: '另一扇窗' });

    await expect(
      prisma.literaryPublicGrant.create({
        data: {
          versionId: version.id,
          workId: other.document.frontMatter.workId,
          grantedAt: new Date('2026-11-02T00:00:00.000Z'),
        },
      }),
    ).rejects.toThrow(/作品与版本不一致/);
  });

  it('期刊当前修订必须属于本期刊，修订只允许追加', async () => {
    const { version } = await seedWork(repository);
    const first = await prisma.dailyIssue.create({
      data: { issueDate: new Date('2026-11-10T00:00:00.000Z') },
    });
    const second = await prisma.dailyIssue.create({
      data: { issueDate: new Date('2026-11-11T00:00:00.000Z') },
    });
    const revision = await prisma.dailyIssueRevision.create({
      data: {
        issueId: first.id,
        revisionNumber: 1,
        action: 'SELECT',
        versionId: version.id,
      },
    });

    await expect(
      prisma.dailyIssue.update({
        where: { id: second.id },
        data: { currentRevisionId: revision.id },
      }),
    ).rejects.toThrow(/必须属于本期刊/);

    await expect(
      prisma.dailyIssue.update({
        where: { id: first.id },
        data: { currentRevisionId: revision.id },
      }),
    ).resolves.toBeTruthy();

    await expect(
      prisma.dailyIssueRevision.update({
        where: { id: revision.id },
        data: { reason: '试图改写' },
      }),
    ).rejects.toThrow(/只允许追加/);

    await expect(
      prisma.$executeRaw`DELETE FROM "literary_daily_issue_revisions" WHERE "id" = ${revision.id}::uuid`,
    ).rejects.toThrow(/只允许追加/);
  });

  it('撤回修订不得携带版本', async () => {
    const { version } = await seedWork(repository);
    const issue = await prisma.dailyIssue.create({
      data: { issueDate: new Date('2026-11-10T00:00:00.000Z') },
    });

    await expect(
      prisma.dailyIssueRevision.create({
        data: {
          issueId: issue.id,
          revisionNumber: 1,
          action: 'WITHDRAW',
          versionId: version.id,
        },
      }),
    ).rejects.toThrow(/literary_daily_issue_revisions_action_version_check/);
  });

  it('当前版本指针必须属于同一作品', async () => {
    const first = await seedWork(repository);
    const second = await seedWork(repository, { workId: 'another-work', title: '另一扇窗' });

    await expect(
      repository.promoteCurrentVersion(first.document.frontMatter.workId, second.version.id),
    ).rejects.toThrow(/必须属于同一作品/);

    const promoted = await repository.promoteCurrentVersion(
      first.document.frontMatter.workId,
      first.version.id,
    );
    expect(promoted.currentVersionId).toBe(first.version.id);

    const versions = await repository.listVersions(first.document.frontMatter.workId);
    expect(versions).toHaveLength(1);
    expect(versions[0]?.contentBody).toBe(first.document.body);
  });

  it('来源路径不能是绝对路径或包含上级目录', async () => {
    const document = parsedDocument();

    await expect(
      prisma.literaryVersion.create({
        data: {
          workId: document.frontMatter.workId,
          contentHash: document.contentHash,
          schemaVersion: 1,
          contentBody: document.body,
          sourcePath: '/etc/passwd',
          title: document.frontMatter.title,
          authorName: document.frontMatter.author,
          originalLanguage: document.frontMatter.originalLanguage,
          displayLanguage: document.frontMatter.displayLanguage,
          form: document.frontMatter.form,
          mood: document.frontMatter.mood,
        },
      }),
    ).rejects.toThrow(/literary_versions_source_path_check/);
  });
});

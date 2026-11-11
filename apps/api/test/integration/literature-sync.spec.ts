import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppConfig } from '../../src/config/app-config';
import { LiteratureSyncRepository } from '../../src/modules/literature/repositories/literature-sync.repository';
import { LiteratureSyncService } from '../../src/modules/literature/sync/literature-sync.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { closeTestApp, resetDatabase, startTestApp } from './helpers';

interface WorkOptions {
  workId: string;
  body?: string;
  form?: 'ESSAY' | 'POEM' | 'LETTER' | 'EXCERPT';
  mood?: 'ORDINARY_DAYS' | 'SOLITUDE_AND_ALONENESS';
  approvedAt?: Date;
  evidenceValidUntil?: string | null;
  writeRights?: boolean;
  writeFile?: boolean;
  markdownOverride?: string;
}

interface ApprovalEntry {
  workId: string;
  versionSha256: string;
  scope: 'ORIGINAL_TEXT';
  rightsType: 'LICENSED';
  evidenceKey: string;
  approvedBy: string;
  approvedAt: string;
  expiresAt: string | null;
  file: string;
  status: 'APPROVED';
}

const roots: string[] = [];

function sha256(value: string): string {
  return createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

function markdown(options: WorkOptions): string {
  return [
    '---',
    'schemaVersion: 1',
    `workId: ${options.workId}`,
    `title: 作品 ${options.workId}`,
    'author: 测试作者',
    'originalLanguage: zh-Hans',
    'displayLanguage: zh-Hans',
    `form: ${options.form ?? 'essay'}`,
    `mood: ${options.mood ?? 'ordinary-days'}`,
    '---',
    '',
    options.body ?? `这是 ${options.workId} 的正文。`,
    '',
  ].join('\n');
}

class LibraryBuilder {
  readonly root: string;
  private readonly approvals: ApprovalEntry[] = [];

  constructor() {
    const base = mkdtempSync(join(tmpdir(), 'somewhere-sync-'));
    this.root = join(base, 'library');
    mkdirSync(join(this.root, 'approved'), { recursive: true });
    mkdirSync(join(this.root, 'rights'), { recursive: true });
    roots.push(base);
  }

  addWork(options: WorkOptions): { contentHash: string; markdown: string } {
    const text = options.markdownOverride ?? markdown(options);
    const contentHash = sha256(text);

    if (options.writeFile !== false) {
      writeFileSync(join(this.root, 'approved', `${options.workId}.md`), text, 'utf8');
    }

    if (options.writeRights !== false) {
      const dir = join(this.root, 'rights', options.workId, contentHash);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'original.json'),
        JSON.stringify(
          {
            schemaVersion: 1,
            workId: options.workId,
            versionSha256: contentHash,
            scope: 'ORIGINAL_TEXT',
            rightsType: 'LICENSED',
            holder: '示例权利人',
            territory: 'WORLD',
            validFrom: '2026-01-01T00:00:00.000Z',
            validUntil: options.evidenceValidUntil ?? '2027-01-01T00:00:00.000Z',
            evidence: [
              {
                type: 'SOURCE_URL',
                value: 'https://example.test/rights',
                capturedAt: '2026-10-01T00:00:00.000Z',
              },
            ],
            verifiedBy: '维护者',
            verifiedAt: '2026-10-02T00:00:00.000Z',
          },
          null,
          2,
        ),
      );
    }

    this.approvals.push({
      workId: options.workId,
      versionSha256: contentHash,
      scope: 'ORIGINAL_TEXT',
      rightsType: 'LICENSED',
      evidenceKey: `${options.workId}/${contentHash}/original.json`,
      approvedBy: '维护者',
      approvedAt: (options.approvedAt ?? new Date('2026-11-01T00:00:00.000Z')).toISOString(),
      expiresAt: null,
      file: `approved/${options.workId}.md`,
      status: 'APPROVED',
    });

    this.writeApprovals();
    return { contentHash, markdown: text };
  }

  writeApprovals(): void {
    writeFileSync(
      join(this.root, 'approvals.json'),
      JSON.stringify({ schemaVersion: 1, approvals: this.approvals, withdrawals: [] }, null, 2),
    );
  }

  removeApprovals(): void {
    rmSync(join(this.root, 'approvals.json'));
  }
}

afterEach(() => {
  while (roots.length > 0) {
    const base = roots.pop();
    if (base !== undefined) {
      rmSync(base, { recursive: true, force: true });
    }
  }
});

describe('世界来信增量同步', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let service: LiteratureSyncService;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    service = app.get(LiteratureSyncService);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  it('合法文件入库，重复扫描保持幂等', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'a-window-at-dusk' });

    const first = await service.scan({ libraryDir: library.root });
    expect(first.approvals).toBe('OK');
    expect(first.synced).toBe(1);
    expect(first.rejected).toBe(0);

    const version = await prisma.literaryVersion.findFirst({
      where: { workId: 'a-window-at-dusk' },
    });
    expect(version?.contentBody).toContain('这是 a-window-at-dusk 的正文');
    const grant = await prisma.literaryPublicGrant.findUnique({
      where: { versionId: version?.id ?? '' },
    });
    expect(grant?.revokedAt).toBeNull();

    const second = await service.scan({ libraryDir: library.root });
    expect(second.unchanged).toBe(1);
    expect(await prisma.literaryVersion.count()).toBe(1);

    const records = await prisma.literatureSyncRecord.findMany({
      orderBy: { createdAt: 'asc' },
    });
    expect(records.map((record) => record.status)).toEqual(['SYNCED', 'UNCHANGED']);
    expect(JSON.stringify(second)).not.toContain('这是 a-window-at-dusk 的正文');
  });

  it('正文被修改但未重新审批时不导入新版', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'edited-work' });
    await service.scan({ libraryDir: library.root });

    writeFileSync(
      join(library.root, 'approved', 'edited-work.md'),
      markdown({ workId: 'edited-work', body: '修改后的正文。' }),
      'utf8',
    );

    const summary = await service.scan({ libraryDir: library.root });
    expect(summary.rejected).toBe(1);
    expect(summary.issues[0]?.code).toBe('NOT_APPROVED');
    expect(await prisma.literaryVersion.count()).toBe(1);
  });

  it('单文件错误被隔离，不阻塞其他合法文件', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'good-work' });
    library.addWork({
      workId: 'broken-work',
      markdownOverride: '---\nworkId: [未闭合\n---\n正文\n',
    });

    const summary = await service.scan({ libraryDir: library.root });
    expect(summary.synced).toBe(1);
    expect(summary.rejected).toBe(1);
    expect(summary.issues.some((issue) => issue.code === 'INVALID_MARKDOWN')).toBe(true);

    const versions = await prisma.literaryVersion.findMany();
    expect(versions.map((version) => version.workId)).toEqual(['good-work']);
  });

  it('审批清单缺失或目录缺失不会批量撤回', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'stable-work' });
    await service.scan({ libraryDir: library.root });

    library.removeApprovals();
    const missingApprovals = await service.scan({ libraryDir: library.root });
    expect(missingApprovals.approvals).toBe('MISSING');

    const missingDir = await service.scan({
      libraryDir: join(library.root, 'not-there'),
    });
    expect(missingDir.issues[0]?.code).toBe('LIBRARY_MISSING');

    const grant = await prisma.literaryPublicGrant.findFirst({ where: { workId: 'stable-work' } });
    expect(grant?.revokedAt).toBeNull();
  });

  it('批准文件缺失只记录 MISSING，不撤回公开资格', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'vanished-work' });
    await service.scan({ libraryDir: library.root });

    rmSync(join(library.root, 'approved', 'vanished-work.md'));
    const summary = await service.scan({ libraryDir: library.root });

    expect(summary.missing).toBe(1);
    expect(summary.issues.some((issue) => issue.code === 'FILE_MISSING')).toBe(true);
    const grant = await prisma.literaryPublicGrant.findFirst({ where: { workId: 'vanished-work' } });
    expect(grant?.revokedAt).toBeNull();
  });

  it('授权过期或证据缺失时拒绝导入', async () => {
    const expired = new LibraryBuilder();
    expired.addWork({
      workId: 'expired-rights',
      evidenceValidUntil: '2026-02-01T00:00:00.000Z',
    });
    const expiredSummary = await service.scan({ libraryDir: expired.root });
    expect(expiredSummary.issues[0]?.code).toBe('RIGHTS_EXPIRED');

    const noRights = new LibraryBuilder();
    noRights.addWork({ workId: 'no-rights', writeRights: false });
    const noRightsSummary = await service.scan({ libraryDir: noRights.root });
    expect(noRightsSummary.issues[0]?.code).toBe('RIGHTS_MISSING');

    expect(await prisma.literaryVersion.count()).toBe(0);
  });

  it('符号链接文件被跳过而不是跟随到目录外', async () => {
    const library = new LibraryBuilder();
    const outside = join(library.root, '..', 'outside.md');
    writeFileSync(outside, markdown({ workId: 'linked-work' }), 'utf8');
    library.addWork({
      workId: 'linked-work',
      writeFile: false,
      markdownOverride: markdown({ workId: 'linked-work' }),
    });
    symlinkSync(outside, join(library.root, 'approved', 'linked-work.md'));

    const summary = await service.scan({ libraryDir: library.root });
    expect(summary.issues.some((issue) => issue.code === 'SYMLINK_SKIPPED')).toBe(true);
    expect(await prisma.literaryVersion.count()).toBe(0);
  });

  it('数据库写入失败时不留下部分数据', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'db-failure' });

    const failing = {
      findVersion: async () => null,
      syncApprovedVersion: async () => {
        throw new Error('db down');
      },
      recordSync: async () => undefined,
    } as unknown as LiteratureSyncRepository;

    const stubService = new LiteratureSyncService(failing, {
      literatureLibraryDir: library.root,
    } as AppConfig);
    const summary = await stubService.scan({ libraryDir: library.root });

    expect(summary.failed).toBe(1);
    expect(summary.issues[0]?.code).toBe('DB_WRITE_FAILED');
    expect(await prisma.literaryVersion.count()).toBe(0);
  });

  it('中断后恢复：已有版本但缺少公开资格时补全，不重复建版本', async () => {
    const library = new LibraryBuilder();
    const { contentHash } = library.addWork({ workId: 'recover-work' });

    await prisma.literaryWork.create({
      data: {
        workId: 'recover-work',
        title: '作品 recover-work',
        authorName: '测试作者',
        originalLanguage: 'zh-Hans',
        displayLanguage: 'zh-Hans',
        form: 'ESSAY',
        mood: 'ORDINARY_DAYS',
      },
    });
    await prisma.literaryVersion.create({
      data: {
        workId: 'recover-work',
        contentHash,
        schemaVersion: 1,
        contentBody: '这是 recover-work 的正文。',
        sourcePath: 'approved/recover-work.md',
        title: '作品 recover-work',
        authorName: '测试作者',
        originalLanguage: 'zh-Hans',
        displayLanguage: 'zh-Hans',
        form: 'ESSAY',
        mood: 'ORDINARY_DAYS',
      },
    });

    const summary = await service.scan({ libraryDir: library.root });
    expect(summary.unchanged).toBe(1);
    expect(await prisma.literaryVersion.count()).toBe(1);

    const grant = await prisma.literaryPublicGrant.findFirst({ where: { workId: 'recover-work' } });
    expect(grant?.revokedAt).toBeNull();
  });

  it('新增内容同步不会重选当天期刊', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'issue-work', approvedAt: new Date('2026-11-01T00:00:00.000Z') });
    await service.scan({ libraryDir: library.root });

    const version = await prisma.literaryVersion.findFirst({ where: { workId: 'issue-work' } });
    const issue = await prisma.dailyIssue.create({
      data: { issueDate: new Date('2026-11-10T00:00:00.000Z') },
    });
    const revision = await prisma.dailyIssueRevision.create({
      data: {
        issueId: issue.id,
        revisionNumber: 1,
        action: 'SELECT',
        versionId: version?.id ?? '',
      },
    });
    await prisma.dailyIssue.update({
      where: { id: issue.id },
      data: { currentRevisionId: revision.id },
    });

    library.addWork({
      workId: 'issue-work',
      body: '新的正文。',
      approvedAt: new Date('2026-11-11T00:00:00.000Z'),
    });
    await service.scan({ libraryDir: library.root });

    const updated = await prisma.dailyIssue.findUnique({ where: { id: issue.id } });
    expect(updated?.currentRevisionId).toBe(revision.id);
  });

  it('日志与汇总不包含正文或证据内容', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'log-safe', body: '这段正文不应出现在汇总里。' });
    const summary = await service.scan({ libraryDir: library.root });

    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain('这段正文不应出现在汇总里');
    expect(serialized).not.toContain('example.test/rights');
    expect(serialized).not.toContain('示例权利人');
  });

  it('审批清单损坏时整轮跳过', async () => {
    const library = new LibraryBuilder();
    library.addWork({ workId: 'broken-approvals' });
    writeFileSync(join(library.root, 'approvals.json'), '{ 不是 JSON', 'utf8');

    const summary = await service.scan({ libraryDir: library.root });
    expect(summary.approvals).toBe('INVALID');
    expect(summary.synced).toBe(0);
    expect(await prisma.literaryVersion.count()).toBe(0);
  });
});

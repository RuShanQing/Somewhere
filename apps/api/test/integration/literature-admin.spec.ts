import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { acquireApprovalsLock } from '../../src/modules/literature/approval/approvals-document';
import { LiteratureAdminService } from '../../src/modules/literature/approval/literature-admin.service';
import type { LiteratureRegistry } from '../../src/modules/literature/approval/literature-registry';
import { LiteratureAdminRepository } from '../../src/modules/literature/repositories/literature-admin.repository';
import { PrismaService } from '../../src/prisma/prisma.service';
import { closeTestApp, resetDatabase, startTestApp } from './helpers';

const WORK_ID = 'a-window-at-dusk';
const BODY = '窗边有一盏灯。\n\n风从走廊尽头吹过来。';

const roots: string[] = [];

function sha256(value: string): string {
  return createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

function markdown(options: { body?: string; originalLanguage?: string; displayLanguage?: string } = {}): string {
  return [
    '---',
    'schemaVersion: 1',
    `workId: ${WORK_ID}`,
    'title: 黄昏的窗',
    'author: 测试写作者',
    `originalLanguage: ${options.originalLanguage ?? 'zh-Hans'}`,
    `displayLanguage: ${options.displayLanguage ?? 'zh-Hans'}`,
    'form: essay',
    'mood: ordinary-days',
    '---',
    '',
    options.body ?? BODY,
    '',
  ].join('\n');
}

function writeRights(root: string, hash: string, scope: 'ORIGINAL_TEXT' | 'TRANSLATION'): void {
  const dir = join(root, 'rights', WORK_ID, hash);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, scope === 'ORIGINAL_TEXT' ? 'original.json' : 'translation.json'),
    JSON.stringify(
      {
        schemaVersion: 1,
        workId: WORK_ID,
        versionSha256: hash,
        scope,
        rightsType: 'LICENSED',
        holder: '示例权利人',
        territory: 'WORLD',
        validFrom: '2026-01-01T00:00:00.000Z',
        validUntil: '2027-01-01T00:00:00.000Z',
        evidence: [
          {
            type: 'SOURCE_URL',
            value: 'https://example.test/rights',
            capturedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
        verifiedBy: '维护者',
        verifiedAt: '2026-11-02T00:00:00.000Z',
      },
      null,
      2,
    ),
  );
}

interface Library {
  root: string;
  contentHash: string;
  markdownText: string;
}

function makeLibrary(options: { body?: string; originalLanguage?: string; displayLanguage?: string } = {}): Library {
  const base = mkdtempSync(join(tmpdir(), 'somewhere-admin-'));
  const root = join(base, 'library');
  mkdirSync(join(root, 'review'), { recursive: true });
  mkdirSync(join(root, 'rights'), { recursive: true });
  roots.push(base);

  const markdownText = markdown(options);
  const contentHash = sha256(markdownText);
  writeFileSync(join(root, 'review', `${WORK_ID}.candidate.md`), markdownText, 'utf8');
  writeFileSync(
    join(root, 'review', `${WORK_ID}.source.json`),
    JSON.stringify({
      workId: WORK_ID,
      candidate: {
        path: `review/${WORK_ID}.candidate.md`,
        contentSha256: contentHash,
      },
    }),
    'utf8',
  );
  writeRights(root, contentHash, 'ORIGINAL_TEXT');

  return { root, contentHash, markdownText };
}

function updateCandidate(root: string, nextMarkdown: string): string {
  const hash = sha256(nextMarkdown);
  writeFileSync(join(root, 'review', `${WORK_ID}.candidate.md`), nextMarkdown, 'utf8');
  writeFileSync(
    join(root, 'review', `${WORK_ID}.source.json`),
    JSON.stringify({
      workId: WORK_ID,
      candidate: { path: `review/${WORK_ID}.candidate.md`, contentSha256: hash },
    }),
    'utf8',
  );
  writeRights(root, hash, 'ORIGINAL_TEXT');
  return hash;
}

function failingRegistry(): LiteratureRegistry {
  return {
    applyApproval: async () => {
      throw new Error('database down');
    },
    rollbackApproval: async () => undefined,
    applyWithdrawal: async () => {
      throw new Error('database down');
    },
  };
}

afterEach(() => {
  while (roots.length > 0) {
    const base = roots.pop();
    if (base !== undefined) {
      rmSync(base, { recursive: true, force: true });
    }
  }
});

describe('世界来信审批与撤回', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let repository: LiteratureAdminRepository;
  let service: LiteratureAdminService;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    repository = app.get(LiteratureAdminRepository);
    service = new LiteratureAdminService(repository);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  it('候选检查通过但不会写数据库或批准文件', () => {
    const { root, contentHash } = makeLibrary();
    const result = service.check(root, WORK_ID);

    expect(result.ok).toBe(true);
    expect(result.contentHash).toBe(contentHash);
    expect(result.scopes).toEqual(['ORIGINAL_TEXT']);
    expect(existsSync(join(root, 'approved', `${WORK_ID}.md`))).toBe(false);
    expect(existsSync(join(root, 'approvals.json'))).toBe(false);
  });

  it('正式批准写入精确哈希、公开资格与审计', async () => {
    const { root, contentHash } = makeLibrary();
    const result = await service.approve({ root, workId: WORK_ID, approvedBy: '维护者' });

    expect(result.created).toBe(true);
    expect(result.contentHash).toBe(contentHash);

    const approved = readFileSync(join(root, 'approved', `${WORK_ID}.md`), 'utf8');
    expect(sha256(approved)).toBe(contentHash);

    const document = JSON.parse(readFileSync(join(root, 'approvals.json'), 'utf8')) as {
      approvals: Array<Record<string, unknown>>;
    };
    expect(document.approvals[0]).toMatchObject({
      workId: WORK_ID,
      versionSha256: contentHash,
      file: `approved/${WORK_ID}.md`,
      status: 'APPROVED',
      approvedBy: '维护者',
    });

    const version = await prisma.literaryVersion.findUnique({
      where: { workId_contentHash: { workId: WORK_ID, contentHash } },
    });
    expect(version).not.toBeNull();
    const grant = await prisma.literaryPublicGrant.findUnique({
      where: { versionId: version?.id ?? '' },
    });
    expect(grant?.revokedAt).toBeNull();

    const work = await prisma.literaryWork.findUnique({ where: { workId: WORK_ID } });
    expect(work?.currentVersionId).toBe(version?.id);

    const audit = await prisma.literatureAuditRecord.findMany({ where: { workId: WORK_ID } });
    expect(audit).toHaveLength(1);
    expect(audit[0]?.action).toBe('APPROVE');
  });

  it('缺少私有使用权限证据时不能批准', async () => {
    const { root, contentHash } = makeLibrary();
    rmSync(join(root, 'rights', WORK_ID, contentHash), { recursive: true, force: true });

    expect(service.check(root, WORK_ID).issues[0]?.code).toBe('APPROVAL_RIGHTS_MISSING');
    await expect(service.approve({ root, workId: WORK_ID, approvedBy: '维护者' })).rejects.toThrow(
      /权限证据/,
    );

    expect(existsSync(join(root, 'approved', `${WORK_ID}.md`))).toBe(false);
    expect(await prisma.literaryVersion.count()).toBe(0);
  });

  it('候选稿被编辑后旧哈希失配，拒绝批准', async () => {
    const { root } = makeLibrary();
    writeFileSync(
      join(root, 'review', `${WORK_ID}.candidate.md`),
      `${readFileSync(join(root, 'review', `${WORK_ID}.candidate.md`), 'utf8')}多写一行。\n`,
      'utf8',
    );

    const check = service.check(root, WORK_ID);
    expect(check.ok).toBe(false);
    expect(check.issues[0]?.code).toBe('APPROVAL_CANDIDATE_MODIFIED');
    await expect(service.approve({ root, workId: WORK_ID, approvedBy: '维护者' })).rejects.toThrow(
      /重新运行整理器/,
    );
  });

  it('一个字节变化生成新版本，旧批准不自动继承', async () => {
    const { root, contentHash: firstHash } = makeLibrary();
    await service.approve({ root, workId: WORK_ID, approvedBy: '维护者' });

    const secondHash = updateCandidate(root, markdown({ body: `${BODY}\n\n多了一行。` }));
    expect(secondHash).not.toBe(firstHash);

    await expect(
      service.approve({ root, workId: WORK_ID, approvedBy: '维护者' }),
    ).rejects.toThrow(/--replace/);

    const versions = await prisma.literaryVersion.findMany({ where: { workId: WORK_ID } });
    expect(versions).toHaveLength(1);
    expect(versions[0]?.contentHash).toBe(firstHash);

    const replaced = await service.approve({
      root,
      workId: WORK_ID,
      approvedBy: '维护者',
      replace: true,
    });
    expect(replaced.contentHash).toBe(secondHash);

    const allVersions = await prisma.literaryVersion.findMany({ where: { workId: WORK_ID } });
    expect(allVersions).toHaveLength(2);

    const oldVersion = allVersions.find((version) => version.contentHash === firstHash);
    const oldGrant = await prisma.literaryPublicGrant.findUnique({
      where: { versionId: oldVersion?.id ?? '' },
    });
    expect(oldGrant?.revokedAt).not.toBeNull();

    const newVersion = allVersions.find((version) => version.contentHash === secondHash);
    const newGrant = await prisma.literaryPublicGrant.findUnique({
      where: { versionId: newVersion?.id ?? '' },
    });
    expect(newGrant?.revokedAt).toBeNull();
  });

  it('重复执行批准是幂等的，不产生重复条目', async () => {
    const { root } = makeLibrary();
    await service.approve({ root, workId: WORK_ID, approvedBy: '维护者' });
    const second = await service.approve({ root, workId: WORK_ID, approvedBy: '维护者' });

    expect(second.created).toBe(false);
    const document = JSON.parse(readFileSync(join(root, 'approvals.json'), 'utf8')) as {
      approvals: unknown[];
    };
    expect(document.approvals).toHaveLength(1);
    expect(await prisma.literatureAuditRecord.count()).toBe(1);
  });

  it('另一个审批正在写清单时拒绝并发操作', async () => {
    const { root } = makeLibrary();
    const release = acquireApprovalsLock(root);

    try {
      await expect(
        service.approve({ root, workId: WORK_ID, approvedBy: '维护者' }),
      ).rejects.toThrow(/正在进行/);
    } finally {
      release();
    }
  });

  it('路径穿越与符号链接被拒绝', () => {
    const { root } = makeLibrary();
    const outside = join(root, '..', 'outside.md');
    writeFileSync(outside, markdown(), 'utf8');

    const candidatePath = join(root, 'review', `${WORK_ID}.candidate.md`);
    rmSync(candidatePath);
    symlinkSync(outside, candidatePath);

    const result = service.check(root, WORK_ID);
    expect(result.ok).toBe(false);
    expect(result.issues[0]?.code).toBe('APPROVAL_PATH_UNSAFE');
  });

  it('译文语言不同时必须同时具备两份证据', () => {
    const { root, contentHash } = makeLibrary({ originalLanguage: 'en', displayLanguage: 'zh-Hans' });

    expect(service.check(root, WORK_ID).issues[0]?.code).toBe('APPROVAL_RIGHTS_MISSING');
    writeRights(root, contentHash, 'TRANSLATION');

    const result = service.check(root, WORK_ID);
    expect(result.ok).toBe(true);
    expect(result.scopes).toEqual(['ORIGINAL_TEXT', 'TRANSLATION']);
  });

  it('撤回先阻断数据库，再归档文件并写清单', async () => {
    const { root, contentHash } = makeLibrary();
    await service.approve({ root, workId: WORK_ID, approvedBy: '维护者' });

    const result = await service.withdraw({
      root,
      workId: WORK_ID,
      actor: '维护者',
      reason: '授权复核',
    });

    expect(result.dbBlocked).toBe(true);
    expect(result.archivedFile).toContain('approved/.archive/');

    const version = await prisma.literaryVersion.findUnique({
      where: { workId_contentHash: { workId: WORK_ID, contentHash } },
    });
    const activeGrant = await prisma.literaryPublicGrant.findMany({
      where: { versionId: version?.id ?? '', revokedAt: null },
    });
    expect(activeGrant).toHaveLength(0);

    const work = await prisma.literaryWork.findUnique({ where: { workId: WORK_ID } });
    expect(work?.currentVersionId).toBeNull();

    const audit = await prisma.literatureAuditRecord.findMany({
      where: { workId: WORK_ID, action: 'WITHDRAW' },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]?.reason).toBe('授权复核');

    const document = JSON.parse(readFileSync(join(root, 'approvals.json'), 'utf8')) as {
      withdrawals: Array<Record<string, unknown>>;
    };
    expect(document.withdrawals[0]).toMatchObject({
      workId: WORK_ID,
      versionSha256: contentHash,
      status: 'WITHDRAWN',
      reason: '授权复核',
    });

    expect(existsSync(join(root, 'approved', `${WORK_ID}.md`))).toBe(false);
  });

  it('数据库失败时撤回不报告成功，也不移动本地文件', async () => {
    const { root } = makeLibrary();
    await service.approve({ root, workId: WORK_ID, approvedBy: '维护者' });
    const before = readFileSync(join(root, 'approvals.json'), 'utf8');
    const approvedPath = join(root, 'approved', `${WORK_ID}.md`);
    const approvedBefore = readFileSync(approvedPath, 'utf8');

    const failing = new LiteratureAdminService(failingRegistry());
    await expect(
      failing.withdraw({ root, workId: WORK_ID, actor: '维护者', reason: '授权复核' }),
    ).rejects.toThrow(/数据库未能阻断/);

    expect(readFileSync(join(root, 'approvals.json'), 'utf8')).toBe(before);
    expect(readFileSync(approvedPath, 'utf8')).toBe(approvedBefore);

    const grant = await prisma.literaryPublicGrant.findFirst({ where: { workId: WORK_ID } });
    expect(grant?.revokedAt).toBeNull();
  });

  it('撤回同时登记当期期刊替补需求', async () => {
    const { root, contentHash } = makeLibrary();
    await service.approve({ root, workId: WORK_ID, approvedBy: '维护者' });

    const version = await prisma.literaryVersion.findUnique({
      where: { workId_contentHash: { workId: WORK_ID, contentHash } },
    });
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

    const result = await service.withdraw({
      root,
      workId: WORK_ID,
      actor: '维护者',
      reason: '授权复核',
    });
    expect(result.issueRevisions).toBe(1);

    const updated = await prisma.dailyIssue.findUnique({
      where: { id: issue.id },
      include: { currentRevision: true },
    });
    expect(updated?.currentRevision?.action).toBe('WITHDRAW');
    expect(updated?.currentRevision?.versionId).toBeNull();
  });

  it('审计记录只允许追加', async () => {
    const { root } = makeLibrary();
    await service.approve({ root, workId: WORK_ID, approvedBy: '维护者' });
    const audit = await prisma.literatureAuditRecord.findFirstOrThrow({
      where: { workId: WORK_ID },
    });

    await expect(
      prisma.$executeRaw`UPDATE "literature_audit_records" SET "actor" = '伪造' WHERE "id" = ${audit.id}::uuid`,
    ).rejects.toThrow(/只允许追加/);
  });

  it('AI 署名不能执行正式批准', async () => {
    const { root } = makeLibrary();
    await expect(
      service.approve({ root, workId: WORK_ID, approvedBy: 'Codex' }),
    ).rejects.toThrow(/人类维护者/);
    expect(existsSync(join(root, 'approved', `${WORK_ID}.md`))).toBe(false);
  });
});

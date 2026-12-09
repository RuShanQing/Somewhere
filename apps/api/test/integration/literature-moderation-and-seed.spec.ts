import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedWorldLetters } from '../../scripts/seed-world-letters.mts';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
} from './helpers';

const WORK_ID = 'john-keats-to-autumn';

describe('世界来信声明式种子库与后台上下架', () => {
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

  async function counts() {
    const [works, versions, grants, approvals, issues] = await Promise.all([
      prisma.literaryWork.count(),
      prisma.literaryVersion.count(),
      prisma.literaryPublicGrant.count(),
      prisma.literaryApproval.count(),
      prisma.dailyIssue.count(),
    ]);
    return { works, versions, grants, approvals, issues };
  }

  it('幂等导入 36 篇公有领域作品与静态向量，零外部 fetch，重复执行不产生重复数据', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.reject(new Error('禁止外部网络调用')));
    try {
      const first = await seedWorldLetters(prisma);
      expect(first.works).toBeGreaterThanOrEqual(30);
      expect(first.works).toBeLessThanOrEqual(60);
      expect(first.versionsCreated).toBe(first.works);
      expect(first.grantsCreated).toBe(first.works);
      expect(first.approvalsCreated).toBe(first.works);
      expect(first.issueCreated).toBe(true);
      const afterFirst = await counts();
      expect(afterFirst).toEqual({
        works: first.works,
        versions: first.works,
        grants: first.works,
        approvals: first.works,
        issues: 1,
      });

      const second = await seedWorldLetters(prisma);
      expect(second.versionsCreated).toBe(0);
      expect(second.grantsCreated).toBe(0);
      expect(second.approvalsCreated).toBe(0);
      expect(second.issueCreated).toBe(false);
      expect(await counts()).toEqual(afterFirst);
      expect(fetchSpy).not.toHaveBeenCalled();

      const withEmbedding = await prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*)::bigint AS count FROM "literary_versions" WHERE "static_embedding" IS NOT NULL
      `;
      expect(Number(withEmbedding[0]!.count)).toBe(afterFirst.works);
    } finally {
      fetchSpy.mockRestore();
    }

    const work = await prisma.literaryWork.findUniqueOrThrow({ where: { workId: WORK_ID } });
    expect(work.publicDomainBasis).toContain('公有领域');
    expect(work.licenseRef).toContain('PD-old-100');
    expect(work.publishDate).toBe('1820');
  });

  it('未登录 401、C 端会话 401；两种管理员角色均可读取列表并筛选检索', async () => {
    await seedWorldLetters(prisma);
    const { cookie } = await seedAdminSession(app);
    const moderator = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });

    await request(app.getHttpServer()).get('/api/v1/admin/literature').expect(401);

    const register = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: 'lit.reader@example.test' }))
      .expect(201);
    const userCookie = sessionCookiePair(register);
    await request(app.getHttpServer())
      .get('/api/v1/admin/literature')
      .set('Cookie', userCookie)
      .expect(401);

    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/literature')
      .set('Cookie', cookie)
      .expect(200);
    expect(list.body.items.length).toBeGreaterThanOrEqual(30);
    const item = list.body.items.find((entry: { workId: string }) => entry.workId === WORK_ID);
    expect(item).toMatchObject({
      title: 'To Autumn',
      authorName: 'John Keats',
      status: 'ONLINE',
      isTakenDown: false,
      hasStaticEmbedding: true,
      revokedAt: null,
    });
    expect(item.publicDomainBasis).toContain('公有领域');
    expect(item.licenseRef).toContain('PD-old-100');
    expect(item.publishDate).toBe('1820');
    expect(item.currentVersionId).toEqual(expect.any(String));

    const takenDown = await request(app.getHttpServer())
      .get('/api/v1/admin/literature?status=TAKEN_DOWN')
      .set('Cookie', cookie)
      .expect(200);
    expect(takenDown.body.items).toHaveLength(0);

    const searched = await request(app.getHttpServer())
      .get('/api/v1/admin/literature?query=keats')
      .set('Cookie', moderator.cookie)
      .expect(200);
    expect(searched.body.items.length).toBeGreaterThan(0);
    for (const entry of searched.body.items) {
      expect(`${entry.title}${entry.authorName}${entry.workId}`.toLowerCase()).toContain('keats');
    }

    await request(app.getHttpServer())
      .get('/api/v1/admin/literature?status=UNKNOWN')
      .set('Cookie', cookie)
      .expect(422);
  });

  it('一键下架即时 404、审计只追加、重复下架 409，重跑种子不复活', async () => {
    await seedWorldLetters(prisma);
    const { admin, cookie } = await seedAdminSession(app);

    await request(app.getHttpServer()).get(`/api/v1/literature/${WORK_ID}`).expect(200);

    const takedown = await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${WORK_ID}/takedown`)
      .set('Cookie', cookie)
      .send({ reason: '版权复核' })
      .expect(200);
    expect(takedown.body).toMatchObject({
      workId: WORK_ID,
      status: 'TAKEN_DOWN',
      isTakenDown: true,
    });
    expect(takedown.body.revokedAt).toEqual(expect.any(String));

    await request(app.getHttpServer()).get(`/api/v1/literature/${WORK_ID}`).expect(404);
    const archive = await request(app.getHttpServer())
      .get('/api/v1/literature?limit=50')
      .expect(200);
    expect(
      archive.body.items.some((entry: { workId: string }) => entry.workId === WORK_ID),
    ).toBe(false);

    const audits = await prisma.literatureAuditRecord.findMany({ where: { workId: WORK_ID } });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'TAKEDOWN',
      actor: admin.id,
      reason: '版权复核',
    });
    await expect(
      prisma.literatureAuditRecord.update({
        where: { id: audits[0]!.id },
        data: { reason: '试图改写' },
      }),
    ).rejects.toThrow(/只允许追加/);
    await expect(
      prisma.$executeRaw`DELETE FROM "literature_audit_records" WHERE "id" = ${audits[0]!.id}::uuid`,
    ).rejects.toThrow(/只允许追加/);

    const repeat = await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${WORK_ID}/takedown`)
      .set('Cookie', cookie)
      .send({})
      .expect(409);
    expect(repeat.body.code).toBe('LITERATURE_STATE_CONFLICT');

    // 关键不变量：管理员已下架的作品重跑种子脚本不得自动复活上线。
    const rerun = await seedWorldLetters(prisma);
    expect(rerun.versionsCreated).toBe(0);
    expect(rerun.grantsCreated).toBe(0);
    const grant = await prisma.literaryPublicGrant.findFirstOrThrow({
      where: { workId: WORK_ID },
    });
    expect(grant.revokedAt).not.toBeNull();
    await request(app.getHttpServer()).get(`/api/v1/literature/${WORK_ID}`).expect(404);
    expect(await prisma.literatureAuditRecord.count({ where: { workId: WORK_ID } })).toBe(1);
  });

  it('恢复上线即时恢复公开读取并追加 RESTORE 审计；重复恢复 409；撤回审批一并恢复', async () => {
    await seedWorldLetters(prisma);
    const { admin, cookie } = await seedAdminSession(app);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${WORK_ID}/takedown`)
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    // 模拟历史撤回：审批 withdrawnAt 非空时恢复上线必须一并恢复。
    await prisma.literaryApproval.updateMany({
      where: { workId: WORK_ID },
      data: { withdrawnAt: new Date() },
    });
    await request(app.getHttpServer()).get(`/api/v1/literature/${WORK_ID}`).expect(404);

    const restore = await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${WORK_ID}/restore`)
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    expect(restore.body).toMatchObject({
      workId: WORK_ID,
      status: 'ONLINE',
      isTakenDown: false,
      revokedAt: null,
    });

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/literature/${WORK_ID}`)
      .expect(200);
    expect(detail.body.workId).toBe(WORK_ID);
    const approval = await prisma.literaryApproval.findFirstOrThrow({
      where: { workId: WORK_ID },
    });
    expect(approval.withdrawnAt).toBeNull();

    const audits = await prisma.literatureAuditRecord.findMany({
      where: { workId: WORK_ID },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((record) => record.action)).toEqual(['TAKEDOWN', 'RESTORE']);
    expect(audits[1]).toMatchObject({ actor: admin.id, reason: '管理员后台恢复上线' });

    const repeat = await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${WORK_ID}/restore`)
      .set('Cookie', cookie)
      .send({})
      .expect(409);
    expect(repeat.body.code).toBe('LITERATURE_STATE_CONFLICT');
  });

  it('不存在或非法 workId 统一 404；下架默认原因写入审计', async () => {
    await seedWorldLetters(prisma);
    const { cookie } = await seedAdminSession(app);

    await request(app.getHttpServer())
      .post('/api/v1/admin/literature/no-such-work/takedown')
      .set('Cookie', cookie)
      .send({})
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/admin/literature/no-such-work/restore')
      .set('Cookie', cookie)
      .send({})
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/admin/literature/Bad_Work/restore')
      .set('Cookie', cookie)
      .send({})
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${WORK_ID}/takedown`)
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    const audit = await prisma.literatureAuditRecord.findFirstOrThrow({
      where: { workId: WORK_ID },
    });
    expect(audit.reason).toBe('管理员后台下架');
  });

  it('过期授权（未撤销但已过期）：takedown 409，restore 成功恢复为 ONLINE', async () => {
    await seedWorldLetters(prisma);
    const { cookie } = await seedAdminSession(app);
    await prisma.literaryPublicGrant.updateMany({
      where: { workId: WORK_ID },
      data: {
        grantedAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await request(app.getHttpServer()).get(`/api/v1/literature/${WORK_ID}`).expect(404);

    const takedown = await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${WORK_ID}/takedown`)
      .set('Cookie', cookie)
      .send({})
      .expect(409);
    expect(takedown.body.code).toBe('LITERATURE_STATE_CONFLICT');

    const restore = await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${WORK_ID}/restore`)
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    expect(restore.body).toMatchObject({ status: 'ONLINE', isTakenDown: false, revokedAt: null });
    const grant = await prisma.literaryPublicGrant.findFirstOrThrow({
      where: { workId: WORK_ID },
    });
    expect(grant.expiresAt).toBeNull();
    await request(app.getHttpServer()).get(`/api/v1/literature/${WORK_ID}`).expect(200);
  });

  it('当日期刊作品被下架后 current 即时 UNAVAILABLE，恢复上线后重回 PUBLISHED', async () => {
    await seedWorldLetters(prisma);
    const { cookie } = await seedAdminSession(app);

    const before = await request(app.getHttpServer())
      .get('/api/v1/literature/issues/current')
      .expect(200);
    expect(before.body.status).toBe('PUBLISHED');
    const issueWorkId = before.body.version.workId as string;

    await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${issueWorkId}/takedown`)
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    const unavailable = await request(app.getHttpServer())
      .get('/api/v1/literature/issues/current')
      .expect(200);
    expect(unavailable.body.status).toBe('UNAVAILABLE');
    expect(unavailable.body.version).toBeNull();

    await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${issueWorkId}/restore`)
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    const restored = await request(app.getHttpServer())
      .get('/api/v1/literature/issues/current')
      .expect(200);
    expect(restored.body.status).toBe('PUBLISHED');
    expect(restored.body.version.workId).toBe(issueWorkId);
  });

  it('清空期刊后重跑种子：不选已下架首篇，改选另一篇公开作品；全部下架则跳过创建', async () => {
    await seedWorldLetters(prisma);
    const { cookie } = await seedAdminSession(app);
    const firstWorkId = 'su-shi-ji-chengtian-si-ye-you';

    await request(app.getHttpServer())
      .post(`/api/v1/admin/literature/${firstWorkId}/takedown`)
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    // TRUNCATE 绕过只追加触发器，仅用于构造「当日尚无期刊」的隔离夹具。
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "literary_daily_issue_revisions", "literary_daily_issues" CASCADE',
    );

    const rerun = await seedWorldLetters(prisma);
    expect(rerun.issueCreated).toBe(true);
    const current = await request(app.getHttpServer())
      .get('/api/v1/literature/issues/current')
      .expect(200);
    expect(current.body.status).toBe('PUBLISHED');
    expect(current.body.version.workId).not.toBe(firstWorkId);

    // 全部作品失去公开授权后，种子脚本不得凭空创建期刊。
    await prisma.literaryPublicGrant.updateMany({
      where: {},
      data: { revokedAt: new Date() },
    });
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "literary_daily_issue_revisions", "literary_daily_issues" CASCADE',
    );
    const skipped = await seedWorldLetters(prisma);
    expect(skipped.issueCreated).toBe(false);
    expect(await prisma.dailyIssue.count()).toBe(0);
  });
});
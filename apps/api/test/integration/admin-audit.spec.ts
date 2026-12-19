import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedWorldLetters } from '../../scripts/seed-world-letters.mts';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  sessionCookiePair,
  startTestApp,
} from './helpers';
import { createSafetyFixtures, SHORT_BODY } from './safety-report-fixtures';
import { createStoryFixtures, RAIN_BODY } from './story-fixtures';

const AUDIT_PATHS = [
  '/api/v1/admin/audit/admin-accounts',
  '/api/v1/admin/audit/restrictions',
  '/api/v1/admin/audit/story-reviews',
  '/api/v1/admin/audit/evidence-access',
  '/api/v1/admin/audit/literature',
  '/api/v1/admin/audit/taxonomy',
] as const;

const WORK_ID = 'john-keats-to-autumn';

interface ListBody {
  items: Array<Record<string, unknown>>;
  nextCursor: string | null;
}

interface ApiErrorBody {
  code: string;
  details?: string[];
}

let sequence = 0;
function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `audit.${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('ROLES-P0-12 · 多维度只读审计检索中心（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let safety: ReturnType<typeof createSafetyFixtures>;
  let stories: ReturnType<typeof createStoryFixtures>;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    prisma = app.get(PrismaService);
    safety = createSafetyFixtures(app);
    stories = createStoryFixtures(app);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function getAudit(
    path: string,
    cookie: string,
    params: Record<string, string> = {},
  ): Promise<ListBody> {
    const search = new URLSearchParams(params).toString();
    const response = await server()
      .get(`${path}${search ? `?${search}` : ''}`)
      .set('Cookie', cookie)
      .expect(200);
    return response.body as ListBody;
  }

  async function registerUser(prefix: string): Promise<{ id: string; cookie: string }> {
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: `${prefix}旅人` }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
    };
  }

  it('匿名与 C 端 user_token 全部 401；两种管理员均可只读；写方法一律拒绝', async () => {
    const user = await registerUser('普通用户');
    const superAdmin = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    const moderator = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });

    for (const path of AUDIT_PATHS) {
      const anonymous = await server().get(path);
      expect(anonymous.status).toBe(401);
      expect((anonymous.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

      const withUserCookie = await server().get(path).set('Cookie', user.cookie);
      expect(withUserCookie.status).toBe(401);
      expect((withUserCookie.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

      for (const { cookie } of [superAdmin, moderator]) {
        await server().get(path).set('Cookie', cookie).expect(200);
      }

      const posted = await server().post(path).set('Cookie', superAdmin.cookie).send({});
      expect([404, 405]).toContain(posted.status);
      const deleted = await server().delete(path).set('Cookie', superAdmin.cookie);
      expect([404, 405]).toContain(deleted.status);
    }
  });

  it('admin-accounts：CREATE / ROLE_CHANGE / STATUS_CHANGE 按操作人 / 动作 / 目标检索与分页', async () => {
    const { admin, cookie } = await seedAdminSession(app, { displayName: '值夜人' });
    const created: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const response = await server()
        .post('/api/v1/admin/accounts')
        .set('Cookie', cookie)
        .send({
          email: uniqueEmail(`新管理员${index}`),
          password: 'fictional-admin-passphrase',
          displayName: `新管理员${index}`,
        })
        .expect(201);
      created.push((response.body as { id: string }).id);
    }
    const target = created[0]!;
    await server()
      .patch(`/api/v1/admin/accounts/${target}`)
      .set('Cookie', cookie)
      .send({ role: 'SUPER_ADMIN' })
      .expect(200);
    await server()
      .patch(`/api/v1/admin/accounts/${target}`)
      .set('Cookie', cookie)
      .send({ isActive: false })
      .expect(200);

    const byActor = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      actorAdminId: admin.id,
      limit: '50',
    });
    expect(byActor.items).toHaveLength(5);
    expect(JSON.stringify(byActor)).not.toContain('"email"');
    for (const item of byActor.items) {
      expect(item.actorAdminId).toBe(admin.id);
      expect(item.actorDisplayName).toBe('值夜人');
    }

    const creates = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      action: 'CREATE',
    });
    expect(creates.items).toHaveLength(3);
    const roleChanges = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      action: 'ROLE_CHANGE',
    });
    expect(roleChanges.items).toHaveLength(1);
    expect(roleChanges.items[0]).toMatchObject({
      targetAdminId: target,
      fromRole: 'CONTENT_MODERATOR',
      toRole: 'SUPER_ADMIN',
    });

    const byTarget = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      targetId: target,
    });
    expect(byTarget.items).toHaveLength(3);
    expect(new Set(byTarget.items.map((item) => item.action))).toEqual(
      new Set(['CREATE', 'ROLE_CHANGE', 'STATUS_CHANGE']),
    );

    const now = Date.now();
    const inWindow = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      from: new Date(now - 3_600_000).toISOString(),
      to: new Date(now + 3_600_000).toISOString(),
    });
    expect(inWindow.items).toHaveLength(5);
    const future = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      from: new Date(now + 3_600_000).toISOString(),
    });
    expect(future.items).toHaveLength(0);

    const firstPage = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      limit: '2',
    });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).toBeTruthy();
    const secondPage = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      limit: '2',
      cursor: firstPage.nextCursor!,
    });
    expect(secondPage.items).toHaveLength(2);
    const thirdPage = await getAudit('/api/v1/admin/audit/admin-accounts', cookie, {
      limit: '2',
      cursor: secondPage.nextCursor!,
    });
    expect(thirdPage.items).toHaveLength(1);
    expect(thirdPage.nextCursor).toBeNull();
    const all = [...firstPage.items, ...secondPage.items, ...thirdPage.items];
    expect(new Set(all.map((item) => item.id)).size).toBe(5);
    const times = all.map((item) => new Date(item.createdAt as string).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it('restrictions：操作人匹配签发人或解除人；按类型 / 目标检索；绝不含邮箱', async () => {
    const user = await registerUser('被限制用户');
    const { admin: issuer, cookie: issuerCookie } = await seedAdminSession(app, {
      displayName: '签发人',
    });
    const { admin: lifter, cookie: lifterCookie } = await seedAdminSession(app, {
      displayName: '解除人',
    });

    const issued = await server()
      .post(`/api/v1/admin/users/${user.id}/restrictions`)
      .set('Cookie', issuerCookie)
      .send({ type: 'POSTING_RESTRICTED', reasonCode: 'SPAM' })
      .expect(201);
    const orderId = (issued.body as { id: string }).id;
    await server()
      .post(`/api/v1/admin/restrictions/${orderId}/lift`)
      .set('Cookie', lifterCookie)
      .send({ liftedReason: '复核后确认误判' })
      .expect(200);

    const byIssuer = await getAudit('/api/v1/admin/audit/restrictions', issuerCookie, {
      actorAdminId: issuer.id,
    });
    expect(byIssuer.items).toHaveLength(1);
    const byLifter = await getAudit('/api/v1/admin/audit/restrictions', issuerCookie, {
      actorAdminId: lifter.id,
    });
    expect(byLifter.items).toHaveLength(1);
    expect(byLifter.items[0]).toMatchObject({
      id: orderId,
      userId: user.id,
      type: 'POSTING_RESTRICTED',
      actorAdminId: issuer.id,
      liftedByAdminId: lifter.id,
      liftedReason: '复核后确认误判',
    });
    expect(byLifter.items[0]!.actorDisplayName).toBe('签发人');
    expect(byLifter.items[0]!.liftedByDisplayName).toBe('解除人');

    const byType = await getAudit('/api/v1/admin/audit/restrictions', issuerCookie, {
      action: 'POSTING_RESTRICTED',
    });
    expect(byType.items).toHaveLength(1);
    const otherType = await getAudit('/api/v1/admin/audit/restrictions', issuerCookie, {
      action: 'LOGIN_SUSPENDED',
    });
    expect(otherType.items).toHaveLength(0);
    const byTarget = await getAudit('/api/v1/admin/audit/restrictions', issuerCookie, {
      targetId: user.id,
    });
    expect(byTarget.items).toHaveLength(1);

    const raw = JSON.stringify(byLifter);
    expect(raw).not.toContain('"email"');
    expect(raw).not.toContain('@example.test');
  });

  it('restrictions：actorAdminId 匹配签发人或解除人，limit=1 游标完整翻页不重不漏', async () => {
    const user = await registerUser('多限制单用户');
    const { admin: adminA, cookie: cookieA } = await seedAdminSession(app, {
      displayName: '管理员甲',
    });
    const { admin: adminB, cookie: cookieB } = await seedAdminSession(app, {
      displayName: '管理员乙',
    });

    async function issue(cookie: string, type: string): Promise<string> {
      const response = await server()
        .post(`/api/v1/admin/users/${user.id}/restrictions`)
        .set('Cookie', cookie)
        .send({ type, reasonCode: 'SPAM' })
        .expect(201);
      return (response.body as { id: string }).id;
    }
    async function lift(cookie: string, orderId: string): Promise<void> {
      await server()
        .post(`/api/v1/admin/restrictions/${orderId}/lift`)
        .set('Cookie', cookie)
        .send({ liftedReason: '复核后确认误判' })
        .expect(200);
    }

    const order1 = await issue(cookieA, 'POSTING_RESTRICTED');
    const order2 = await issue(cookieB, 'INVITE_RESTRICTED');
    const order3 = await issue(cookieA, 'LOGIN_SUSPENDED');
    await lift(cookieB, order1);
    await lift(cookieA, order2);

    // 甲匹配：order1（签发）、order2（解除）、order3（签发）
    const pages: ListBody[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 3; page += 1) {
      const body = await getAudit('/api/v1/admin/audit/restrictions', cookieA, {
        actorAdminId: adminA.id,
        limit: '1',
        ...(cursor ? { cursor } : {}),
      });
      expect(body.items).toHaveLength(1);
      pages.push(body);
      cursor = body.nextCursor;
    }
    expect(cursor).toBeNull();
    const ids = pages.flatMap((page) => page.items.map((item) => item.id));
    expect(new Set(ids)).toEqual(new Set([order1, order2, order3]));
    const times = pages.map((page) => new Date(page.items[0]!.createdAt as string).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    // 乙匹配：order1（解除）、order2（签发）
    const byB = await getAudit('/api/v1/admin/audit/restrictions', cookieA, {
      actorAdminId: adminB.id,
      limit: '50',
    });
    expect(new Set(byB.items.map((item) => item.id))).toEqual(new Set([order1, order2]));
  });

  it('story-reviews：APPROVE / REMOVE 按审核员 / 故事 / 动作检索；不泄露正文与作者邮箱', async () => {
    const author = await stories.register('故事作者');
    const approver = await stories.makeAdmin();
    const remover = await stories.makeAdmin();
    const city = await stories.cityAt(0);
    const story = await stories.publish(author, approver, {
      cityId: city.id,
      title: '雨夜书店',
    });
    await stories.decide(remover, story.id, 'REMOVE', 'PRIVACY');

    const byApprover = await getAudit('/api/v1/admin/audit/story-reviews', approver.cookie, {
      actorAdminId: approver.id,
    });
    expect(byApprover.items).toHaveLength(1);
    expect(byApprover.items[0]).toMatchObject({
      storyId: story.id,
      action: 'APPROVE',
      actorAdminId: approver.id,
    });
    const byRemover = await getAudit('/api/v1/admin/audit/story-reviews', approver.cookie, {
      actorAdminId: remover.id,
      action: 'REMOVE',
    });
    expect(byRemover.items).toHaveLength(1);
    expect(byRemover.items[0]!.reasonCode).toBe('PRIVACY');

    const byTarget = await getAudit('/api/v1/admin/audit/story-reviews', approver.cookie, {
      targetId: story.id,
    });
    expect(byTarget.items).toHaveLength(2);

    const raw = JSON.stringify(byTarget);
    expect(raw).not.toContain(RAIN_BODY);
    expect(raw).not.toContain(author.email);
    expect(raw).not.toContain('"email"');
  });

  it('evidence-access：仅脱敏字段；严格不含 postcardId / reporterId / email / 取证摘要', async () => {
    const { sender, receiver, postcardId } = await safety.deliveredPair();
    const moderator = await safety.makeModerator();
    const reportId = await safety.openPostcardReport(receiver, postcardId);
    await server()
      .get(`/api/v1/moderation/reports/${reportId}/evidence`)
      .set('Cookie', moderator.cookie)
      .expect(200);

    const body = await getAudit('/api/v1/admin/audit/evidence-access', moderator.cookie);
    expect(body.items).toHaveLength(1);
    const item = body.items[0]!;
    expect(Object.keys(item).sort()).toEqual([
      'action',
      'actorAdminId',
      'actorDisplayName',
      'createdAt',
      'id',
      'reportId',
    ]);
    expect(item).toMatchObject({
      reportId,
      actorAdminId: moderator.id,
      action: 'VIEW',
    });

    const raw = JSON.stringify(body);
    expect(raw).not.toContain('postcardId');
    expect(raw).not.toContain('reporterId');
    expect(raw).not.toContain('email');
    expect(raw).not.toContain('excerpt');
    expect(raw).not.toContain('evidenceId');
    expect(raw).not.toContain(postcardId);
    expect(raw).not.toContain(receiver.id);
    expect(raw).not.toContain(sender.id);
    expect(raw).not.toContain(SHORT_BODY);

    const byActor = await getAudit('/api/v1/admin/audit/evidence-access', moderator.cookie, {
      actorAdminId: moderator.id,
    });
    expect(byActor.items).toHaveLength(1);
    const byReport = await getAudit('/api/v1/admin/audit/evidence-access', moderator.cookie, {
      targetId: reportId,
    });
    expect(byReport.items).toHaveLength(1);
    const byAction = await getAudit('/api/v1/admin/audit/evidence-access', moderator.cookie, {
      action: 'VIEW',
    });
    expect(byAction.items).toHaveLength(1);
    const invalidAction = await server()
      .get('/api/v1/admin/audit/evidence-access?action=APPROVE')
      .set('Cookie', moderator.cookie)
      .expect(422);
    expect((invalidAction.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
  });

  it('literature：TAKEDOWN / RESTORE 按操作人 / workId / 动作检索并附作品标题', async () => {
    await seedWorldLetters(prisma);
    const { admin, cookie } = await seedAdminSession(app);
    await server()
      .post(`/api/v1/admin/literature/${WORK_ID}/takedown`)
      .set('Cookie', cookie)
      .send({ reason: '版权复核' })
      .expect(200);
    await server()
      .post(`/api/v1/admin/literature/${WORK_ID}/restore`)
      .set('Cookie', cookie)
      .send({ reason: '复核完成' })
      .expect(200);

    const byActor = await getAudit('/api/v1/admin/audit/literature', cookie, {
      actorAdminId: admin.id,
    });
    expect(byActor.items).toHaveLength(2);
    const byWork = await getAudit('/api/v1/admin/audit/literature', cookie, {
      targetId: WORK_ID,
    });
    expect(byWork.items).toHaveLength(2);
    for (const item of byWork.items) {
      expect(item.workId).toBe(WORK_ID);
      expect(item.workTitle).toBe('To Autumn');
      expect(item.actorAdminId).toBe(admin.id);
    }
    const takedowns = await getAudit('/api/v1/admin/audit/literature', cookie, {
      action: 'TAKEDOWN',
    });
    expect(takedowns.items).toHaveLength(1);
    expect(takedowns.items[0]!.reason).toBe('版权复核');
    const restores = await getAudit('/api/v1/admin/audit/literature', cookie, {
      action: 'RESTORE',
    });
    expect(restores.items).toHaveLength(1);

    const firstPage = await getAudit('/api/v1/admin/audit/literature', cookie, { limit: '1' });
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.items[0]!.action).toBe('RESTORE');
    expect(firstPage.nextCursor).toBeTruthy();
    const secondPage = await getAudit('/api/v1/admin/audit/literature', cookie, {
      limit: '1',
      cursor: firstPage.nextCursor!,
    });
    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.items[0]!.action).toBe('TAKEDOWN');
    expect(secondPage.nextCursor).toBeNull();
  });

  it('literature：非 UUID 历史操作人可按字符串反查；超长 actorAdminId 422', async () => {
    await seedWorldLetters(prisma);
    const { cookie } = await seedAdminSession(app);
    const work = await prisma.literaryWork.findUniqueOrThrow({
      where: { workId: WORK_ID },
      select: { currentVersion: { select: { id: true, contentHash: true } } },
    });
    await prisma.literatureAuditRecord.create({
      data: {
        workId: WORK_ID,
        versionId: work.currentVersion!.id,
        versionSha256: work.currentVersion!.contentHash,
        action: 'APPROVE',
        actor: 'legacy-curator',
        reason: '历史批准',
      },
    });

    const byLegacy = await getAudit('/api/v1/admin/audit/literature', cookie, {
      actorAdminId: 'legacy-curator',
    });
    expect(byLegacy.items).toHaveLength(1);
    expect(byLegacy.items[0]).toMatchObject({
      workId: WORK_ID,
      actorAdminId: 'legacy-curator',
      actorDisplayName: null,
      action: 'APPROVE',
      reason: '历史批准',
    });

    const tooLong = await server()
      .get(`/api/v1/admin/audit/literature?actorAdminId=${'x'.repeat(121)}`)
      .set('Cookie', cookie)
      .expect(422);
    expect((tooLong.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
  });

  it('taxonomy：真实词表审计检索（CREATE / UPDATE / DISABLE、筛选与分页）及参数 422 校验', async () => {
    const { admin, cookie } = await seedAdminSession(app, { displayName: '词表审计官' });
    const created = await server()
      .post('/api/v1/admin/taxonomy')
      .set('Cookie', cookie)
      .send({ kind: 'TOPIC', code: '星象', label: '星象' })
      .expect(201);
    const taxonomyId = (created.body as { id: string }).id;
    await server()
      .patch(`/api/v1/admin/taxonomy/${taxonomyId}`)
      .set('Cookie', cookie)
      .send({ label: '天文与星象' })
      .expect(200);
    await server()
      .patch(`/api/v1/admin/taxonomy/${taxonomyId}`)
      .set('Cookie', cookie)
      .send({ isActive: false })
      .expect(200);

    const all = await server()
      .get('/api/v1/admin/audit/taxonomy')
      .set('Cookie', cookie)
      .expect(200);
    const allBody = all.body as ListBody & { available: boolean };
    expect(allBody.available).toBe(true);
    expect(allBody.items).toHaveLength(3);
    expect(allBody.items.map((item) => item.action)).toEqual(['DISABLE', 'UPDATE', 'CREATE']);
    expect(allBody.items[0]!.actorDisplayName).toBe('词表审计官');

    const creates = await server()
      .get('/api/v1/admin/audit/taxonomy')
      .set('Cookie', cookie)
      .query({ action: 'CREATE', targetId: taxonomyId, actorAdminId: admin.id })
      .expect(200);
    expect((creates.body as ListBody).items).toHaveLength(1);

    const page1 = await server()
      .get('/api/v1/admin/audit/taxonomy?limit=2')
      .set('Cookie', cookie)
      .expect(200);
    expect((page1.body as ListBody).items).toHaveLength(2);
    expect((page1.body as ListBody).nextCursor).toBeTruthy();
    const page2 = await server()
      .get('/api/v1/admin/audit/taxonomy')
      .set('Cookie', cookie)
      .query({ limit: '2', cursor: (page1.body as ListBody).nextCursor! })
      .expect(200);
    expect((page2.body as ListBody).items).toHaveLength(1);
    expect((page2.body as ListBody).nextCursor).toBeNull();

    for (const query of [
      'limit=51',
      'limit=0',
      'cursor=not-base64',
      'action=BOGUS',
      'actorAdminId=not-a-uuid',
      'from=2026-12-09T10:00:00.000Z&to=2026-12-09T09:00:00.000Z',
    ]) {
      const invalid = await server()
        .get(`/api/v1/admin/audit/taxonomy?${query}`)
        .set('Cookie', cookie)
        .expect(422);
      expect((invalid.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }
  });

  it('通用参数校验：limit 越界 / 非法游标 / from > to / 非法动作 / 非法 UUID 一律 422', async () => {
    const { cookie } = await seedAdminSession(app);
    for (const query of [
      'limit=0',
      'limit=51',
      'limit=abc',
      'cursor=not-base64',
      'from=2026-12-09T10:00:00.000Z&to=2026-12-09T09:00:00.000Z',
      'from=not-a-date',
      'from=20261209',
      'to=20261209T080000Z',
      'action=BOGUS',
      'targetId=not-a-uuid',
      'actorAdminId=not-a-uuid',
    ]) {
      const invalid = await server()
        .get(`/api/v1/admin/audit/admin-accounts?${query}`)
        .set('Cookie', cookie)
        .expect(422);
      expect((invalid.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    }
    const defaultPage = await getAudit('/api/v1/admin/audit/admin-accounts', cookie);
    expect(defaultPage.items).toHaveLength(0);
    expect(defaultPage.nextCursor).toBeNull();
  });
});
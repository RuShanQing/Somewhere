import type { INestApplication } from '@nestjs/common';
import request, { type Test } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  promoteToAdmin,
  registerPayload,
  resetDatabase,
  seedPassage,
  sessionCookiePair,
  startTestApp,
} from './helpers';

interface Account {
  id: string;
  nickname: string;
  email: string;
  cookie: string;
}

interface ApiErrorBody {
  code: string;
  message: string;
  requestId: string;
  details?: string[];
}

interface CreatedInvitationBody {
  id: string;
  state: string;
  expiresAt: string;
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('PAS-06 · 信友发起新共途（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = app.get(PrismaService);
    await ensureCitiesSeeded(app);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  const server = (): ReturnType<typeof request> => request(app.getHttpServer());

  async function register(prefix: string): Promise<Account> {
    const email = uniqueEmail(prefix);
    const nickname = `${prefix}旅人`;
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email, nickname }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      nickname,
      email,
      cookie: sessionCookiePair(response),
    };
  }

  async function cityId(): Promise<string> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as Array<{ id: string }>)[0];
    if (!city) {
      throw new Error('城市目录为空');
    }
    return city.id;
  }

  async function setCity(account: Account, receptionMode = 'OPEN'): Promise<void> {
    const id = await cityId();
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({ cityId: id, receptionMode })
      .expect(200);
  }

  async function consent(account: Account, counterpartId: string): Promise<void> {
    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', account.cookie)
      .send({ counterpartId })
      .expect(200);
  }

  async function makeActivePenpals(): Promise<{ a: Account; b: Account; passageId: string }> {
    const a = await register('信友甲');
    const b = await register('信友乙');
    await setCity(a);
    await setCity(b);
    const passageId = (
      await seedPassage(app, {
        topic: '一起看过的海',
        progressStatus: 'COMPLETED',
        participants: [{ userId: a.id }, { userId: b.id }],
      })
    ).id;
    await consent(a, b.id);
    await consent(b, a.id);
    return { a, b, passageId };
  }

  function startPassage(
    account: Account,
    counterpartId: string,
    topic = '再交换一个春天',
  ): Test {
    return server()
      .post(`/api/v1/penpals/${counterpartId}/passage-invitations`)
      .set('Cookie', account.cookie)
      .send({ topic });
  }

  it('AC-01 匿名 401；有效信友创建 PENDING，来源为最近一段已结束共途且不创建明信片', async () => {
    const { a, b, passageId } = await makeActivePenpals();

    await server()
      .post(`/api/v1/penpals/${b.id}/passage-invitations`)
      .send({ topic: '匿名' })
      .expect(401);

    const beforePostcards = await prisma.postcard.count();
    const beforeDrafts = await prisma.postcardDraft.count();

    const response = await startPassage(a, b.id, '  再交换一个春天  ').expect(201);
    const body = response.body as CreatedInvitationBody;
    expect(Object.keys(body).sort()).toEqual(['expiresAt', 'id', 'state']);
    expect(body.state).toBe('PENDING');
    expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());

    const row = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: body.id },
    });
    expect(row.storyId).toBeNull();
    expect(row.previousPassageId).toBe(passageId);
    expect(row.pendingPairKey).not.toBeNull();
    expect(row.state).toBe('PENDING');
    expect(await prisma.postcard.count()).toBe(beforePostcards);
    expect(await prisma.postcardDraft.count()).toBe(beforeDrafts);

    const text = JSON.stringify(body);
    expect(text).not.toMatch(/@example\.test|"email"|"nickname"|centroidLat|centroidLon|password|session/i);
  });

  it('AC-01 自己 422；单方、已撤销、非信友、非法 UUID 与 ADMIN 非信友 404', async () => {
    const a = await register('资格甲');
    const b = await register('资格乙');
    const c = await register('资格丙');
    const city = await cityId();
    for (const account of [a, b, c]) {
      await server()
        .patch('/api/v1/profile/me')
        .set('Cookie', account.cookie)
        .send({ cityId: city, receptionMode: 'OPEN' })
        .expect(200);
    }

    const self = await startPassage(a, a.id).expect(422);
    expect((self.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');

    await server()
      .post('/api/v1/penpals/not-a-uuid/passage-invitations')
      .set('Cookie', a.cookie)
      .send({ topic: '非法 ID' })
      .expect(404);

    const missing = await server()
      .post('/api/v1/penpals/00000000-0000-4000-8000-000000000000/passage-invitations')
      .set('Cookie', a.cookie)
      .send({ topic: '不存在的用户' })
      .expect(404);
    expect((missing.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    await seedPassage(app, {
      topic: '只有一方同意',
      progressStatus: 'COMPLETED',
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    await consent(a, b.id);
    const oneSided = await startPassage(a, b.id).expect(404);
    expect((oneSided.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    await consent(b, a.id);
    await server()
      .delete(`/api/v1/penpals/${a.id}/consent`)
      .set('Cookie', b.cookie)
      .expect(204);
    const revoked = await startPassage(a, b.id).expect(404);
    expect((revoked.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    await promoteToAdmin(app, c.id);
    const adminNonPenpal = await startPassage(c, a.id).expect(404);
    expect((adminNonPenpal.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');
  });

  it('AC-01 对方 RESTING 403、封锁 403；重复 PENDING 409；另有未归档共途 409', async () => {
    const { a, b } = await makeActivePenpals();

    await setCity(b, 'RESTING');
    const resting = await startPassage(a, b.id).expect(403);
    expect((resting.body as ApiErrorBody).code).toBe('INVITATION_NOT_ALLOWED');
    await setCity(b, 'OPEN');

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', b.cookie)
      .send({ userId: a.id })
      .expect(200);
    const blocked = await startPassage(a, b.id).expect(403);
    expect((blocked.body as ApiErrorBody).code).toBe('CONTACT_BLOCKED');
    await server()
      .delete(`/api/v1/safety/blocks/${a.id}`)
      .set('Cookie', b.cookie)
      .expect(204);

    await startPassage(a, b.id).expect(201);
    const duplicate = await startPassage(a, b.id, '另一程').expect(409);
    expect((duplicate.body as ApiErrorBody).code).toBe('INVITATION_ALREADY_PENDING');

    await prisma.passageInvitation.deleteMany({ where: { initiatorId: a.id } });
    await seedPassage(app, {
      topic: '另一段进行中',
      progressStatus: 'ACTIVE',
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    const openPassage = await startPassage(a, b.id).expect(409);
    expect((openPassage.body as ApiErrorBody).code).toBe('INVITATION_STATE_CONFLICT');
  });

  it('AC-01 主题 1/80 成功，空白与 81 字符 422；每日第 3 次 429', async () => {
    const { a, b, passageId } = await makeActivePenpals();

    await startPassage(a, b.id, '一').expect(201);
    await prisma.passageInvitation.deleteMany({ where: { initiatorId: a.id } });
    await startPassage(a, b.id, '主'.repeat(80)).expect(201);
    await prisma.passageInvitation.deleteMany({ where: { initiatorId: a.id } });

    const blank = await startPassage(a, b.id, '   ').expect(422);
    expect((blank.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    const tooLong = await startPassage(a, b.id, '主'.repeat(81)).expect(422);
    expect((tooLong.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');

    const now = new Date();
    await prisma.passageInvitation.createMany({
      data: [
        {
          initiatorId: a.id,
          receiverId: b.id,
          storyId: null,
          previousPassageId: passageId,
          source: 'CONTINUE',
          topic: '已拒绝的一程',
          state: 'DECLINED',
          respondedAt: now,
          expiresAt: new Date(now.getTime() + 86_400_000),
        },
        {
          initiatorId: a.id,
          receiverId: b.id,
          storyId: null,
          previousPassageId: passageId,
          source: 'CONTINUE',
          topic: '已取消的一程',
          state: 'CANCELLED',
          respondedAt: now,
          expiresAt: new Date(now.getTime() + 86_400_000),
        },
      ],
    });
    const limited = await startPassage(a, b.id).expect(429);
    expect((limited.body as ApiErrorBody).code).toBe('RATE_LIMITED');
  });

  it('AC-02 接受后创建新 Passage ID，旧共途与日记不变，新共途可寄信', async () => {
    const { a, b, passageId } = await makeActivePenpals();
    const oldBefore = await prisma.passage.findUniqueOrThrow({
      where: { id: passageId },
      include: { participants: true },
    });
    const oldDiaryCount = await prisma.diaryPage.count({ where: { passageId } });
    const oldPostcardCount = await prisma.postcard.count({ where: { passageId } });

    const created = await startPassage(a, b.id, '新的一程').expect(201);
    const invitationId = (created.body as CreatedInvitationBody).id;

    const accepted = await server()
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set('Cookie', b.cookie)
      .expect(200);
    const next = accepted.body as {
      id: string;
      topic: string;
      progressStatus: string;
      previousPassage: { id: string; topic: string } | null;
      permissions: { canSend: boolean };
    };
    expect(next.id).not.toBe(passageId);
    expect(next.topic).toBe('新的一程');
    expect(next.progressStatus).toBe('ACTIVE');
    expect(next.previousPassage).toEqual({
      id: passageId,
      topic: '一起看过的海',
    });
    expect(next.permissions.canSend).toBe(true);

    const oldAfter = await prisma.passage.findUniqueOrThrow({
      where: { id: passageId },
      include: { participants: true },
    });
    expect(oldAfter.topic).toBe(oldBefore.topic);
    expect(oldAfter.progressStatus).toBe(oldBefore.progressStatus);
    expect(oldAfter.completedAt?.toISOString()).toBe(oldBefore.completedAt?.toISOString());
    expect(oldAfter.archivedAt?.toISOString()).toBe(oldBefore.archivedAt?.toISOString());
    expect(oldAfter.participants.map((item) => item.consentState)).toEqual(
      oldBefore.participants.map((item) => item.consentState),
    );
    expect(await prisma.diaryPage.count({ where: { passageId } })).toBe(oldDiaryCount);
    expect(await prisma.postcard.count({ where: { passageId } })).toBe(oldPostcardCount);

    const penpals = await server()
      .get('/api/v1/penpals')
      .set('Cookie', a.cookie)
      .expect(200);
    expect(
      (penpals.body as { active: Array<{ counterpart: { id: string } }> }).active.map(
        (item) => item.counterpart.id,
      ),
    ).toContain(b.id);

    const draft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', a.cookie)
      .send({ body: '信友新共途的第一封信。', passageId: next.id })
      .expect(201);
    await server()
      .post(`/api/v1/postcards/drafts/${(draft.body as { id: string }).id}/send`)
      .set('Cookie', a.cookie)
      .set('Idempotency-Key', `penpal-passage-${next.id}`)
      .expect(201);
  });

  it('AC-02 只有接收者可以接受；发起人、第三人、ADMIN 非参与者 404', async () => {
    const { a, b } = await makeActivePenpals();
    const outsider = await register('局外人');
    await setCity(outsider);
    await promoteToAdmin(app, outsider.id);

    const created = await startPassage(a, b.id).expect(201);
    const invitationId = (created.body as CreatedInvitationBody).id;

    await server()
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set('Cookie', a.cookie)
      .expect(404);
    await server()
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set('Cookie', outsider.cookie)
      .expect(404);
    expect(await prisma.passage.count()).toBe(1);
  });

  it('AC-02 拒绝或取消不创建新共途', async () => {
    const { a, b } = await makeActivePenpals();
    const declined = await startPassage(a, b.id).expect(201);
    await server()
      .post(`/api/v1/invitations/${(declined.body as CreatedInvitationBody).id}/decline`)
      .set('Cookie', b.cookie)
      .expect(200);
    expect(await prisma.passage.count()).toBe(1);

    const cancelled = await startPassage(a, b.id, '取消的一程').expect(201);
    await server()
      .post(`/api/v1/invitations/${(cancelled.body as CreatedInvitationBody).id}/cancel`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect(await prisma.passage.count()).toBe(1);
  });

  it('AC-02 并发重复创建只保留一条 PENDING', async () => {
    const { a, b } = await makeActivePenpals();

    const results = await Promise.all([
      startPassage(a, b.id, '并发一程'),
      startPassage(a, b.id, '并发二程'),
    ]);
    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(
      await prisma.passageInvitation.count({
        where: { initiatorId: a.id, state: 'PENDING' },
      }),
    ).toBe(1);
  });

  it('AC-02 最近一段已结束共途按结束时间选择，不被数组顺序影响', async () => {
    const a = await register('最近甲');
    const b = await register('最近乙');
    await setCity(a);
    await setCity(b);

    const older = await seedPassage(app, {
      topic: '较早的一程',
      progressStatus: 'ARCHIVED',
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    const newer = await seedPassage(app, {
      topic: '最近的一程',
      progressStatus: 'ARCHIVED',
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    await prisma.passage.update({
      where: { id: older.id },
      data: {
        completedAt: new Date('2026-01-01T00:00:00.000Z'),
        archivedAt: new Date('2026-01-02T00:00:00.000Z'),
      },
    });
    await prisma.passage.update({
      where: { id: newer.id },
      data: {
        completedAt: new Date('2026-02-01T00:00:00.000Z'),
        archivedAt: new Date('2026-02-02T00:00:00.000Z'),
      },
    });
    await consent(a, b.id);
    await consent(b, a.id);

    const created = await startPassage(a, b.id, '接着最近的一程').expect(201);
    const row = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: (created.body as CreatedInvitationBody).id },
    });
    expect(row.previousPassageId).toBe(newer.id);
  });

  it('AC-07 撤销信友不自动取消已发出的具体邀请；封锁后接受 403', async () => {
    const { a, b } = await makeActivePenpals();

    const created = await startPassage(a, b.id).expect(201);
    const invitationId = (created.body as CreatedInvitationBody).id;
    await server()
      .delete(`/api/v1/penpals/${b.id}/consent`)
      .set('Cookie', a.cookie)
      .expect(204);

    const accepted = await server()
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set('Cookie', b.cookie)
      .expect(200);
    const passage = await prisma.passage.findUniqueOrThrow({
      where: { id: (accepted.body as { id: string }).id },
    });
    expect(passage.progressStatus).toBe('ACTIVE');

    const second = await makeActivePenpals();
    const blockedInvitation = await startPassage(second.a, second.b.id).expect(201);
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', second.b.cookie)
      .send({ userId: second.a.id })
      .expect(200);
    const blocked = await server()
      .post(`/api/v1/invitations/${(blockedInvitation.body as CreatedInvitationBody).id}/accept`)
      .set('Cookie', second.b.cookie)
      .expect(403);
    expect((blocked.body as ApiErrorBody).code).toBe('CONTACT_BLOCKED');
    const stillPending = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: (blockedInvitation.body as CreatedInvitationBody).id },
    });
    expect(stillPending.state).toBe('PENDING');
  });

  it('AC-03 数据库仍拒绝无来源邀请与自指上一程', async () => {
    const { a, b, passageId } = await makeActivePenpals();
    const now = new Date();

    await expect(
      prisma.passageInvitation.create({
        data: {
          initiatorId: a.id,
          receiverId: b.id,
          storyId: null,
          previousPassageId: null,
          topic: '没有来源',
          state: 'DECLINED',
          respondedAt: now,
          expiresAt: new Date(now.getTime() + 86_400_000),
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.passage.update({
        where: { id: passageId },
        data: { previousPassageId: passageId },
      }),
    ).rejects.toThrow();
  });
});

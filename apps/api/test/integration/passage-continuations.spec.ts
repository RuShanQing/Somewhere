import type { INestApplication } from '@nestjs/common';
import request, { type Test } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  closeTestApp,
  ensureCitiesSeeded,
  registerPayload,
  resetDatabase,
  seedAdminSession,
  seedPassage,
  sessionCookiePair,
  startTestApp,
} from './helpers';

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

interface Account {
  id: string;
  nickname: string;
  email: string;
  cookie: string;
}

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

describe('PASSAGE-04 · 续程邀请与新的 Passage ID（真实 PostgreSQL）', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await startTestApp();
    await ensureCitiesSeeded(app);
    prisma = app.get(PrismaService);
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

  async function city(): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const value = (response.body as CityBody[])[0];
    if (!value) {
      throw new Error('城市目录为空');
    }
    return value;
  }

  async function setCity(account: Account): Promise<void> {
    const value = await city();
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({ cityId: value.id, receptionMode: 'OPEN' })
      .expect(200);
  }

  async function pairWithCompletedPassage(
    topic = '旧的一程',
  ): Promise<{ a: Account; b: Account; passageId: string }> {
    const a = await register('续程甲');
    const b = await register('续程乙');
    await setCity(a);
    await setCity(b);
    const seeded = await seedPassage(app, {
      topic,
      progressStatus: 'COMPLETED',
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    return { a, b, passageId: seeded.id };
  }

  function continueRequest(
    account: Account,
    passageId: string,
    topic = '新的一程',
    kind?: string,
  ): Test {
    return server()
      .post(`/api/v1/passages/${passageId}/continue`)
      .set('Cookie', account.cookie)
      .send(kind !== undefined ? { topic, kind } : { topic });
  }

  it('AC-01 匿名 401；参与者可发起续程邀请，来源为上一程而非故事', async () => {
    const { a, passageId } = await pairWithCompletedPassage();

    await server()
      .post(`/api/v1/passages/${passageId}/continue`)
      .send({ topic: '新的一程' })
      .expect(401);

    const response = await continueRequest(a, passageId, '  新的一程  ').expect(201);
    const body = response.body as {
      state: string;
      topic: string;
      story: unknown;
      previousPassage: { id: string; topic: string } | null;
    };
    expect(body.state).toBe('PENDING');
    expect(body.topic).toBe('新的一程');
    expect(body.story).toBeNull();
    expect(body.previousPassage).toEqual({ id: passageId, topic: '旧的一程' });

    const row = await prisma.passageInvitation.findFirstOrThrow({
      where: { previousPassageId: passageId },
    });
    expect(row.storyId).toBeNull();
    expect(row.previousPassageId).toBe(passageId);
    expect(row.pendingPairKey).not.toBeNull();
  });

  it('AC-02 非参与者 404，管理台凭据一律 401，均访问不到续程入口', async () => {
    const { a, passageId } = await pairWithCompletedPassage();
    const outsider = await register('续程局外');
    await setCity(outsider);

    await continueRequest(outsider, passageId).expect(404);
    // 管理台凭据访问 C 端续程入口一律 401
    const { admin, cookie: adminCookie } = await seedAdminSession(app);
    const adminAttempt = await continueRequest(
      { id: admin.id, nickname: admin.displayName, email: admin.email, cookie: adminCookie },
      passageId,
    ).expect(401);
    expect((adminAttempt.body as { code: string }).code).toBe('AUTH_REQUIRED');
    await continueRequest(a, passageId).expect(201);
  });

  it('AC-03 ACTIVE 共途不能续程；已完成/已提前结束可以，且支持选 ONE_OFF / ONGOING 并拒绝 SEASONAL', async () => {
    const activeA = await register('活跃甲');
    const activeB = await register('活跃乙');
    await setCity(activeA);
    await setCity(activeB);
    const active = await seedPassage(app, {
      topic: '还在进行',
      progressStatus: 'ACTIVE',
      participants: [{ userId: activeA.id }, { userId: activeB.id }],
    });
    const activeResponse = await continueRequest(activeA, active.id).expect(409);
    expect((activeResponse.body as { code: string }).code).toBe(
      'PASSAGE_STATE_CONFLICT',
    );

    const completedA = await register('完成甲');
    const completedB = await register('完成乙');
    await setCity(completedA);
    await setCity(completedB);
    const completed = await seedPassage(app, {
      topic: '已经完成',
      progressStatus: 'COMPLETED',
      participants: [{ userId: completedA.id }, { userId: completedB.id }],
    });
    await continueRequest(completedA, completed.id, '非法类型', 'SEASONAL').expect(422);
    const ongoingInvite = await continueRequest(completedA, completed.id, '持续续程', 'ONGOING').expect(201);
    expect((ongoingInvite.body as { kind: string }).kind).toBe('ONGOING');
    const acceptedOngoing = await server()
      .post(`/api/v1/invitations/${(ongoingInvite.body as { id: string }).id}/accept`)
      .set('Cookie', completedB.cookie)
      .expect(200);
    expect((acceptedOngoing.body as { kind: string }).kind).toBe('ONGOING');

    const endedA = await register('结束甲');
    const endedB = await register('结束乙');
    await setCity(endedA);
    await setCity(endedB);
    const ended = await seedPassage(app, {
      topic: '提前结束',
      progressStatus: 'ENDED',
      participants: [{ userId: endedA.id }, { userId: endedB.id }],
    });
    const defaultInvite = await continueRequest(endedA, ended.id).expect(201);
    expect((defaultInvite.body as { kind: string }).kind).toBe('ONE_OFF');
  });

  it('AC-04 对方 RESTING 或任一方向封锁时拒绝', async () => {
    const { a, b, passageId } = await pairWithCompletedPassage();

    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', b.cookie)
      .send({ receptionMode: 'RESTING' })
      .expect(200);
    const resting = await continueRequest(a, passageId).expect(403);
    expect((resting.body as { code: string }).code).toBe('INVITATION_NOT_ALLOWED');

    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', b.cookie)
      .send({ receptionMode: 'OPEN' })
      .expect(200);
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', b.cookie)
      .send({ userId: a.id })
      .expect(200);
    const blocked = await continueRequest(a, passageId).expect(403);
    // U-11：封锁与对方非 OPEN 返回完全一致的中性不可达错误
    expect((blocked.body as { code: string }).code).toBe('INVITATION_NOT_ALLOWED');
    expect((blocked.body as { message: string }).message).toBe(
      (resting.body as { message: string }).message,
    );
  });

  it('AC-05 同一对用户已有 PENDING 时拒绝重复续程', async () => {
    const { a, passageId } = await pairWithCompletedPassage();

    await continueRequest(a, passageId).expect(201);
    const duplicate = await continueRequest(a, passageId, '另一程').expect(409);
    expect((duplicate.body as { code: string }).code).toBe(
      'INVITATION_ALREADY_PENDING',
    );
  });

  it('AC-06 接受后生成新的 Passage ID，旧共途状态与主题不变', async () => {
    const { a, b, passageId } = await pairWithCompletedPassage('旧的一程');
    const created = await continueRequest(a, passageId, '新的一程').expect(201);
    const invitationId = (created.body as { id: string }).id;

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
    expect(next.previousPassage).toEqual({ id: passageId, topic: '旧的一程' });
    expect(next.permissions.canSend).toBe(true);

    const old = await server()
      .get(`/api/v1/passages/${passageId}`)
      .set('Cookie', a.cookie)
      .expect(200);
    const oldBody = old.body as {
      topic: string;
      progressStatus: string;
      completedAt: string | null;
      previousPassage: unknown;
    };
    expect(oldBody.topic).toBe('旧的一程');
    expect(oldBody.progressStatus).toBe('COMPLETED');
    expect(oldBody.completedAt).not.toBeNull();
    expect(oldBody.previousPassage).toBeNull();

    const stored = await prisma.passage.findUniqueOrThrow({
      where: { id: next.id },
      include: { participants: true },
    });
    expect(stored.previousPassageId).toBe(passageId);
    expect(stored.participants).toHaveLength(2);
  });

  it('AC-07 新共途可以继续用于寄信', async () => {
    const { a, b, passageId } = await pairWithCompletedPassage();
    const created = await continueRequest(a, passageId).expect(201);
    const invitationId = (created.body as { id: string }).id;
    const accepted = await server()
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set('Cookie', b.cookie)
      .expect(200);
    const nextId = (accepted.body as { id: string }).id;

    const draft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', a.cookie)
      .send({ body: '续程后的第一封信。', passageId: nextId })
      .expect(201);
    const draftBody = draft.body as { id: string; passageId: string };
    expect(draftBody.passageId).toBe(nextId);

    await server()
      .post(`/api/v1/postcards/drafts/${draftBody.id}/send`)
      .set('Cookie', a.cookie)
      .set('Idempotency-Key', `continuation-${nextId}`)
      .expect(201);
  });

  it('AC-08 拒绝或取消续程邀请不会创建新共途', async () => {
    const { a, b, passageId } = await pairWithCompletedPassage();
    const declined = await continueRequest(a, passageId).expect(201);
    const declinedId = (declined.body as { id: string }).id;
    await server()
      .post(`/api/v1/invitations/${declinedId}/decline`)
      .set('Cookie', b.cookie)
      .expect(200);
    expect(await prisma.passage.count()).toBe(1);

    // 被拒后 30 天内同向再邀触发定向冷却；把拒绝时间拨出窗口后继续验证取消分支
    const cooldown = await continueRequest(a, passageId, '冷却中的一程').expect(403);
    expect((cooldown.body as { code: string }).code).toBe('INVITATION_COOLDOWN');
    await prisma.passageInvitation.update({
      where: { id: declinedId },
      data: { respondedAt: new Date(Date.now() - 31 * 24 * 3_600_000) },
    });

    const cancelled = await continueRequest(a, passageId, '取消的一程').expect(201);
    const cancelledId = (cancelled.body as { id: string }).id;
    await server()
      .post(`/api/v1/invitations/${cancelledId}/cancel`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect(await prisma.passage.count()).toBe(1);
  });

  it('AC-09 除上一程外还有未归档共途时拒绝续程', async () => {
    const { a, b, passageId } = await pairWithCompletedPassage();
    await seedPassage(app, {
      topic: '另一段进行中',
      progressStatus: 'ACTIVE',
      participants: [{ userId: a.id }, { userId: b.id }],
    });

    const response = await continueRequest(a, passageId).expect(409);
    expect((response.body as { code: string }).code).toBe(
      'INVITATION_STATE_CONFLICT',
    );
  });

  it('AC-10 数据库拒绝无来源邀请与自指上一程', async () => {
    const { a, b, passageId } = await pairWithCompletedPassage();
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

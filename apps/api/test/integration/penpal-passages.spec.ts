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

interface PassageSummaryBody {
  id: string;
  topic: string;
  kind: string;
  progressStatus: string;
  previousPassage: { id: string; topic: string } | null;
  counterpart: { id: string; nickname: string };
  permissions: { canSend: boolean };
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('PASS3-03A · 有效信友直开新共途（真实 PostgreSQL）', () => {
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

  async function cityId(offset = 0): Promise<string> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as Array<{ id: string }>)[offset];
    if (!city) {
      throw new Error('城市目录为空');
    }
    return city.id;
  }

  async function setCity(account: Account, receptionMode = 'OPEN', offset = 0): Promise<void> {
    const id = await cityId(offset);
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
    await setCity(a, 'OPEN', 0);
    await setCity(b, 'OPEN', 1);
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
    body: Record<string, unknown> = { topic: '再交换一个春天' },
  ): Test {
    return server()
      .post(`/api/v1/penpals/${counterpartId}/passages`)
      .set('Cookie', account.cookie)
      .send(body);
  }

  it('AC-01 匿名 401；有效信友直开 201 返回 ACTIVE PassageSummary，不创建邀请', async () => {
    const { a, b } = await makeActivePenpals();

    await server()
      .post(`/api/v1/penpals/${b.id}/passages`)
      .send({ topic: '匿名' })
      .expect(401);

    // 旧的二次邀请入口已移除
    await server()
      .post(`/api/v1/penpals/${b.id}/passage-invitations`)
      .set('Cookie', a.cookie)
      .send({ topic: '旧入口' })
      .expect(404);

    const response = await startPassage(a, b.id, { topic: '  再交换一个春天  ' }).expect(201);
    const body = response.body as PassageSummaryBody;
    expect(body.topic).toBe('再交换一个春天');
    expect(body.kind).toBe('ONE_OFF');
    expect(body.progressStatus).toBe('ACTIVE');
    expect(body.previousPassage).toBeNull();
    expect(body.counterpart.id).toBe(b.id);
    expect(body.permissions.canSend).toBe(true);

    expect(await prisma.passageInvitation.count()).toBe(0);
    expect(await prisma.postcard.count()).toBe(0);
    expect(await prisma.postcardDraft.count()).toBe(0);

    const text = JSON.stringify(body);
    expect(text).not.toMatch(/@example\.test|"email"|centroidLat|centroidLon|password|session/i);
  });

  it('AC-01 自己 422；单方、已撤销、非信友与非法 UUID 404；管理台凭据 401', async () => {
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
      .post('/api/v1/penpals/not-a-uuid/passages')
      .set('Cookie', a.cookie)
      .send({ topic: '非法 ID' })
      .expect(404);

    const missing = await server()
      .post('/api/v1/penpals/00000000-0000-4000-8000-000000000000/passages')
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

    const nonPenpal = await startPassage(c, a.id).expect(404);
    expect((nonPenpal.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    // 管理台凭据直开 C 端共途一律 401
    const { admin, cookie: adminCookie } = await seedAdminSession(app);
    const adminAttempt = await startPassage(
      { id: admin.id, nickname: admin.displayName, email: admin.email, cookie: adminCookie },
      a.id,
    ).expect(401);
    expect((adminAttempt.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
  });

  it('AC-02/U-11 对方 RESTING 与任一方向封锁返回完全一致的中性不可达错误', async () => {
    const { a, b } = await makeActivePenpals();

    await setCity(b, 'RESTING', 1);
    const resting = await startPassage(a, b.id).expect(403);
    expect((resting.body as ApiErrorBody).code).toBe('INVITATION_NOT_ALLOWED');
    await setCity(b, 'OPEN', 1);

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', b.cookie)
      .send({ userId: a.id })
      .expect(200);
    const blocked = await startPassage(a, b.id).expect(403);
    expect((blocked.body as ApiErrorBody).code).toBe('INVITATION_NOT_ALLOWED');
    expect((blocked.body as ApiErrorBody).message).toBe(
      (resting.body as ApiErrorBody).message,
    );
    await server()
      .delete(`/api/v1/safety/blocks/${a.id}`)
      .set('Cookie', b.cookie)
      .expect(204);

    await startPassage(a, b.id).expect(201);
  });

  it('AC-03 同对信友最多 3 段 ACTIVE；第 4 段 409，结束一段后可再开；COMPLETED/ENDED 不计数', async () => {
    const { a, b } = await makeActivePenpals();

    const first = await startPassage(a, b.id, { topic: '第一程' }).expect(201);
    await startPassage(a, b.id, { topic: '第二程' }).expect(201);
    await startPassage(a, b.id, { topic: '第三程' }).expect(201);

    const fourth = await startPassage(a, b.id, { topic: '第四程' }).expect(409);
    expect((fourth.body as ApiErrorBody).code).toBe('PASSAGE_ACTIVE_LIMIT_REACHED');

    await server()
      .post(`/api/v1/passages/${(first.body as PassageSummaryBody).id}/end`)
      .set('Cookie', a.cookie)
      .expect(200);
    await startPassage(a, b.id, { topic: '结束后的新一程' }).expect(201);

    // 初始 COMPLETED 共途 + 3 段 ACTIVE + 1 段 ENDED：只有 ACTIVE 计入上限
    expect(await prisma.passage.count()).toBe(5);
    expect(
      await prisma.passage.count({ where: { progressStatus: 'ACTIVE' } }),
    ).toBe(3);
  });

  it('AC-03 并发直开同一对信友时 ACTIVE 上限仍然成立', async () => {
    const { a, b } = await makeActivePenpals();

    const results = await Promise.all([
      startPassage(a, b.id, { topic: '并发一' }),
      startPassage(a, b.id, { topic: '并发二' }),
      startPassage(a, b.id, { topic: '并发三' }),
      startPassage(a, b.id, { topic: '并发四' }),
    ]);
    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([201, 201, 201, 409]);
    expect(
      await prisma.passage.count({ where: { progressStatus: 'ACTIVE' } }),
    ).toBe(3);
  });

  it('AC-04 可选 previousPassageId：共同 COMPLETED/ENDED 可承接；ACTIVE、他人或不存在的 404', async () => {
    const { a, b, passageId } = await makeActivePenpals();

    const completed = await startPassage(a, b.id, {
      topic: '承接已完成',
      previousPassageId: passageId,
    }).expect(201);
    expect((completed.body as PassageSummaryBody).previousPassage).toEqual({
      id: passageId,
      topic: '一起看过的海',
    });

    const ended = await seedPassage(app, {
      topic: '提前结束的一程',
      progressStatus: 'ENDED',
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    const fromEnded = await startPassage(a, b.id, {
      topic: '承接已结束',
      previousPassageId: ended.id,
    }).expect(201);
    expect((fromEnded.body as PassageSummaryBody).previousPassage?.id).toBe(ended.id);

    const active = await startPassage(a, b.id, { topic: '进行中不可承接' }).expect(201);
    const activePrevious = await startPassage(a, b.id, {
      topic: '承接进行中',
      previousPassageId: (active.body as PassageSummaryBody).id,
    }).expect(404);
    expect((activePrevious.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    const outsider = await register('局外人');
    const foreign = await seedPassage(app, {
      topic: '别人的旅程',
      progressStatus: 'COMPLETED',
      participants: [{ userId: b.id }, { userId: outsider.id }],
    });
    await startPassage(a, b.id, {
      topic: '承接他人共途',
      previousPassageId: foreign.id,
    }).expect(404);

    await startPassage(a, b.id, {
      topic: '承接不存在共途',
      previousPassageId: '00000000-0000-4000-8000-000000000000',
    }).expect(404);
  });

  it('AC-05/U-05 可选首信随建程入邮路：IN_TRANSIT、按城市距离延迟、收件人送达前全链路不可见', async () => {
    const { a, b } = await makeActivePenpals();
    const letterText = '随新共途一起启程的第一封信。';

    const created = await startPassage(a, b.id, {
      topic: '带首信的新程',
      firstLetterBody: `  ${letterText}  `,
    }).expect(201);
    const passageId = (created.body as PassageSummaryBody).id;

    const cards = await prisma.postcard.findMany({ where: { passageId } });
    expect(cards).toHaveLength(1);
    const card = cards[0]!;
    expect(card.status).toBe('IN_TRANSIT');
    expect(card.body).toBe(letterText);
    expect(card.senderId).toBe(a.id);
    expect(card.receiverId).toBe(b.id);
    expect(card.deliverAt.getTime()).toBeGreaterThan(card.sentAt.getTime());
    expect(await prisma.postcardDraft.count()).toBe(0);

    // 收件人在送达前：收件箱、详情与共途详情都不得泄露正文
    const inbox = await server()
      .get('/api/v1/postcards/inbox')
      .set('Cookie', b.cookie)
      .expect(200);
    expect(JSON.stringify(inbox.body)).not.toContain(letterText);
    await server()
      .get(`/api/v1/postcards/${card.id}`)
      .set('Cookie', b.cookie)
      .expect(404);
    const detail = await server()
      .get(`/api/v1/passages/${passageId}`)
      .set('Cookie', b.cookie)
      .expect(200);
    expect(JSON.stringify(detail.body)).not.toContain(letterText);
  });

  it('AC-05 首信校验：全空白与超 2000 字 422；缺城市时降级为草稿不寄出', async () => {
    const { a, b } = await makeActivePenpals();

    const blank = await startPassage(a, b.id, {
      topic: '空白首信',
      firstLetterBody: '   \n\t ',
    }).expect(422);
    expect((blank.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    await startPassage(a, b.id, {
      topic: '超长首信',
      firstLetterBody: '🌊'.repeat(2001),
    }).expect(422);
    expect(await prisma.passage.count()).toBe(1);

    // 缺城市的一对信友：首信降级为本人草稿，不产生明信片
    const c = await register('缺城甲');
    const d = await register('缺城乙');
    await seedPassage(app, {
      topic: '没有城市的旧程',
      progressStatus: 'COMPLETED',
      participants: [{ userId: c.id }, { userId: d.id }],
    });
    await consent(c, d.id);
    await consent(d, c.id);
    const degraded = await startPassage(c, d.id, {
      topic: '缺城市的新程',
      firstLetterBody: '若缺城市则留在草稿箱。',
    }).expect(201);
    expect(await prisma.postcard.count()).toBe(0);
    const drafts = await prisma.postcardDraft.findMany({
      where: { passageId: (degraded.body as PassageSummaryBody).id },
    });
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.ownerId).toBe(c.id);
  });

  it('AC-06 主题 1/80 成功，空白与 81 字 422；kind 可选 ONGOING，非法 kind 422', async () => {
    const { a, b } = await makeActivePenpals();

    await startPassage(a, b.id, { topic: '一' }).expect(201);
    await startPassage(a, b.id, { topic: '主'.repeat(80), kind: 'ONGOING' }).expect(201);

    const blank = await startPassage(a, b.id, { topic: '   ' }).expect(422);
    expect((blank.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');
    await startPassage(a, b.id, { topic: '主'.repeat(81) }).expect(422);
    await startPassage(a, b.id, { topic: '非法类型', kind: 'SEASONAL' }).expect(422);
  });

  it('AC-07/U-13 撤销信友不中断已有 ACTIVE 共途；consent 仍要求至少一段 COMPLETED', async () => {
    const { a, b } = await makeActivePenpals();
    const created = await startPassage(a, b.id, { topic: '不会被撤销打断' }).expect(201);
    const passageId = (created.body as PassageSummaryBody).id;

    await server()
      .delete(`/api/v1/penpals/${b.id}/consent`)
      .set('Cookie', a.cookie)
      .expect(204);

    const detail = await server()
      .get(`/api/v1/passages/${passageId}`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect((detail.body as PassageSummaryBody).progressStatus).toBe('ACTIVE');
    expect((detail.body as PassageSummaryBody).permissions.canSend).toBe(true);

    const draft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', a.cookie)
      .send({ body: '撤销信友后仍可按既定规则寄信。', passageId })
      .expect(201);
    await server()
      .post(`/api/v1/postcards/drafts/${(draft.body as { id: string }).id}/send`)
      .set('Cookie', a.cookie)
      .set('Idempotency-Key', `penpal-revoke-${passageId}`)
      .expect(201);

    // 只有 ENDED（未完成）共途的一对：consent 仍 404，直开也 404
    const c = await register('门槛甲');
    const d = await register('门槛乙');
    await seedPassage(app, {
      topic: '只提前结束过',
      progressStatus: 'ENDED',
      participants: [{ userId: c.id }, { userId: d.id }],
    });
    const consentBlocked = await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', c.cookie)
      .send({ counterpartId: d.id })
      .expect(404);
    expect((consentBlocked.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');
    await startPassage(c, d.id).expect(404);
  });

  it('AC-08 数据库仍拒绝无来源邀请与自指上一程', async () => {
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
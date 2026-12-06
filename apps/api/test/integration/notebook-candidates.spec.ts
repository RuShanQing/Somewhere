import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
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

/**
 * ROLES-P0-09 / U-16 书房定向候选（真实 PostgreSQL / HTTP 黑盒）。
 *
 * 候选 = (互为信友 ∪ 已完成共途) \ 本人 \ 任一方向封锁 \ 已有开放书房 / 待回应邀请。
 * 只返回公开名片字段；排序 BOTH → PENPAL → COMPLETED_PASSAGE → 昵称 → userId。
 */
interface Account {
  id: string;
  cookie: string;
  nickname: string;
}

interface CandidateItem {
  userId: string;
  nickname: string;
  city: { id: string; name: string; countryCode: string } | null;
  avatar: { version: number; parts: Record<string, string>; colors: Record<string, number> };
  relation: string;
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('ROLES-P0-09 · 书房定向候选发起（真实 HTTP 黑盒）', () => {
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
    const response = await server()
      .post('/api/v1/auth/register')
      .send(registerPayload({ email: uniqueEmail(prefix), nickname: prefix }))
      .expect(201);
    return {
      id: (response.body as { id: string }).id,
      cookie: sessionCookiePair(response),
      nickname: prefix,
    };
  }

  async function candidates(account: Account): Promise<CandidateItem[]> {
    const response = await server()
      .get('/api/v1/memories/notebooks/candidates')
      .set('Cookie', account.cookie)
      .expect(200);
    return (response.body as { items: CandidateItem[] }).items;
  }

  /** 直接落库双方 ALLOW 的信友同意（夹具，不经 HTTP；与 seedPassage 同一模式）。 */
  async function seedPenpal(a: string, b: string): Promise<void> {
    const now = new Date();
    await prisma.penpalConsent.createMany({
      data: [
        { ownerId: a, counterpartId: b, consentState: 'ALLOW', consentedAt: now },
        { ownerId: b, counterpartId: a, consentState: 'ALLOW', consentedAt: now },
      ],
    });
  }

  async function completePassage(a: string, b: string): Promise<void> {
    await seedPassage(app, {
      progressStatus: 'COMPLETED',
      participants: [{ userId: a }, { userId: b }],
    });
  }

  it('AC-1 信友 / 已完成共途 / 两者皆是都成为候选，关系标注与排序稳定', async () => {
    const me = await register('我');
    const both = await register('甲双关系');
    const penpalOnly = await register('乙信友');
    const passageOnly = await register('丙共途');
    await seedPenpal(me.id, both.id);
    await completePassage(me.id, both.id);
    await seedPenpal(me.id, penpalOnly.id);
    await completePassage(me.id, passageOnly.id);

    const items = await candidates(me);
    expect(items.map((item) => item.userId)).toEqual([both.id, penpalOnly.id, passageOnly.id]);
    expect(items.map((item) => item.relation)).toEqual(['BOTH', 'PENPAL', 'COMPLETED_PASSAGE']);
    for (const item of items) {
      expect(item.nickname.length).toBeGreaterThan(0);
      expect(item.avatar.version).toBeGreaterThanOrEqual(1);
      // 公开名片字段之外的隐私字段绝不出现。
      expect(JSON.stringify(item)).not.toContain('@example.test');
      expect(Object.keys(item).sort()).toEqual(['avatar', 'city', 'nickname', 'relation', 'userId']);
    }
    // 对方视角对称可见。
    expect((await candidates(both)).map((item) => item.userId)).toContain(me.id);
  });

  it('AC-2 排除本人、任一方向封锁与已有开放书房 / 待回应邀请的对象', async () => {
    const me = await register('我');
    const blockedByMe = await register('被我封锁');
    const blockedMe = await register('封锁了我');
    const openSpace = await register('已有书房');
    const pendingInvite = await register('待回应邀请');
    const available = await register('可发起');
    for (const other of [blockedByMe, blockedMe, openSpace, pendingInvite, available]) {
      await completePassage(me.id, other.id);
    }

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', me.cookie)
      .send({ userId: blockedByMe.id })
      .expect(200);
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', blockedMe.cookie)
      .send({ userId: me.id })
      .expect(200);

    // 已成立的书房（ACTIVE）。
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', me.cookie)
      .send({ partnerId: openSpace.id })
      .expect(201);
    const invitationId = (created.body as { invitation: { id: string } }).invitation.id;
    await server()
      .post(`/api/v1/memories/notebooks/invitations/${invitationId}/accept`)
      .set('Cookie', openSpace.cookie)
      .expect(200);

    // 另一方发来的待回应邀请同样占位。
    await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', pendingInvite.cookie)
      .send({ partnerId: me.id })
      .expect(201);

    const items = await candidates(me);
    expect(items.map((item) => item.userId)).toEqual([available.id]);
    // 被封锁 / 已占位对象在对方视角同样不可见或按各自口径排除。
    expect((await candidates(blockedByMe)).map((item) => item.userId)).not.toContain(me.id);

    // 点选候选即可发起书房：接受后进入共写。
    const fromCandidate = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', me.cookie)
      .send({ partnerId: available.id })
      .expect(201);
    const acceptId = (fromCandidate.body as { invitation: { id: string } }).invitation.id;
    const accepted = await server()
      .post(`/api/v1/memories/notebooks/invitations/${acceptId}/accept`)
      .set('Cookie', available.cookie)
      .expect(200);
    expect((accepted.body as { state: string }).state).toBe('ACTIVE');
    // 发起后该对象从双方候选中消失。
    expect((await candidates(me)).map((item) => item.userId)).not.toContain(available.id);
  });

  it('AC-3 未完成共途与单方信友同意不产生候选；无关系时候选为空', async () => {
    const me = await register('我');
    const activePassage = await register('进行中共途');
    const oneSided = await register('单方同意');
    await seedPassage(app, {
      progressStatus: 'ACTIVE',
      participants: [{ userId: me.id }, { userId: activePassage.id }],
    });
    await prisma.penpalConsent.create({
      data: {
        ownerId: me.id,
        counterpartId: oneSided.id,
        consentState: 'ALLOW',
        consentedAt: new Date(),
      },
    });
    expect(await candidates(me)).toEqual([]);
  });

  it('AC-5 自然过期的邀请不再占位：候选恢复且可重新发起书房', async () => {
    const me = await register('我');
    const other = await register('对方');
    await completePassage(me.id, other.id);
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', me.cookie)
      .send({ partnerId: other.id })
      .expect(201);
    expect((await candidates(me)).map((item) => item.userId)).not.toContain(other.id);

    // 测试库夹具把邀请推进到自然过期（未被接受 / 撤回；保持 expiresAt > createdAt 约束）。
    await prisma.sharedSpaceInvitation.updateMany({
      where: { spaceId: (created.body as { id: string }).id },
      data: {
        createdAt: new Date(Date.now() - 30 * 86_400_000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    expect((await candidates(me)).map((item) => item.userId)).toContain(other.id);
    await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', me.cookie)
      .send({ partnerId: other.id })
      .expect(201);
  });

  it('AC-4 匿名与管理台凭据一律 401；候选不泄露邮箱 / 性别 / 年龄段', async () => {
    const me = await register('我');
    const other = await register('对方');
    await completePassage(me.id, other.id);
    const city = await prisma.city.findFirstOrThrow({ orderBy: { name: 'asc' } });
    await prisma.profile.upsert({
      where: { userId: other.id },
      update: { cityId: city.id, gender: 'FEMALE', ageBand: 'AGE_25_34' },
      create: { userId: other.id, cityId: city.id, gender: 'FEMALE', ageBand: 'AGE_25_34' },
    });

    const anonymous = await server().get('/api/v1/memories/notebooks/candidates');
    expect(anonymous.status).toBe(401);
    expect((anonymous.body as { code: string }).code).toBe('AUTH_REQUIRED');

    const { cookie: adminCookie } = await seedAdminSession(app);
    const admin = await server()
      .get('/api/v1/memories/notebooks/candidates')
      .set('Cookie', adminCookie);
    expect(admin.status).toBe(401);
    expect((admin.body as { code: string }).code).toBe('AUTH_REQUIRED');

    const response = await server()
      .get('/api/v1/memories/notebooks/candidates')
      .set('Cookie', me.cookie)
      .expect(200);
    const items = (response.body as { items: CandidateItem[] }).items;
    expect(items).toHaveLength(1);
    expect(items[0]?.city?.name).toBe(city.name);
    const raw = JSON.stringify(response.body);
    expect(raw).not.toContain('@example.test');
    expect(raw).not.toContain('FEMALE');
    expect(raw).not.toContain('AGE_25_34');
    expect(raw).not.toContain('gender');
    expect(raw).not.toContain('ageBand');
  });
});
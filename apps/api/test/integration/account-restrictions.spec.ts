import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostcardDeliveryService } from '../../src/modules/postcard/postcard-delivery.service';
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
  details?: string[];
}

interface RestrictionOrderBody {
  id: string;
  userId: string;
  type: string;
  reasonCode: string;
  startsAt: string;
  expiresAt: string | null;
  liftedAt: string | null;
  liftedReason: string | null;
  actorAdminId: string;
  actorAdminName: string;
  liftedByAdminId: string | null;
  liftedByAdminName: string | null;
  createdAt: string;
}

interface UserRestrictionsBody {
  active: RestrictionOrderBody[];
  history: RestrictionOrderBody[];
}

interface InvitationBody {
  id: string;
  state: string;
  hasEscrowedLetter: boolean;
}

interface DraftBody {
  id: string;
  isEscrowed: boolean;
  recipient: { id: string } | null;
}

interface DailyBody {
  active: boolean;
  reason: string | null;
  cards: Array<{ userId: string }>;
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('ROLES-P0-03 · 账号能力限制单（真实 PostgreSQL）', () => {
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

  async function register(prefix: string, email = uniqueEmail(prefix)): Promise<Account> {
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

  async function cityAt(index = 0): Promise<string> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as Array<{ id: string }>)[index];
    if (!city) {
      throw new Error(`城市目录不足 ${index + 1} 条`);
    }
    return city.id;
  }

  async function setProfile(account: Account, cityId: string): Promise<void> {
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({ cityId, receptionMode: 'OPEN' })
      .expect(200);
  }

  async function publishStory(author: Account, cityId: string, title: string): Promise<string> {
    const created = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({
        cityId,
        title,
        body: '傍晚的港口总是很安静，海风吹过灯塔和石阶，我想把这一刻写下来。',
        topicTags: ['海边', '夜色'],
        acceptsPassageInvites: true,
      })
      .expect(201);
    const storyId = (created.body as { id: string }).id;
    await server().post(`/api/v1/stories/${storyId}/submit`).set('Cookie', author.cookie).expect(200);
    const { cookie: adminCookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', adminCookie)
      .send({ action: 'APPROVE' })
      .expect(200);
    return storyId;
  }

  async function inviteWithLetter(
    account: Account,
    storyId: string,
    topic: string,
    firstLetterBody: string,
  ): Promise<InvitationBody> {
    const response = await server()
      .post('/api/v1/invitations')
      .set('Cookie', account.cookie)
      .send({ storyId, topic, firstLetterBody })
      .expect(201);
    return response.body as InvitationBody;
  }

  async function listDrafts(account: Account): Promise<DraftBody[]> {
    const response = await server()
      .get('/api/v1/postcards/drafts')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as DraftBody[];
  }

  async function sendNormalPostcard(sender: Account, receiver: Account, body: string): Promise<string> {
    const draft = (
      await server()
        .post('/api/v1/postcards/drafts')
        .set('Cookie', sender.cookie)
        .send({ body, recipientId: receiver.id })
        .expect(201)
    ).body as DraftBody;
    const sent = await server()
      .post(`/api/v1/postcards/drafts/${draft.id}/send`)
      .set('Cookie', sender.cookie)
      .set('Idempotency-Key', `restriction-${draft.id}`)
      .expect(201);
    return (sent.body as { postcardId: string }).postcardId;
  }

  function issue(
    adminCookie: string,
    userId: string,
    body: Record<string, unknown>,
  ): request.Test {
    return server()
      .post(`/api/v1/admin/users/${userId}/restrictions`)
      .set('Cookie', adminCookie)
      .send(body);
  }

  function lift(adminCookie: string, id: string, body: Record<string, unknown>): request.Test {
    return server()
      .post(`/api/v1/admin/restrictions/${id}/lift`)
      .set('Cookie', adminCookie)
      .send(body);
  }

  async function getRestrictions(adminCookie: string, userId: string): Promise<UserRestrictionsBody> {
    const response = await server()
      .get(`/api/v1/admin/users/${userId}/restrictions`)
      .set('Cookie', adminCookie)
      .expect(200);
    return response.body as UserRestrictionsBody;
  }

  it('管理端鉴权与脱敏：C 端凭据 / 匿名 401；响应不含邮箱与密码哈希；未知用户 404', async () => {
    const user = await register('目标用户');
    const { admin, cookie: adminCookie } = await seedAdminSession(app);

    await server().get(`/api/v1/admin/users/${user.id}/restrictions`).expect(401);
    await server()
      .get(`/api/v1/admin/users/${user.id}/restrictions`)
      .set('Cookie', user.cookie)
      .expect(401);
    await issue(user.cookie, user.id, { type: 'POSTING_RESTRICTED', reasonCode: 'SPAM' }).expect(401);

    const issued = (
      await issue(adminCookie, user.id, { type: 'POSTING_RESTRICTED', reasonCode: 'SPAM' }).expect(201)
    ).body as RestrictionOrderBody;
    expect(issued.actorAdminId).toBe(admin.id);
    expect(issued.actorAdminName).toBe(admin.displayName);

    const read = await getRestrictions(adminCookie, user.id);
    expect(read.active).toHaveLength(1);
    expect(read.history).toHaveLength(1);
    const serialized = JSON.stringify(read);
    expect(serialized).not.toContain(user.email);
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain(admin.email);

    await server()
      .get(`/api/v1/admin/users/${randomUUID()}/restrictions`)
      .set('Cookie', adminCookie)
      .expect(404);
    await server()
      .get('/api/v1/admin/users/not-a-uuid/restrictions')
      .set('Cookie', adminCookie)
      .expect(404);
    await issue(adminCookie, randomUUID(), { type: 'POSTING_RESTRICTED', reasonCode: 'SPAM' }).expect(404);
  });

  it('签发校验：非法类型 / 原因码 / 窗口 422；三类正交叠加只追加不覆盖', async () => {
    const user = await register('叠加用户');
    const { cookie: adminCookie } = await seedAdminSession(app);

    await issue(adminCookie, user.id, { type: 'BAN_EVERYTHING', reasonCode: 'SPAM' }).expect(422);
    await issue(adminCookie, user.id, { type: 'POSTING_RESTRICTED', reasonCode: '自由文本' }).expect(422);
    const past = new Date(Date.now() - 60_000).toISOString();
    await issue(adminCookie, user.id, {
      type: 'POSTING_RESTRICTED',
      reasonCode: 'SPAM',
      expiresAt: past,
    }).expect(422);

    const first = (
      await issue(adminCookie, user.id, { type: 'POSTING_RESTRICTED', reasonCode: 'SPAM' }).expect(201)
    ).body as RestrictionOrderBody;
    const second = (
      await issue(adminCookie, user.id, { type: 'INVITE_RESTRICTED', reasonCode: 'HARASSMENT' }).expect(201)
    ).body as RestrictionOrderBody;
    const third = (
      await issue(adminCookie, user.id, { type: 'LOGIN_SUSPENDED', reasonCode: 'ILLEGAL' }).expect(201)
    ).body as RestrictionOrderBody;

    const read = await getRestrictions(adminCookie, user.id);
    expect(read.active).toHaveLength(3);
    expect(read.history).toHaveLength(3);
    expect(new Set(read.active.map((order) => order.id))).toEqual(
      new Set([first.id, second.id, third.id]),
    );
    // 同类型也可再签发（追加新行，不改旧行）
    await issue(adminCookie, user.id, { type: 'POSTING_RESTRICTED', reasonCode: 'OTHER' }).expect(201);
    const after = await getRestrictions(adminCookie, user.id);
    expect(after.history).toHaveLength(4);
    const original = after.history.find((order) => order.id === first.id);
    expect(original?.reasonCode).toBe('SPAM');
    expect(original?.liftedAt).toBeNull();
  });

  it('LOGIN_SUSPENDED：登录 403、既有会话受保护接口 403、公开读按匿名放行；到期自动恢复', async () => {
    const user = await register('暂停登录');
    const { cookie: adminCookie } = await seedAdminSession(app);

    const order = (
      await issue(adminCookie, user.id, {
        type: 'LOGIN_SUSPENDED',
        reasonCode: 'ILLEGAL',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      }).expect(201)
    ).body as RestrictionOrderBody;

    const login = await server()
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: registerPayload().password })
      .expect(403);
    expect((login.body as ApiErrorBody).code).toBe('ACCOUNT_RESTRICTED');
    expect(JSON.stringify(login.body)).not.toContain('ILLEGAL');

    const me = await server().get('/api/v1/auth/me').set('Cookie', user.cookie).expect(403);
    expect((me.body as ApiErrorBody).code).toBe('ACCOUNT_RESTRICTED');

    // 可选鉴权公开读：剥离受限身份按匿名放行，不报错
    await server().get('/api/v1/stories').set('Cookie', user.cookie).expect(200);

    // 到期自动失效（无需后台任务）：登录恢复；单活动会话设计下旧会话被轮换
    await prisma.accountRestrictionOrder.update({
      where: { id: order.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const renewed = await server()
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: registerPayload().password })
      .expect(200);
    await server()
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookiePair(renewed))
      .expect(200);
    const read = await getRestrictions(adminCookie, user.id);
    expect(read.active).toHaveLength(0);
    expect(read.history).toHaveLength(1);
  });

  it('POSTING_RESTRICTED：寄信与故事投稿 403，登录不受影响；解除后恢复', async () => {
    const city = await cityAt(0);
    const sender = await register('受限寄件人');
    const recipient = await register('白名单收件人', 'postcard.recipient@example.test');
    await setProfile(sender, city);
    await setProfile(recipient, city);
    const { cookie: adminCookie } = await seedAdminSession(app);

    const order = (
      await issue(adminCookie, sender.id, { type: 'POSTING_RESTRICTED', reasonCode: 'SPAM' }).expect(201)
    ).body as RestrictionOrderBody;

    const draft = (
      await server()
        .post('/api/v1/postcards/drafts')
        .set('Cookie', sender.cookie)
        .send({ body: '受限期间写好的信。', recipientId: recipient.id })
        .expect(201)
    ).body as DraftBody;
    const send = await server()
      .post(`/api/v1/postcards/drafts/${draft.id}/send`)
      .set('Cookie', sender.cookie)
      .set('Idempotency-Key', `posting-${draft.id}`)
      .expect(403);
    expect((send.body as ApiErrorBody).code).toBe('ACCOUNT_RESTRICTED');

    const story = (
      await server()
        .post('/api/v1/stories')
        .set('Cookie', sender.cookie)
        .send({
          cityId: city,
          title: '受限期间的故事',
          body: '傍晚的港口总是很安静，海风吹过灯塔和石阶，我想把这一刻写下来。',
          topicTags: ['海边'],
        })
        .expect(201)
    ).body as { id: string };
    const submit = await server()
      .post(`/api/v1/stories/${story.id}/submit`)
      .set('Cookie', sender.cookie)
      .expect(403);
    expect((submit.body as ApiErrorBody).code).toBe('ACCOUNT_RESTRICTED');

    // 登录与读取不受 POSTING_RESTRICTED 影响
    await server().get('/api/v1/auth/me').set('Cookie', sender.cookie).expect(200);

    await lift(adminCookie, order.id, { liftedReason: '复核后确认误判' }).expect(200);
    await server()
      .post(`/api/v1/postcards/drafts/${draft.id}/send`)
      .set('Cookie', sender.cookie)
      .set('Idempotency-Key', `posting-lifted-${draft.id}`)
      .expect(201);
    await server().post(`/api/v1/stories/${story.id}/submit`).set('Cookie', sender.cookie).expect(200);
  });

  it('INVITE_RESTRICTED：故事 / 续程 / 信友直开 / 相遇发起全部拦截，相遇推荐休眠', async () => {
    const cityA = await cityAt(0);
    const cityB = await cityAt(1);
    const initiator = await register('受限发起者');
    const counterpart = await register('对方');
    await setProfile(initiator, cityA);
    await setProfile(counterpart, cityB);
    const { cookie: adminCookie } = await seedAdminSession(app);

    const storyId = await publishStory(counterpart, cityB, '对方的故事');
    const completed = (
      await seedPassage(app, {
        progressStatus: 'COMPLETED',
        participants: [{ userId: initiator.id }, { userId: counterpart.id }],
      })
    ).id;
    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', initiator.cookie)
      .send({ counterpartId: counterpart.id })
      .expect(200);
    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', counterpart.cookie)
      .send({ counterpartId: initiator.id })
      .expect(200);

    await issue(adminCookie, initiator.id, { type: 'INVITE_RESTRICTED', reasonCode: 'HARASSMENT' }).expect(201);

    const storyInvite = await server()
      .post('/api/v1/invitations')
      .set('Cookie', initiator.cookie)
      .send({ storyId, topic: '受限后的故事邀请' })
      .expect(403);
    expect((storyInvite.body as ApiErrorBody).code).toBe('ACCOUNT_RESTRICTED');

    const continuation = await server()
      .post(`/api/v1/passages/${completed}/continue`)
      .set('Cookie', initiator.cookie)
      .send({ topic: '受限后的续程' })
      .expect(403);
    expect((continuation.body as ApiErrorBody).code).toBe('ACCOUNT_RESTRICTED');

    const penpalStart = await server()
      .post(`/api/v1/penpals/${counterpart.id}/passages`)
      .set('Cookie', initiator.cookie)
      .send({ topic: '受限后的信友直开' })
      .expect(403);
    expect((penpalStart.body as ApiErrorBody).code).toBe('ACCOUNT_RESTRICTED');

    // 相遇：本人休眠（中性原因），发起邀请被防枚举拒绝
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', initiator.cookie)
      .send({ languages: ['zh'], topicTags: ['写作'], encounterPreferences: { participate: true } })
      .expect(200);
    const daily = (
      await server().get('/api/v1/encounters/daily').set('Cookie', initiator.cookie).expect(200)
    ).body as DailyBody;
    expect(daily.active).toBe(false);
    expect(daily.reason).toBe('RESTRICTED');
    expect(daily.cards).toEqual([]);
    await server()
      .post('/api/v1/encounters/invitations')
      .set('Cookie', initiator.cookie)
      .send({ counterpartId: counterpart.id, topic: '受限后的相遇邀请' })
      .expect(404);

    // 寄信不受 INVITE_RESTRICTED 影响（正交）
    await server().get('/api/v1/auth/me').set('Cookie', initiator.cookie).expect(200);
  });

  it('受限对方从相遇候选池过滤；解除后恢复推荐', async () => {
    const city = await cityAt(0);
    const viewer = await register('浏览者');
    const candidate = await register('候选者');
    for (const account of [viewer, candidate]) {
      await server()
        .patch('/api/v1/profile/me')
        .set('Cookie', account.cookie)
        .send({
          cityId: city,
          receptionMode: 'OPEN',
          languages: ['zh'],
          topicTags: ['写作'],
          encounterPreferences: { participate: true },
        })
        .expect(200);
    }
    const { cookie: adminCookie } = await seedAdminSession(app);

    const before = (
      await server().get('/api/v1/encounters/daily').set('Cookie', viewer.cookie).expect(200)
    ).body as DailyBody;
    expect(before.active).toBe(true);
    expect(before.cards.map((card) => card.userId)).toContain(candidate.id);

    const order = (
      await issue(adminCookie, candidate.id, { type: 'INVITE_RESTRICTED', reasonCode: 'SPAM' }).expect(201)
    ).body as RestrictionOrderBody;

    const during = (
      await server().get('/api/v1/encounters/daily').set('Cookie', viewer.cookie).expect(200)
    ).body as DailyBody;
    expect(during.cards.map((card) => card.userId)).not.toContain(candidate.id);

    await lift(adminCookie, order.id, { liftedReason: '限制解除' }).expect(200);
    const after = (
      await server().get('/api/v1/encounters/daily').set('Cookie', viewer.cookie).expect(200)
    ).body as DailyBody;
    expect(after.cards.map((card) => card.userId)).toContain(candidate.id);
  });

  it('签发即生效的 INVITE_RESTRICTED 同事务作废待回应发出邀请、退回托管草稿，不中断普通在途信', async () => {
    const city = await cityAt(0);
    const restricted = await register('受限发起者');
    const receiverA = await register('接收甲');
    const receiverB = await register('接收乙', 'postcard.recipient@example.test');
    for (const account of [restricted, receiverA, receiverB]) {
      await setProfile(account, city);
    }
    const storyA = await publishStory(receiverA, city, '甲的故事');
    const invitation = await inviteWithLetter(restricted, storyA, '发往甲', '受限后应退回的信。');
    const normalPostcardId = await sendNormalPostcard(restricted, receiverB, '限制单不中断的普通在途信。');
    const before = await prisma.postcard.findUniqueOrThrow({ where: { id: normalPostcardId } });
    expect(before.status).toBe('IN_TRANSIT');

    const { cookie: adminCookie } = await seedAdminSession(app);
    await issue(adminCookie, restricted.id, { type: 'INVITE_RESTRICTED', reasonCode: 'SPAM' }).expect(201);

    const row = await prisma.passageInvitation.findUniqueOrThrow({ where: { id: invitation.id } });
    expect(row.state).toBe('CANCELLED_BY_RESTRICTION');
    expect(row.cancelReason).toBe('RESTRICTION');
    expect(row.pendingPairKey).toBeNull();
    const drafts = await listDrafts(restricted);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.isEscrowed).toBe(false);
    expect(drafts[0]?.recipient).toBeNull();

    // 普通在途信不受影响，到点正常送达
    const after = await prisma.postcard.findUniqueOrThrow({ where: { id: normalPostcardId } });
    expect(after.status).toBe('IN_TRANSIT');
    expect(after.deliverAt.getTime()).toBe(before.deliverAt.getTime());
    await prisma.postcard.update({
      where: { id: normalPostcardId },
      data: {
        sentAt: new Date(Date.now() - 13 * 60 * 60 * 1000),
        deliverAt: new Date(Date.now() - 1000),
      },
    });
    await app.get(PostcardDeliveryService).deliverDue();
    const delivered = await server()
      .get(`/api/v1/postcards/${normalPostcardId}`)
      .set('Cookie', receiverB.cookie)
      .expect(200);
    expect((delivered.body as { body: string }).body).toBe('限制单不中断的普通在途信。');
  });

  it('LOGIN_SUSPENDED 同样作废发出邀请；未来生效的限制单不提前清退', async () => {
    const city = await cityAt(0);
    const restricted = await register('未来受限者');
    const receiver = await register('接收者');
    await setProfile(restricted, city);
    await setProfile(receiver, city);
    const storyId = await publishStory(receiver, city, '接收者的故事');
    const invitation = await inviteWithLetter(restricted, storyId, '未来限制', '未来限制不应退回的信。');

    const { cookie: adminCookie } = await seedAdminSession(app);
    // 未来生效：不作废
    await issue(adminCookie, restricted.id, {
      type: 'LOGIN_SUSPENDED',
      reasonCode: 'ILLEGAL',
      startsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }).expect(201);
    const stillPending = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(stillPending.state).toBe('PENDING');
    // 未来生效期间登录仍允许
    await server()
      .post('/api/v1/auth/login')
      .send({ email: restricted.email, password: registerPayload().password })
      .expect(200);

    // 立即生效的 LOGIN_SUSPENDED：作废
    await issue(adminCookie, restricted.id, { type: 'LOGIN_SUSPENDED', reasonCode: 'ILLEGAL' }).expect(201);
    const cancelled = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(cancelled.state).toBe('CANCELLED_BY_RESTRICTION');
    expect(cancelled.pendingPairKey).toBeNull();
  });

  it('解除留痕且不可篡改：必填原因、只写 lifted* 字段；重复 / 已过期解除 409，未知 404', async () => {
    const user = await register('解除用户');
    const { admin, cookie: adminCookie } = await seedAdminSession(app);
    const { admin: lifter, cookie: lifterCookie } = await seedAdminSession(app, {
      displayName: '解除操作员',
    });

    const order = (
      await issue(adminCookie, user.id, {
        type: 'POSTING_RESTRICTED',
        reasonCode: 'PRIVACY',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      }).expect(201)
    ).body as RestrictionOrderBody;

    await lift(adminCookie, order.id, {}).expect(422);
    await lift(adminCookie, order.id, { liftedReason: '   ' }).expect(422);
    await lift(adminCookie, randomUUID(), { liftedReason: '不存在' }).expect(404);

    const lifted = (
      await lift(lifterCookie, order.id, { liftedReason: '复核后确认误判' }).expect(200)
    ).body as RestrictionOrderBody;
    expect(lifted.liftedAt).not.toBeNull();
    expect(lifted.liftedReason).toBe('复核后确认误判');
    expect(lifted.liftedByAdminId).toBe(lifter.id);
    expect(lifted.liftedByAdminName).toBe(lifter.displayName);
    // 原签发字段不可篡改
    expect(lifted.type).toBe(order.type);
    expect(lifted.reasonCode).toBe(order.reasonCode);
    expect(lifted.startsAt).toBe(order.startsAt);
    expect(lifted.expiresAt).toBe(order.expiresAt);
    expect(lifted.actorAdminId).toBe(admin.id);
    expect(lifted.createdAt).toBe(order.createdAt);

    const again = await lift(adminCookie, order.id, { liftedReason: '重复解除' }).expect(409);
    expect((again.body as ApiErrorBody).code).toBe('RESTRICTION_STATE_CONFLICT');

    // 已过期限制单不可解除
    const expired = (
      await issue(adminCookie, user.id, { type: 'INVITE_RESTRICTED', reasonCode: 'SPAM' }).expect(201)
    ).body as RestrictionOrderBody;
    await prisma.accountRestrictionOrder.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expiredLift = await lift(adminCookie, expired.id, { liftedReason: '过期解除' }).expect(409);
    expect((expiredLift.body as ApiErrorBody).code).toBe('RESTRICTION_STATE_CONFLICT');

    // 历史完整保留两条记录
    const read = await getRestrictions(adminCookie, user.id);
    expect(read.active).toHaveLength(0);
    expect(read.history).toHaveLength(2);
  });

  it('内容审核员也可签发与解除；解除后立即恢复对应能力', async () => {
    const user = await register('审核员治理');
    const { cookie: moderatorCookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });

    const order = (
      await issue(moderatorCookie, user.id, { type: 'LOGIN_SUSPENDED', reasonCode: 'HARASSMENT' }).expect(201)
    ).body as RestrictionOrderBody;
    await server()
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: registerPayload().password })
      .expect(403);

    await lift(moderatorCookie, order.id, { liftedReason: '申诉成立' }).expect(200);
    await server()
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: registerPayload().password })
      .expect(200);
  });
});
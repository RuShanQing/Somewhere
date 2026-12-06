import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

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

interface StoryBody {
  id: string;
  title: string;
  reviewStatus: string;
  publishedAt: string | null;
  acceptsPassageInvites: boolean;
}

interface PublicStoryDetail {
  id: string;
  title: string;
  body: string;
  acceptsPassageInvites: boolean;
}

interface InvitationBody {
  id: string;
  direction: 'INCOMING' | 'OUTGOING';
  state: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED' | 'CANCELLED_BY_RESTRICTION';
  kind: 'ONE_OFF' | 'ONGOING';
  topic: string;
  story: { id: string; title: string } | null;
  previousPassage: { id: string; topic: string } | null;
  counterpart: { id: string; nickname: string };
  createdAt: string;
  expiresAt: string;
  passageId: string | null;
}

interface InvitationListBody {
  incoming: InvitationBody[];
  outgoing: InvitationBody[];
}

interface PassageBody {
  id: string;
  topic: string;
  kind: string;
  progressStatus: string;
  me: { consentState: string };
  counterpart: { id: string; nickname: string };
  permissions: { canSend: boolean };
}

const VALID_BODY = '雨落在旧书店的玻璃上，店里的人都没有说话，只有翻页的声音。';
const TOPIC = '交换一个雨天';

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('INVITATION · 共途邀请与故事开关（真实 PostgreSQL）', () => {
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

  async function cityAt(index = 0): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as CityBody[])[index];
    if (!city) {
      throw new Error(`城市目录不足 ${index + 1} 条`);
    }
    return city;
  }

  async function publishStory(
    author: Account,
    input: {
      title?: string;
      body?: string;
      acceptsPassageInvites?: boolean;
      inviteOptIn?: boolean;
    } = {},
  ): Promise<{ story: StoryBody; city: CityBody; admin: Account }> {
    const city = await cityAt(0);
    const create = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({
        cityId: city.id,
        title: input.title ?? '雨夜书店',
        body: input.body ?? VALID_BODY,
        topicTags: ['雨天', '书店'],
        ...(input.acceptsPassageInvites !== undefined
          ? { acceptsPassageInvites: input.acceptsPassageInvites }
          : {}),
      })
      .expect(201);
    const story = create.body as StoryBody;

    await server()
      .post(`/api/v1/stories/${story.id}/submit`)
      .set('Cookie', author.cookie)
      .expect(200);

    // 审核员是独立 admins 账号（无 C 端身份），只持有 admin_token。
    const { admin: adminAccount, cookie: adminCookie } = await seedAdminSession(app);
    const admin: Account = {
      id: adminAccount.id,
      nickname: adminAccount.displayName,
      email: adminAccount.email,
      cookie: adminCookie,
    };
    await server()
      .post(`/api/v1/moderation/stories/${story.id}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action: 'APPROVE' })
      .expect(200);

    if (input.inviteOptIn === true) {
      await setInviteOptIn(author, story.id, true);
    }

    const detail = await server().get(`/api/v1/stories/${story.id}`).expect(200);
    return { story: { ...story, ...(detail.body as PublicStoryDetail) }, city, admin };
  }

  async function setInviteOptIn(
    account: Account,
    storyId: string,
    value: boolean,
  ): Promise<{ id: string; acceptsPassageInvites: boolean }> {
    const response = await server()
      .patch(`/api/v1/stories/${storyId}/invite-opt-in`)
      .set('Cookie', account.cookie)
      .send({ acceptsPassageInvites: value })
      .expect(200);
    return response.body as { id: string; acceptsPassageInvites: boolean };
  }

  async function invite(
    account: Account,
    storyId: string,
    topic = TOPIC,
  ): Promise<InvitationBody> {
    const response = await server()
      .post('/api/v1/invitations')
      .set('Cookie', account.cookie)
      .send({ storyId, topic })
      .expect(201);
    return response.body as InvitationBody;
  }

  async function listInvitations(account: Account): Promise<InvitationListBody> {
    const response = await server()
      .get('/api/v1/invitations')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as InvitationListBody;
  }

  async function listInvitationsWithState(
    account: Account,
    state: string,
  ): Promise<InvitationListBody> {
    const response = await server()
      .get(`/api/v1/invitations?state=${state}`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as InvitationListBody;
  }

  function errorCode(response: { body: unknown }): string {
    return (response.body as ApiErrorBody).code;
  }

  it('AC-01 未登录访问邀请与故事开关接口返回 401', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    const calls = [
      () => server().get('/api/v1/invitations'),
      () => server().post('/api/v1/invitations').send({ storyId: id, topic: TOPIC }),
      () => server().post(`/api/v1/invitations/${id}/accept`),
      () => server().post(`/api/v1/invitations/${id}/decline`),
      () => server().post(`/api/v1/invitations/${id}/cancel`),
      () =>
        server()
          .patch(`/api/v1/stories/${id}/invite-opt-in`)
          .send({ acceptsPassageInvites: true }),
    ];
    for (const call of calls) {
      const response = await call().expect(401);
      expect(errorCode(response)).toBe('AUTH_REQUIRED');
    }
  });

  it('AC-02 故事开关默认关闭，作者可开关，非作者 404，审核状态不变', async () => {
    const author = await register('作者');
    const other = await register('旁观者');
    const { story } = await publishStory(author, { acceptsPassageInvites: false });

    const publicBefore = await server().get(`/api/v1/stories/${story.id}`).expect(200);
    expect((publicBefore.body as PublicStoryDetail).acceptsPassageInvites).toBe(false);

    const mineBefore = await server()
      .get(`/api/v1/stories/mine/${story.id}`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((mineBefore.body as StoryBody).acceptsPassageInvites).toBe(false);

    await server()
      .patch(`/api/v1/stories/${story.id}/invite-opt-in`)
      .set('Cookie', other.cookie)
      .send({ acceptsPassageInvites: true })
      .expect(404);

    const enabled = await setInviteOptIn(author, story.id, true);
    expect(enabled).toEqual({ id: story.id, acceptsPassageInvites: true });

    const publicAfter = await server().get(`/api/v1/stories/${story.id}`).expect(200);
    expect((publicAfter.body as PublicStoryDetail).acceptsPassageInvites).toBe(true);

    const ownAfter = await server()
      .get(`/api/v1/stories/mine/${story.id}`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((ownAfter.body as StoryBody).acceptsPassageInvites).toBe(true);
    expect((ownAfter.body as StoryBody).reviewStatus).toBe('APPROVED');
    expect((ownAfter.body as StoryBody).publishedAt).toBeTruthy();

    await setInviteOptIn(author, story.id, false);
    const createAfterOff = await server()
      .post('/api/v1/invitations')
      .set('Cookie', other.cookie)
      .send({ storyId: story.id, topic: TOPIC })
      .expect(403);
    expect(errorCode(createAfterOff)).toBe('INVITATION_NOT_ALLOWED');
  });

  it('AC-02 创建邀请只落邀请表，不创建明信片；双方列表方向正确', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const third = await register('第三人');
    const { story } = await publishStory(author, { inviteOptIn: true });

    const created = await invite(reader, story.id, `  ${TOPIC}  `);
    expect(created.state).toBe('PENDING');
    expect(created.topic).toBe(TOPIC);
    expect(created.direction).toBe('OUTGOING');
    expect(created.story).toEqual({ id: story.id, title: story.title });
    expect(created.previousPassage).toBeNull();
    expect(created.counterpart.id).toBe(author.id);
    expect(created.counterpart.nickname).toBe(author.nickname);

    const raw = JSON.stringify(created);
    expect(raw).not.toMatch(/"email"\s*:/);
    expect(raw).not.toMatch(/"body"\s*:/);
    expect(raw).not.toMatch(/authorId|centroidLat|centroidLon|password|session/i);

    expect(await prisma.passageInvitation.count()).toBe(1);
    expect(await prisma.postcard.count()).toBe(0);
    expect(await prisma.postcardDraft.count()).toBe(0);

    const readerList = await listInvitations(reader);
    expect(readerList.outgoing.map((item) => item.id)).toEqual([created.id]);
    expect(readerList.incoming).toEqual([]);

    const authorList = await listInvitations(author);
    expect(authorList.incoming.map((item) => item.id)).toEqual([created.id]);
    expect(authorList.outgoing).toEqual([]);

    const thirdList = await listInvitations(third);
    expect(thirdList.incoming).toEqual([]);
    expect(thirdList.outgoing).toEqual([]);
  });

  it('AC-02 创建邀请的资格与错误码', async () => {
    const author = await register('作者');
    const reader = await register('读者');

    const city = await cityAt(0);
    const draft = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({
        cityId: city.id,
        title: '未提交的故事',
        body: VALID_BODY,
        topicTags: ['雨天'],
      })
      .expect(201);
    const draftId = (draft.body as StoryBody).id;

    const notPublic = await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: draftId, topic: TOPIC })
      .expect(404);
    expect(errorCode(notPublic)).toBe('RESOURCE_NOT_ACCESSIBLE');

    const { story } = await publishStory(author, { inviteOptIn: true });

    const self = await server()
      .post('/api/v1/invitations')
      .set('Cookie', author.cookie)
      .send({ storyId: story.id, topic: TOPIC })
      .expect(422);
    expect(errorCode(self)).toBe('VALIDATION_ERROR');

    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', author.cookie)
      .send({ receptionMode: 'RESTING' })
      .expect(200);
    const resting = await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: TOPIC })
      .expect(403);
    expect(errorCode(resting)).toBe('INVITATION_NOT_ALLOWED');

    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', author.cookie)
      .send({ receptionMode: 'OPEN' })
      .expect(200);
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', reader.cookie)
      .send({ userId: author.id })
      .expect(200);
    const blocked = await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: TOPIC })
      .expect(403);
    // U-11：封锁与对方非 OPEN 返回完全一致的中性不可达错误
    expect(errorCode(blocked)).toBe('INVITATION_NOT_ALLOWED');
    expect((blocked.body as ApiErrorBody).message).toBe('对方当前不接收新的共途邀请');

    await server()
      .delete(`/api/v1/safety/blocks/${author.id}`)
      .set('Cookie', reader.cookie)
      .expect(204);
    await invite(reader, story.id);
    const duplicate = await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: '另一段雨天' })
      .expect(409);
    expect(errorCode(duplicate)).toBe('INVITATION_ALREADY_PENDING');
  });

  it('AC-02 滚动 24 小时最多创建 2 次邀请，第 3 次 429', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });

    const first = await invite(reader, story.id, '第一次');
    // 用撤回关闭邀请：DECLINED 会触发 30 天定向冷却，这里只验证滚动 24h 限额
    await server()
      .post(`/api/v1/invitations/${first.id}/cancel`)
      .set('Cookie', reader.cookie)
      .expect(200);

    const second = await invite(reader, story.id, '第二次');
    await server()
      .post(`/api/v1/invitations/${second.id}/cancel`)
      .set('Cookie', reader.cookie)
      .expect(200);

    const third = await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: '第三次' })
      .expect(429);
    expect(errorCode(third)).toBe('RATE_LIMITED');
    expect(await prisma.passageInvitation.count()).toBe(2);
  });

  it('PASS3-03A 全来源被拒后 30 天内同向再邀 403 INVITATION_COOLDOWN，窗口结束后可再邀', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });

    const declined = await invite(reader, story.id, '被拒绝的一程');
    await server()
      .post(`/api/v1/invitations/${declined.id}/decline`)
      .set('Cookie', author.cookie)
      .expect(200);

    const cooldown = await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: '立刻再试一次' })
      .expect(403);
    expect(errorCode(cooldown)).toBe('INVITATION_COOLDOWN');

    // 续程来源同样触发定向冷却（反向不受同向冷却影响，可先发出）
    const ended = await seedPassage(app, {
      topic: '已完成的一程',
      progressStatus: 'COMPLETED',
      participants: [{ userId: author.id }, { userId: reader.id }],
    });
    const continuation = await server()
      .post(`/api/v1/passages/${ended.id}/continue`)
      .set('Cookie', author.cookie)
      .send({ topic: '反向新一程' })
      .expect(201);
    await server()
      .post(`/api/v1/invitations/${(continuation.body as InvitationBody).id}/decline`)
      .set('Cookie', reader.cookie)
      .expect(200);
    const continuationCooldown = await server()
      .post(`/api/v1/passages/${ended.id}/continue`)
      .set('Cookie', author.cookie)
      .send({ topic: '反向立刻再试' })
      .expect(403);
    expect(errorCode(continuationCooldown)).toBe('INVITATION_COOLDOWN');

    // 冷却窗口（30 天）结束后同向可再邀
    const outsideWindow = new Date(Date.now() - 31 * 24 * 3_600_000);
    await prisma.passageInvitation.updateMany({
      where: { state: 'DECLINED' },
      data: { respondedAt: outsideWindow },
    });
    await invite(reader, story.id, '窗口结束后再邀');
  });

  it('PASS3-03A 撤回邀请不触发 30 天冷却', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });

    const cancelled = await invite(reader, story.id, '撤回的一程');
    await server()
      .post(`/api/v1/invitations/${cancelled.id}/cancel`)
      .set('Cookie', reader.cookie)
      .expect(200);
    await invite(reader, story.id, '撤回后再邀');
  });

  it('AC-03 接受邀请在事务内创建唯一共途，重复接受幂等', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const third = await register('第三人');
    const { story, admin } = await publishStory(author, { inviteOptIn: true });
    const created = await invite(reader, story.id);

    await server()
      .post(`/api/v1/invitations/${created.id}/accept`)
      .set('Cookie', reader.cookie)
      .expect(404);
    await server()
      .post(`/api/v1/invitations/${created.id}/accept`)
      .set('Cookie', third.cookie)
      .expect(404);
    // 管理员只有后台凭据，C 端邀请接口一律 401
    await server()
      .post(`/api/v1/invitations/${created.id}/accept`)
      .set('Cookie', admin.cookie)
      .expect(401);

    const accepted = await server()
      .post(`/api/v1/invitations/${created.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);
    const passage = accepted.body as PassageBody;
    expect(passage.topic).toBe(TOPIC);
    expect(passage.kind).toBe('ONE_OFF');
    expect(passage.progressStatus).toBe('ACTIVE');
    expect(passage.me.consentState).toBe('ALLOW');
    expect(passage.counterpart.id).toBe(reader.id);
    expect(passage.permissions.canSend).toBe(true);

    expect(await prisma.passage.count()).toBe(1);
    expect(await prisma.passageParticipant.count()).toBe(2);
    expect(await prisma.passageEvent.count()).toBe(1);
    const invitation = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(invitation.state).toBe('ACCEPTED');
    expect(invitation.passageId).toBe(passage.id);
    expect(invitation.pendingPairKey).toBeNull();

    const repeat = await server()
      .post(`/api/v1/invitations/${created.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((repeat.body as PassageBody).id).toBe(passage.id);
    expect(await prisma.passage.count()).toBe(1);

    await server()
      .get(`/api/v1/passages/${passage.id}`)
      .set('Cookie', reader.cookie)
      .expect(200);
    await server()
      .get(`/api/v1/passages/${passage.id}`)
      .set('Cookie', third.cookie)
      .expect(404);

    const readerList = await listInvitations(reader);
    const authorList = await listInvitations(author);
    expect(readerList.outgoing).toEqual([]);
    expect(authorList.incoming).toEqual([]);

    const draft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', reader.cookie)
      .send({ body: '接受邀请后的第一张明信片。', passageId: passage.id })
      .expect(201);
    expect((draft.body as { passageId: string }).passageId).toBe(passage.id);
  });

  it('AC-03 并发接受只产生一段共途', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });
    const created = await invite(reader, story.id);

    const [first, second] = await Promise.all([
      server()
        .post(`/api/v1/invitations/${created.id}/accept`)
        .set('Cookie', author.cookie),
      server()
        .post(`/api/v1/invitations/${created.id}/accept`)
        .set('Cookie', author.cookie),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((first.body as PassageBody).id).toBe((second.body as PassageBody).id);
    expect(await prisma.passage.count()).toBe(1);
    expect(await prisma.passageEvent.count()).toBe(1);
  });

  it('AC-03 拒绝/过期后接受 409；封锁后接受 403 但拒绝仍可用', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });

    const declined = await invite(reader, story.id, '会被拒绝');
    await server()
      .post(`/api/v1/invitations/${declined.id}/decline`)
      .set('Cookie', author.cookie)
      .expect(200);
    await prisma.passageInvitation.update({
      where: { id: declined.id },
      data: { createdAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    const acceptDeclined = await server()
      .post(`/api/v1/invitations/${declined.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(409);
    expect(errorCode(acceptDeclined)).toBe('INVITATION_STATE_CONFLICT');

    // 把拒绝时间拨出 30 天冷却窗口，后续邀请只验证过期/封锁行为
    await prisma.passageInvitation.update({
      where: { id: declined.id },
      data: { respondedAt: new Date(Date.now() - 31 * 24 * 3_600_000) },
    });
    const expired = await invite(reader, story.id, '会过期');
    await prisma.passageInvitation.update({
      where: { id: expired.id },
      data: {
        createdAt: new Date(Date.now() - 26 * 3_600_000),
        expiresAt: new Date(Date.now() - 25 * 3_600_000),
      },
    });
    const acceptExpired = await server()
      .post(`/api/v1/invitations/${expired.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(409);
    expect(errorCode(acceptExpired)).toBe('INVITATION_STATE_CONFLICT');

    const blocked = await invite(reader, story.id, '封锁后');
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', author.cookie)
      .send({ userId: reader.id })
      .expect(200);
    const acceptBlocked = await server()
      .post(`/api/v1/invitations/${blocked.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(403);
    expect(errorCode(acceptBlocked)).toBe('CONTACT_BLOCKED');
    await server()
      .post(`/api/v1/invitations/${blocked.id}/decline`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect(await prisma.passage.count()).toBe(0);
  });

  it('AC-04 拒绝与取消幂等，不创建共途，非对应角色 404', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const third = await register('第三人');
    const { story } = await publishStory(author, { inviteOptIn: true });

    const first = await invite(reader, story.id, '拒绝我');
    await server()
      .post(`/api/v1/invitations/${first.id}/decline`)
      .set('Cookie', reader.cookie)
      .expect(404);
    await server()
      .post(`/api/v1/invitations/${first.id}/decline`)
      .set('Cookie', third.cookie)
      .expect(404);
    const declined = await server()
      .post(`/api/v1/invitations/${first.id}/decline`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((declined.body as { state: string }).state).toBe('DECLINED');
    const repeated = await server()
      .post(`/api/v1/invitations/${first.id}/decline`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((repeated.body as { state: string }).state).toBe('DECLINED');

    // 把拒绝时间拨出 30 天冷却窗口，后续邀请只验证取消幂等
    await prisma.passageInvitation.update({
      where: { id: first.id },
      data: { respondedAt: new Date(Date.now() - 31 * 24 * 3_600_000) },
    });
    const second = await invite(reader, story.id, '取消我');
    await server()
      .post(`/api/v1/invitations/${second.id}/cancel`)
      .set('Cookie', author.cookie)
      .expect(404);
    const cancelled = await server()
      .post(`/api/v1/invitations/${second.id}/cancel`)
      .set('Cookie', reader.cookie)
      .expect(200);
    expect((cancelled.body as { state: string }).state).toBe('CANCELLED');
    await server()
      .post(`/api/v1/invitations/${second.id}/cancel`)
      .set('Cookie', reader.cookie)
      .expect(200);

    expect(await prisma.passage.count()).toBe(0);
    const firstRow = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: first.id },
    });
    expect(firstRow.pendingPairKey).toBeNull();
  });

  it('AC-05 过期邀请不在列表出现，接受 409，写路径清理后可重新邀请', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });
    const created = await invite(reader, story.id);

    await prisma.passageInvitation.update({
      where: { id: created.id },
      data: {
        createdAt: new Date(Date.now() - 3_600_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const authorList = await listInvitations(author);
    const readerList = await listInvitations(reader);
    expect(authorList.incoming).toEqual([]);
    expect(readerList.outgoing).toEqual([]);

    const accept = await server()
      .post(`/api/v1/invitations/${created.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(409);
    expect(errorCode(accept)).toBe('INVITATION_STATE_CONFLICT');

    const fresh = await invite(reader, story.id, '过期后的新邀请');
    const oldRow = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(oldRow.state).toBe('EXPIRED');
    expect(oldRow.pendingPairKey).toBeNull();
    expect(fresh.id).not.toBe(created.id);
  });

  it('AC-05 故事撤回同事务作废邀请并抹除故事标题；列表过滤封锁；字段白名单固定', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });
    const created = await invite(reader, story.id);

    await server()
      .post(`/api/v1/stories/${story.id}/withdraw`)
      .set('Cookie', author.cookie)
      .expect(200);

    // PASS3-03B：撤回同事务作废 PENDING 邀请，释放 pending_pair_key
    const row = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(row.state).toBe('CANCELLED');
    expect(row.cancelReason).toBe('SOURCE_REMOVED');
    expect(row.pendingPairKey).toBeNull();

    const authorList = await listInvitations(author);
    expect(authorList.incoming).toEqual([]);
    const closed = await listInvitationsWithState(author, 'CLOSED');
    expect(closed.incoming).toHaveLength(1);
    expect(closed.incoming[0]?.story).toBeNull();
    const raw = JSON.stringify(closed);
    expect(raw).not.toContain(story.title);
    expect(raw).not.toMatch(/"email"\s*:/);
    expect(raw).not.toMatch(/"body"\s*:/);
    expect(raw).not.toMatch(/authorId|centroidLat|centroidLon|password|session/i);

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', author.cookie)
      .send({ userId: reader.id })
      .expect(200);
    const blockedList = await listInvitations(author);
    expect(blockedList.incoming).toEqual([]);
    expect(created.id).toBeTruthy();
  });

  it('AC-05 同一对用户已有进行中共途时拒绝邀请，个人收纳不解除阻断，提前结束后允许', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });
    const seeded = await seedPassage(app, {
      topic: '已有的共途',
      participants: [{ userId: author.id }, { userId: reader.id }],
    });

    const blocked = await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: TOPIC })
      .expect(409);
    expect(errorCode(blocked)).toBe('INVITATION_STATE_CONFLICT');

    // 个人收纳只整理本人列表，不改变进行中状态
    await server()
      .post(`/api/v1/passages/${seeded.id}/archive`)
      .set('Cookie', author.cookie)
      .expect(200);
    await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId: story.id, topic: TOPIC })
      .expect(409);

    // 提前结束后不再处于 ACTIVE，可以发起新邀请
    await server()
      .post(`/api/v1/passages/${seeded.id}/end`)
      .set('Cookie', author.cookie)
      .expect(200);
    await invite(reader, story.id);
  });

  it('PASS3-01 故事邀请默认 ONE_OFF，支持选 ONGOING 并拒绝 SEASONAL，接受后按所选类型建程', async () => {
    const author = await register('类型作者');
    const readerA = await register('类型读者甲');
    const readerB = await register('类型读者乙');
    const { story } = await publishStory(author, { inviteOptIn: true });

    await server()
      .post('/api/v1/invitations')
      .set('Cookie', readerA.cookie)
      .send({ storyId: story.id, topic: '非法季节类型', kind: 'SEASONAL' })
      .expect(422);

    const defaultInv = await invite(readerA, story.id, '默认一次交换');
    expect(defaultInv.kind).toBe('ONE_OFF');
    const acceptedDefault = await server()
      .post(`/api/v1/invitations/${defaultInv.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((acceptedDefault.body as PassageBody).kind).toBe('ONE_OFF');

    const ongoingRes = await server()
      .post('/api/v1/invitations')
      .set('Cookie', readerB.cookie)
      .send({ storyId: story.id, topic: '持续书信', kind: 'ONGOING' })
      .expect(201);
    const ongoingInv = ongoingRes.body as InvitationBody;
    expect(ongoingInv.kind).toBe('ONGOING');

    const authorList = await listInvitations(author);
    expect(authorList.incoming.find((item) => item.id === ongoingInv.id)?.kind).toBe('ONGOING');

    const acceptedOngoing = await server()
      .post(`/api/v1/invitations/${ongoingInv.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((acceptedOngoing.body as PassageBody).kind).toBe('ONGOING');
  });

  it('AC-06 数据库拒绝自指、重复 PENDING、ACCEPTED 无 passage、PENDING 无 key', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });
    const existing = await invite(reader, story.id);
    const row = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: existing.id },
    });
    const base = {
      initiatorId: reader.id,
      receiverId: author.id,
      storyId: story.id,
      topic: '数据库约束',
      expiresAt: new Date(Date.now() + 86_400_000),
    };

    await expect(
      prisma.passageInvitation.create({
        data: {
          id: randomUUID(),
          ...base,
          initiatorId: author.id,
          receiverId: author.id,
          pendingPairKey: 'self-pair-key',
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.passageInvitation.create({
        data: {
          id: randomUUID(),
          ...base,
          pendingPairKey: row.pendingPairKey,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.passageInvitation.create({
        data: {
          id: randomUUID(),
          ...base,
          state: 'ACCEPTED',
          respondedAt: new Date(),
          passageId: null,
          pendingPairKey: null,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.passageInvitation.create({
        data: {
          id: randomUUID(),
          ...base,
          state: 'PENDING',
          respondedAt: null,
          pendingPairKey: null,
        },
      }),
    ).rejects.toThrow();
  });

  it('AC-08 新 ACTIVE 共途不会让用户直接获得信友资格', async () => {
    const author = await register('作者');
    const reader = await register('读者');
    const { story } = await publishStory(author, { inviteOptIn: true });
    const created = await invite(reader, story.id);
    await server()
      .post(`/api/v1/invitations/${created.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);

    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', reader.cookie)
      .send({ counterpartId: author.id })
      .expect(404);
  });

  it('PASS2-02 已结束的邀请在 30 天窗口内可读，过期未清理的按 EXPIRED 呈现', async () => {
    const author = await register('终态甲');
    const reader = await register('终态乙');
    const other = await register('终态丙');

    const { story } = await publishStory(author, { inviteOptIn: true, title: '终态故事一' });
    const declined = await invite(reader, story.id, '被拒绝的一程');
    await server()
      .post(`/api/v1/invitations/${declined.id}/decline`)
      .set('Cookie', author.cookie)
      .expect(200);

    const { story: otherStory } = await publishStory(other, {
      inviteOptIn: true,
      title: '终态故事二',
    });
    const accepted = await invite(reader, otherStory.id, '被接受的一程');
    const acceptedBody = await server()
      .post(`/api/v1/invitations/${accepted.id}/accept`)
      .set('Cookie', other.cookie)
      .expect(200);
    const passage = acceptedBody.body as PassageBody;

    const { story: readerStory } = await publishStory(reader, {
      inviteOptIn: true,
      title: '终态故事三',
    });
    const expiring = await invite(author, readerStory.id, '会过期的一程');
    // 表上有 expires_at > created_at 的检查约束，要让一条邀请真的过期，两个时间都要往前挪。
    await prisma.passageInvitation.update({
      where: { id: expiring.id },
      data: {
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    // 默认列表仍只给待处理；过期未清理的那条不算待处理。
    const pending = await listInvitations(reader);
    expect(pending.incoming).toHaveLength(0);
    expect(pending.outgoing).toHaveLength(0);

    const closed = await listInvitationsWithState(reader, 'CLOSED');
    const byId = new Map(
      [...closed.incoming, ...closed.outgoing].map((item) => [item.id, item]),
    );
    expect(byId.size).toBe(3);

    const declinedItem = byId.get(declined.id);
    expect(declinedItem?.state).toBe('DECLINED');
    expect(declinedItem?.direction).toBe('OUTGOING');
    expect(declinedItem?.passageId).toBeNull();

    const acceptedItem = byId.get(accepted.id);
    expect(acceptedItem?.state).toBe('ACCEPTED');
    expect(acceptedItem?.passageId).toBe(passage.id);

    const expiredItem = byId.get(expiring.id);
    expect(expiredItem?.state).toBe('EXPIRED');
    expect(expiredItem?.direction).toBe('INCOMING');

    // 非当事人看不到别人的终态邀请。
    const outsider = await listInvitationsWithState(other, 'CLOSED');
    expect([...outsider.incoming, ...outsider.outgoing].every((item) => item.id !== expiring.id)).toBe(
      true,
    );

    // 超过 30 天的终态不再返回。
    await prisma.passageInvitation.update({
      where: { id: accepted.id },
      data: {
        createdAt: new Date(Date.now() - 42 * 24 * 60 * 60 * 1000),
        respondedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
      },
    });
    const narrowed = await listInvitationsWithState(reader, 'CLOSED');
    const narrowedIds = [...narrowed.incoming, ...narrowed.outgoing].map((item) => item.id);
    expect(narrowedIds).not.toContain(accepted.id);
    expect(narrowedIds).toContain(declined.id);

    await server().get('/api/v1/invitations?state=BOGUS').set('Cookie', reader.cookie).expect(422);
  });
});

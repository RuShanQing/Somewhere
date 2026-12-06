import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PassageInvitationInvalidator } from '../../src/modules/passage/invalidation/passage-invitation-invalidator.service';
import { PostcardDeliveryService } from '../../src/modules/postcard/postcard-delivery.service';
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

interface InvitationBody {
  id: string;
  direction: 'INCOMING' | 'OUTGOING';
  state:
    | 'PENDING'
    | 'ACCEPTED'
    | 'DECLINED'
    | 'CANCELLED'
    | 'EXPIRED'
    | 'CANCELLED_BY_RESTRICTION';
  topic: string;
  hasEscrowedLetter: boolean;
  story: { id: string; title: string } | null;
  passageId: string | null;
}

interface InvitationListBody {
  incoming: InvitationBody[];
  outgoing: InvitationBody[];
}

interface DraftBody {
  id: string;
  recipient: { id: string; nickname: string } | null;
  body: string;
  isEscrowed: boolean;
}

interface ApiErrorBody {
  code: string;
  message: string;
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('PASS3-03B · 邀请三类异步边界收口（真实 PostgreSQL）', () => {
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

  async function cityAt(index = 0): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as CityBody[])[index];
    if (!city) {
      throw new Error(`城市目录不足 ${index + 1} 条`);
    }
    return city;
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

  async function listInvitations(
    account: Account,
    state?: 'CLOSED',
  ): Promise<InvitationListBody> {
    const response = await server()
      .get(`/api/v1/invitations${state ? `?state=${state}` : ''}`)
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as InvitationListBody;
  }

  async function listDrafts(account: Account): Promise<DraftBody[]> {
    const response = await server()
      .get('/api/v1/postcards/drafts')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as DraftBody[];
  }

  async function sendNormalPostcard(
    sender: Account,
    receiver: Account,
    body: string,
  ): Promise<string> {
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
      .set('Idempotency-Key', `closure-${draft.id}`)
      .expect(201);
    return (sent.body as { postcardId: string }).postcardId;
  }

  it('AC-01 受邀方封锁发起方：incoming 立即隐匿且禁止接受，发起方维持等待至自然 EXPIRED 释放草稿', async () => {
    const city = await cityAt(0);
    const author = await register('受邀作者');
    const reader = await register('发起读者');
    await setProfile(author, city.id);
    await setProfile(reader, city.id);
    const storyId = await publishStory(author, city.id, '海边的邮筒');
    const letterText = '封锁后这封信仍应安静等待到期。';
    const invitation = await inviteWithLetter(reader, storyId, '交换黄昏', letterText);

    // 受邀方封锁发起方
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', author.cookie)
      .send({ userId: reader.id })
      .expect(200);

    // 受邀方：incoming 立即隐匿（PENDING 与 CLOSED 都不可见），accept 被拦截
    const authorPending = await listInvitations(author);
    expect(authorPending.incoming).toEqual([]);
    const authorClosed = await listInvitations(author, 'CLOSED');
    expect(authorClosed.incoming).toEqual([]);
    const acceptBlocked = await server()
      .post(`/api/v1/invitations/${invitation.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(403);
    expect((acceptBlocked.body as ApiErrorBody).code).toBe('CONTACT_BLOCKED');

    // 发起方：不即时暴露拒收，outgoing 仍显示 PENDING 等待；草稿仍锁定
    const readerPending = await listInvitations(reader);
    expect(readerPending.outgoing).toHaveLength(1);
    expect(readerPending.outgoing[0]?.id).toBe(invitation.id);
    expect(readerPending.outgoing[0]?.state).toBe('PENDING');
    const rowWhileBlocked = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(rowWhileBlocked.state).toBe('PENDING');
    expect(rowWhileBlocked.pendingPairKey).not.toBeNull();
    const draftsWhileBlocked = await listDrafts(reader);
    expect(draftsWhileBlocked[0]?.isEscrowed).toBe(true);

    // 自然到期：写路径懒清理翻转 EXPIRED、清空 pending_pair_key 并退回草稿
    await prisma.passageInvitation.update({
      where: { id: invitation.id },
      data: {
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const patched = await server()
      .patch(`/api/v1/postcards/drafts/${draftsWhileBlocked[0]!.id}`)
      .set('Cookie', reader.cookie)
      .send({ body: '到期后回到草稿箱继续编辑' })
      .expect(200);
    expect((patched.body as DraftBody).isEscrowed).toBe(false);
    const expiredRow = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(expiredRow.state).toBe('EXPIRED');
    expect(expiredRow.pendingPairKey).toBeNull();

    // 发起方closed列表只见中性的 EXPIRED，不暴露封锁
    const readerClosed = await listInvitations(reader, 'CLOSED');
    expect(readerClosed.outgoing[0]?.state).toBe('EXPIRED');

    // 解封后互斥约束已释放：可重新邀请
    await server()
      .delete(`/api/v1/safety/blocks/${reader.id}`)
      .set('Cookie', author.cookie)
      .expect(204);
    await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId, topic: '到期后的新邀请' })
      .expect(201);
  });

  it('AC-02 发起方封锁受邀方：同事务取消己方 PENDING 邀请、释放托管草稿并解锁互斥', async () => {
    const city = await cityAt(0);
    const author = await register('受邀作者');
    const reader = await register('发起读者');
    await setProfile(author, city.id);
    await setProfile(reader, city.id);
    const storyId = await publishStory(author, city.id, '灯塔故事');
    const invitation = await inviteWithLetter(reader, storyId, '交换夜色', '发起方封锁后立即退回的信。');
    const draft = (await listDrafts(reader))[0]!;
    expect(draft.isEscrowed).toBe(true);

    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', reader.cookie)
      .send({ userId: author.id })
      .expect(200);

    const row = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(row.state).toBe('CANCELLED');
    expect(row.cancelReason).toBe('BLOCK');
    expect(row.pendingPairKey).toBeNull();

    // 托管草稿秒级退回普通草稿箱：解锁、可编辑
    const released = (
      await server()
        .get(`/api/v1/postcards/drafts/${draft.id}`)
        .set('Cookie', reader.cookie)
        .expect(200)
    ).body as DraftBody;
    expect(released.isEscrowed).toBe(false);
    expect(released.recipient).toBeNull();
    await server()
      .patch(`/api/v1/postcards/drafts/${draft.id}`)
      .set('Cookie', reader.cookie)
      .send({ body: '封锁退回后改写' })
      .expect(200);

    // 双方列表不再有待回应行；受邀方接受只得到中性状态冲突
    expect((await listInvitations(reader)).outgoing).toEqual([]);
    expect((await listInvitations(author)).incoming).toEqual([]);
    const acceptAfter = await server()
      .post(`/api/v1/invitations/${invitation.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(409);
    expect((acceptAfter.body as ApiErrorBody).code).toBe('INVITATION_STATE_CONFLICT');

    // 重复封锁幂等；解封后可重新邀请（互斥已释放）
    await server()
      .post('/api/v1/safety/blocks')
      .set('Cookie', reader.cookie)
      .send({ userId: author.id })
      .expect(200);
    await server()
      .delete(`/api/v1/safety/blocks/${author.id}`)
      .set('Cookie', reader.cookie)
      .expect(204);
    await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId, topic: '解封后的新邀请' })
      .expect(201);
  });

  it('AC-03 管理员下架：无差别作废源自该故事的全部 PENDING 邀请、抹除标题、退回草稿，且不波及普通在途信', async () => {
    const city = await cityAt(0);
    const author = await register('故事作者');
    const readerA = await register('读者甲');
    const readerB = await register('读者乙');
    const bystander = await register('旁观者', 'postcard.recipient@example.test');
    for (const account of [author, readerA, readerB, bystander]) {
      await setProfile(account, city.id);
    }
    const storyTitle = '将被下架的港口故事';
    const storyId = await publishStory(author, city.id, storyTitle);
    const invA = await inviteWithLetter(readerA, storyId, '甲的邀请', '甲的托管首信');
    const invB = await inviteWithLetter(readerB, storyId, '乙的邀请', '乙的托管首信');

    // 与故事无关的普通在途明信片（读者甲 → 旁观者）
    const normalPostcardId = await sendNormalPostcard(readerA, bystander, '与故事无关的普通在途信。');
    const before = await prisma.postcard.findUniqueOrThrow({ where: { id: normalPostcardId } });
    expect(before.status).toBe('IN_TRANSIT');

    const { cookie: adminCookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', adminCookie)
      .send({ action: 'REMOVE', reasonCode: 'PRIVACY' })
      .expect(200);

    for (const [inv, reader] of [
      [invA, readerA],
      [invB, readerB],
    ] as const) {
      const row = await prisma.passageInvitation.findUniqueOrThrow({ where: { id: inv.id } });
      expect(row.state).toBe('CANCELLED');
      expect(row.cancelReason).toBe('SOURCE_REMOVED');
      expect(row.pendingPairKey).toBeNull();
      const drafts = await listDrafts(reader);
      expect(drafts).toHaveLength(1);
      expect(drafts[0]?.isEscrowed).toBe(false);
      expect(drafts[0]?.recipient).toBeNull();

      // 受邀方接受只得到中性失效提示；closed 列表彻底抹除故事标题
      const accept = await server()
        .post(`/api/v1/invitations/${inv.id}/accept`)
        .set('Cookie', author.cookie)
        .expect(409);
      expect((accept.body as ApiErrorBody).code).toBe('INVITATION_STATE_CONFLICT');
      const closed = await listInvitations(reader, 'CLOSED');
      const closedRow = closed.outgoing.find((item) => item.id === inv.id);
      expect(closedRow?.state).toBe('CANCELLED');
      expect(closedRow?.story).toBeNull();
      expect(JSON.stringify(closed)).not.toContain(storyTitle);
    }
    expect((await listInvitations(author)).incoming).toEqual([]);

    // 普通在途明信片无副作用：仍 IN_TRANSIT，到点正常送达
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
      .set('Cookie', bystander.cookie)
      .expect(200);
    expect((delivered.body as { body: string }).body).toBe('与故事无关的普通在途信。');
  });

  it('AC-04 限制单作废接口：批量置 CANCELLED_BY_RESTRICTION、释放草稿、只影响发出邀请且不中断普通在途信', async () => {
    const city = await cityAt(0);
    const restricted = await register('受限发起者');
    const receiverA = await register('接收甲');
    const receiverB = await register('接收乙');
    const receiverC = await register('接收丙', 'postcard.recipient@example.test');
    for (const account of [restricted, receiverA, receiverB, receiverC]) {
      await setProfile(account, city.id);
    }
    const storyA = await publishStory(receiverA, city.id, '甲的故事');
    const storyB = await publishStory(receiverB, city.id, '乙的故事');
    const storyR = await publishStory(restricted, city.id, '受限者自己的故事');

    const outA = await inviteWithLetter(restricted, storyA, '发往甲', '受限后应退回的信甲。');
    const outB = await inviteWithLetter(restricted, storyB, '发往乙', '受限后应退回的信乙。');
    // 受限者收到的邀请（丙 → 受限者）不受限制单影响
    const incoming = await inviteWithLetter(receiverC, storyR, '发往受限者', '别人的托管首信');
    // 受限者的普通在途信（发往丙）不受限制单影响
    const normalPostcardId = await sendNormalPostcard(restricted, receiverC, '限制单不中断的普通在途信。');

    // roles-p0/03 接入点：跨模块事务作废接口（此处以独立事务版本触发）
    const cancelledIds = await app
      .get(PassageInvitationInvalidator)
      .cancelPendingForRestriction(restricted.id);
    expect(new Set(cancelledIds)).toEqual(new Set([outA.id, outB.id]));

    for (const inv of [outA, outB]) {
      const row = await prisma.passageInvitation.findUniqueOrThrow({ where: { id: inv.id } });
      expect(row.state).toBe('CANCELLED_BY_RESTRICTION');
      expect(row.cancelReason).toBe('RESTRICTION');
      expect(row.pendingPairKey).toBeNull();
    }
    const drafts = await listDrafts(restricted);
    expect(drafts).toHaveLength(2);
    for (const draft of drafts) {
      expect(draft.isEscrowed).toBe(false);
      expect(draft.recipient).toBeNull();
    }

    // 受邀方尝试操作仅获中性失效提示；closed 列表呈现中性终态
    for (const [inv, receiver] of [
      [outA, receiverA],
      [outB, receiverB],
    ] as const) {
      const accept = await server()
        .post(`/api/v1/invitations/${inv.id}/accept`)
        .set('Cookie', receiver.cookie)
        .expect(409);
      expect((accept.body as ApiErrorBody).code).toBe('INVITATION_STATE_CONFLICT');
      const closed = await listInvitations(receiver, 'CLOSED');
      expect(closed.incoming.find((item) => item.id === inv.id)?.state).toBe(
        'CANCELLED_BY_RESTRICTION',
      );
    }

    // 收到的邀请保持 PENDING；普通在途信无副作用且到点正常送达
    const incomingRow = await prisma.passageInvitation.findUniqueOrThrow({
      where: { id: incoming.id },
    });
    expect(incomingRow.state).toBe('PENDING');
    expect((await listInvitations(restricted)).incoming).toHaveLength(1);
    const card = await prisma.postcard.findUniqueOrThrow({ where: { id: normalPostcardId } });
    expect(card.status).toBe('IN_TRANSIT');
    await prisma.postcard.update({
      where: { id: normalPostcardId },
      data: {
        sentAt: new Date(Date.now() - 13 * 60 * 60 * 1000),
        deliverAt: new Date(Date.now() - 1000),
      },
    });
    await app.get(PostcardDeliveryService).deliverDue();
    await server()
      .get(`/api/v1/postcards/${normalPostcardId}`)
      .set('Cookie', receiverC.cookie)
      .expect(200);

    // 互斥释放：接收甲的故事可被他人重新邀请（受限者本人创建仍受后续限制单校验拦截，属 roles-p0/03）
    const other = await register('其他读者');
    await setProfile(other, city.id);
    await server()
      .post('/api/v1/invitations')
      .set('Cookie', other.cookie)
      .send({ storyId: storyA, topic: '受限后的新邀请' })
      .expect(201);
  });
});
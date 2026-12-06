import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryService } from '../../src/modules/memory/memory.service';
import { NotificationWriter } from '../../src/modules/notification/writer/notification-writer.service';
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

/**
 * PASS3-04A · 异步协作全事件通知与受限通知延迟防侧信道（真实 PostgreSQL / HTTP 黑盒）。
 * 主应用延迟窗口为 0/0（setup-env）；随机延迟窗口由独立配置应用验证。
 */

interface Account {
  id: string;
  nickname: string;
  cookie: string;
}

interface NotificationBody {
  id: string;
  kind: string;
  target: { type: string; id: string };
  createdAt: string;
  dismissedAt: string | null;
}

interface NotificationListBody {
  items: NotificationBody[];
  nextCursor: string | null;
  unreadCount: number;
}

const DEMO_RECIPIENT_EMAIL = 'postcard.recipient@example.test';
const TOPIC = '雨夜穿过旧城区';
const BODY = '港口的灯亮起来的时候，我正把这张明信片写完。';
const CLOCK = Symbol.for('NOTEBOOK_CLOCK');

interface TestClock {
  now(): Date;
}

let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('PASS3-04A · 异步协作通知中心（真实 PostgreSQL）', () => {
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
      cookie: sessionCookiePair(response),
    };
  }

  async function cityAt(index: number): Promise<{ id: string }> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as Array<{ id: string }>)[index];
    if (!city) {
      throw new Error(`城市目录不足 ${index + 1} 条`);
    }
    return city;
  }

  async function setCity(account: Account, cityId: string): Promise<void> {
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({ cityId, receptionMode: 'OPEN' })
      .expect(200);
  }

  async function list(account: Account): Promise<NotificationListBody> {
    const response = await server()
      .get('/api/v1/notifications?limit=50')
      .set('Cookie', account.cookie)
      .expect(200);
    return response.body as NotificationListBody;
  }

  async function publishStory(author: Account): Promise<string> {
    const city = await cityAt(1);
    await setCity(author, city.id);
    const created = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({
        cityId: city.id,
        title: '旧城区的雨',
        body: BODY,
        topicTags: ['城市日常'],
        acceptsPassageInvites: true,
      })
      .expect(201);
    const storyId = (created.body as { id: string }).id;
    await server()
      .post(`/api/v1/stories/${storyId}/submit`)
      .set('Cookie', author.cookie)
      .expect(200);
    const { cookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', cookie)
      .send({ action: 'APPROVE' })
      .expect(200);
    return storyId;
  }

  async function createInvitation(inviter: Account, storyId: string): Promise<string> {
    const city = await cityAt(0);
    await setCity(inviter, city.id);
    const created = await server()
      .post('/api/v1/invitations')
      .set('Cookie', inviter.cookie)
      .send({ storyId, topic: TOPIC })
      .expect(201);
    return (created.body as { id: string }).id;
  }

  async function withClock<T>(now: Date, run: () => Promise<T>): Promise<T> {
    const clock = app.get<TestClock | undefined>(CLOCK, { strict: false });
    if (!clock) {
      throw new Error('服务端时钟未注入');
    }
    const original = clock.now;
    clock.now = () => now;
    try {
      return await run();
    } finally {
      clock.now = original;
    }
  }

  it('未到 deliverAfter 的通知对列表 / 未读数 / dismiss 完全不可见，到期后释放', async () => {
    const account = await register('延迟释放');
    const futureId = randomUUID();
    const readyId = randomUUID();
    await prisma.notification.createMany({
      data: [
        {
          id: futureId,
          userId: account.id,
          kind: 'POSTCARD_DELIVERED',
          targetType: 'POSTCARD',
          targetId: randomUUID(),
          eventKey: `postcard_delivered:${randomUUID()}`,
          deliverAfter: new Date(Date.now() + 60 * 60 * 1000),
        },
        {
          id: readyId,
          userId: account.id,
          kind: 'POSTCARD_DELIVERED',
          targetType: 'POSTCARD',
          targetId: randomUUID(),
          eventKey: `postcard_delivered:${randomUUID()}`,
        },
      ],
    });

    const before = await list(account);
    expect(before.items.map((item) => item.id)).toEqual([readyId]);
    expect(before.unreadCount).toBe(1);
    const count = await server()
      .get('/api/v1/notifications/unread-count')
      .set('Cookie', account.cookie)
      .expect(200);
    expect(count.body).toEqual({ unreadCount: 1 });

    const hiddenDismiss = await server()
      .post(`/api/v1/notifications/${futureId}/dismiss`)
      .set('Cookie', account.cookie)
      .expect(404);
    expect((hiddenDismiss.body as { code: string }).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    // 到期释放：列表、未读数与 dismiss 同时可见。
    await prisma.notification.update({
      where: { id: futureId },
      data: { deliverAfter: new Date(Date.now() - 60_000) },
    });
    const after = await list(account);
    expect(after.items).toHaveLength(2);
    expect(after.unreadCount).toBe(2);
    await server()
      .post(`/api/v1/notifications/${futureId}/dismiss`)
      .set('Cookie', account.cookie)
      .expect(200);
  });

  it('POSTCARD_RESTRICTED 经随机延迟窗口派发：未到点不可见，脱敏且 createdAt=deliverAfter', async () => {
    const savedMin = process.env.POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS;
    const savedMax = process.env.POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS;
    process.env.POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS = '3600000';
    process.env.POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS = '7200000';
    let delayedApp: INestApplication | null = null;
    try {
      const created = await startTestApp();
      delayedApp = created;
      const delayedServer = (): ReturnType<typeof request> =>
        request(created.getHttpServer());
      const registerDelayed = async (prefix: string, email = uniqueEmail(prefix)) => {
        const response = await delayedServer()
          .post('/api/v1/auth/register')
          .send(registerPayload({ email, nickname: `${prefix}旅人` }))
          .expect(201);
        return {
          id: (response.body as { id: string }).id,
          cookie: sessionCookiePair(response),
        };
      };

      const sender = await registerDelayed('延迟寄件');
      const receiver = await registerDelayed('延迟收件', DEMO_RECIPIENT_EMAIL);
      const city = (
        await delayedServer().get('/api/v1/cities').expect(200)
      ).body as Array<{ id: string }>;
      for (const account of [sender, receiver]) {
        await delayedServer()
          .patch('/api/v1/profile/me')
          .set('Cookie', account.cookie)
          .send({ cityId: city[0]!.id, receptionMode: 'OPEN' })
          .expect(200);
      }
      const draft = await delayedServer()
        .post('/api/v1/postcards/drafts')
        .set('Cookie', sender.cookie)
        .send({ recipientId: receiver.id, body: BODY })
        .expect(201);
      const sent = await delayedServer()
        .post(`/api/v1/postcards/drafts/${(draft.body as { id: string }).id}/send`)
        .set('Cookie', sender.cookie)
        .set('Idempotency-Key', `delayed-${(draft.body as { id: string }).id}`)
        .expect(201);
      const postcardId = (sent.body as { postcardId: string }).postcardId;
      const past = new Date(Date.now() - 60_000);
      await prisma.postcard.update({
        where: { id: postcardId },
        data: { sentAt: new Date(past.getTime() - 60 * 60 * 1000), deliverAt: past },
      });
      await created.get(PostcardDeliveryService).deliverDue();

      const report = await delayedServer()
        .post('/api/v1/safety/reports')
        .set('Cookie', receiver.cookie)
        .send({ targetType: 'POSTCARD', targetId: postcardId, reason: 'HARASSMENT' })
        .expect(201);
      const { cookie: moderatorCookie } = await seedAdminSession(app, {
        role: 'CONTENT_MODERATOR',
      });
      const decidedAt = Date.now();
      await delayedServer()
        .post(`/api/v1/moderation/reports/${(report.body as { id: string }).id}/decision`)
        .set('Cookie', moderatorCookie)
        .send({ action: 'RESTRICT_POSTCARD' })
        .expect(200);

      // 发件人即时完全不可见：列表、未读数都为 0。
      const senderList = await delayedServer()
        .get('/api/v1/notifications')
        .set('Cookie', sender.cookie)
        .expect(200);
      expect((senderList.body as NotificationListBody).items).toHaveLength(0);
      expect((senderList.body as NotificationListBody).unreadCount).toBe(0);

      const row = await prisma.notification.findFirstOrThrow({
        where: { userId: sender.id, kind: 'POSTCARD_RESTRICTED' },
      });
      expect(row.targetType).toBe('SYSTEM');
      expect(row.targetId).not.toBe(postcardId);
      expect(row.targetId).not.toBe(receiver.id);
      expect(row.deliverAfter).not.toBeNull();
      const delay = row.deliverAfter!.getTime() - decidedAt;
      expect(delay).toBeGreaterThanOrEqual(3600000 - 5000);
      expect(delay).toBeLessThanOrEqual(7200000 + 5000);
      expect(row.createdAt.toISOString()).toBe(row.deliverAfter!.toISOString());

      // 未到点 dismiss 一律 404。
      await delayedServer()
        .post(`/api/v1/notifications/${row.id}/dismiss`)
        .set('Cookie', sender.cookie)
        .expect(404);

      // 到期后释放，且响应不含明信片 ID / 收件人 ID / 举报 ID。
      await prisma.notification.update({
        where: { id: row.id },
        data: { deliverAfter: new Date(Date.now() - 1000), createdAt: new Date(Date.now() - 1000) },
      });
      const released = await delayedServer()
        .get('/api/v1/notifications')
        .set('Cookie', sender.cookie)
        .expect(200);
      const releasedText = JSON.stringify(released.body);
      expect((released.body as NotificationListBody).items).toHaveLength(1);
      expect(releasedText).toContain('POSTCARD_RESTRICTED');
      expect(releasedText).not.toContain(postcardId);
      expect(releasedText).not.toContain(receiver.id);
      expect(releasedText).not.toContain((report.body as { id: string }).id);
    } finally {
      if (delayedApp) {
        await closeTestApp(delayedApp);
      }
      process.env.POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS = savedMin;
      process.env.POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS = savedMax;
    }
  });

  it('共途邀请：创建通知接收人，接受 / 拒绝只通知发起人一次，重复回应不重发', async () => {
    const author = await register('邀请作者');
    const storyId = await publishStory(author);
    const inviter = await register('邀请发起人');
    const invitationId = await createInvitation(inviter, storyId);

    const authorList = await list(author);
    const received = authorList.items.filter(
      (item) => item.kind === 'PASSAGE_INVITATION_RECEIVED',
    );
    expect(received).toHaveLength(1);
    expect(received[0]?.target).toEqual({ type: 'INVITATION', id: invitationId });
    expect(JSON.stringify(authorList)).not.toContain(TOPIC);
    expect(JSON.stringify(authorList)).not.toContain(inviter.nickname);
    expect(
      (await list(inviter)).items.filter((item) => item.kind === 'PASSAGE_INVITATION_RECEIVED'),
    ).toHaveLength(0);

    const accepted = await server()
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);
    const passageId = (accepted.body as { id: string }).id;
    const inviterList = await list(inviter);
    const responded = inviterList.items.filter(
      (item) => item.kind === 'PASSAGE_INVITATION_RESPONDED',
    );
    expect(responded).toHaveLength(1);
    expect(responded[0]?.target).toEqual({ type: 'PASSAGE', id: passageId });

    // ALREADY_ACCEPTED 不重复写通知。
    await server()
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect(
      (await list(inviter)).items.filter((item) => item.kind === 'PASSAGE_INVITATION_RESPONDED'),
    ).toHaveLength(1);

    // 拒绝：另一对账号，通知指向邀请本身。
    const author2 = await register('拒绝作者');
    const storyId2 = await publishStory(author2);
    const inviter2 = await register('拒绝发起人');
    const invitationId2 = await createInvitation(inviter2, storyId2);
    await server()
      .post(`/api/v1/invitations/${invitationId2}/decline`)
      .set('Cookie', author2.cookie)
      .expect(200);
    const declined = (await list(inviter2)).items.filter(
      (item) => item.kind === 'PASSAGE_INVITATION_RESPONDED',
    );
    expect(declined).toHaveLength(1);
    expect(declined[0]?.target).toEqual({ type: 'INVITATION', id: invitationId2 });

    // NOOP 不重复写通知。
    await server()
      .post(`/api/v1/invitations/${invitationId2}/decline`)
      .set('Cookie', author2.cookie)
      .expect(200);
    expect(
      (await list(inviter2)).items.filter((item) => item.kind === 'PASSAGE_INVITATION_RESPONDED'),
    ).toHaveLength(1);
  });

  it('源故事撤回与管理员下架产生完全一致的取消通知类型', async () => {
    const authorA = await register('撤回作者');
    const storyA = await publishStory(authorA);
    const inviterA = await register('撤回受害邀请人');
    const invitationA = await createInvitation(inviterA, storyA);
    await server()
      .post(`/api/v1/stories/${storyA}/withdraw`)
      .set('Cookie', authorA.cookie)
      .expect(200);

    const authorB = await register('下架作者');
    const storyB = await publishStory(authorB);
    const inviterB = await register('下架受害邀请人');
    const invitationB = await createInvitation(inviterB, storyB);
    const { cookie: adminCookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    await server()
      .post(`/api/v1/moderation/stories/${storyB}/decision`)
      .set('Cookie', adminCookie)
      .send({ action: 'REMOVE', reasonCode: 'PRIVACY' })
      .expect(200);

    const cancelledA = (await list(inviterA)).items.filter(
      (item) => item.kind === 'INVITATION_CANCELLED_SOURCE_INVALID',
    );
    const cancelledB = (await list(inviterB)).items.filter(
      (item) => item.kind === 'INVITATION_CANCELLED_SOURCE_INVALID',
    );
    expect(cancelledA).toHaveLength(1);
    expect(cancelledB).toHaveLength(1);
    expect(cancelledA[0]?.target).toEqual({ type: 'INVITATION', id: invitationA });
    expect(cancelledB[0]?.target).toEqual({ type: 'INVITATION', id: invitationB });
    expect(cancelledA[0]?.kind).toBe(cancelledB[0]?.kind);
    expect(cancelledA[0]?.target.type).toBe(cancelledB[0]?.target.type);

    const rows = await prisma.notification.findMany({
      where: { kind: 'INVITATION_CANCELLED_SOURCE_INVALID' },
    });
    expect(rows.map((row) => row.eventKey).sort()).toEqual(
      [`inv_cancel_source:${invitationA}`, `inv_cancel_source:${invitationB}`].sort(),
    );
  });

  it('信友单方请求幂等；双方互同不误发请求通知', async () => {
    const a = await register('信友甲');
    const b = await register('信友乙');
    await seedPassage(app, {
      progressStatus: 'COMPLETED',
      participants: [{ userId: a.id }, { userId: b.id }],
    });

    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', a.cookie)
      .send({ counterpartId: b.id })
      .expect(200);
    const requested = (await list(b)).items.filter(
      (item) => item.kind === 'PENPAL_CONSENT_REQUESTED',
    );
    expect(requested).toHaveLength(1);
    expect(requested[0]?.target).toEqual({ type: 'PENPAL', id: a.id });

    // 重复同意幂等：不新增通知。
    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', a.cookie)
      .send({ counterpartId: b.id })
      .expect(200);
    expect(
      (await list(b)).items.filter((item) => item.kind === 'PENPAL_CONSENT_REQUESTED'),
    ).toHaveLength(1);

    // 对方回应形成 ACTIVE：不再发单方请求通知。
    await server()
      .post('/api/v1/penpals/consent')
      .set('Cookie', b.cookie)
      .send({ counterpartId: a.id })
      .expect(200);
    expect(
      (await list(a)).items.filter((item) => item.kind === 'PENPAL_CONSENT_REQUESTED'),
    ).toHaveLength(0);
    expect(
      (await list(b)).items.filter((item) => item.kind === 'PENPAL_CONSENT_REQUESTED'),
    ).toHaveLength(1);
  });

  it('书房创建通知受邀方；发起人不收到', async () => {
    const owner = await register('书房主人');
    const partner = await register('书房伙伴');
    const created = await server()
      .post('/api/v1/memories/notebooks/spaces')
      .set('Cookie', owner.cookie)
      .send({ partnerId: partner.id })
      .expect(201);
    const space = created.body as { id: string };

    const invited = (await list(partner)).items.filter(
      (item) => item.kind === 'SHARED_SPACE_INVITED',
    );
    expect(invited).toHaveLength(1);
    expect(invited[0]?.target).toEqual({ type: 'SHARED_SPACE', id: space.id });
    expect(
      (await list(owner)).items.filter((item) => item.kind === 'SHARED_SPACE_INVITED'),
    ).toHaveLength(0);
    expect(JSON.stringify(await list(partner))).not.toContain(owner.nickname);
  });

  it('整理期装帧改版使单方合册确认失效并提醒持票成员；哈希不变不重发', async () => {
    const owner = await register('年册主人');
    const partner = await register('年册伙伴');
    const ctx = await withClock(new Date('2028-06-01T00:00:00.000Z'), async () => {
      const created = await server()
        .post('/api/v1/memories/notebooks/spaces')
        .set('Cookie', owner.cookie)
        .send({ partnerId: partner.id })
        .expect(201);
      const space = created.body as { id: string; invitation: { id: string } };
      await server()
        .post(`/api/v1/memories/notebooks/invitations/${space.invitation.id}/accept`)
        .set('Cookie', partner.cookie)
        .expect(200);
      const volume = await server()
        .post(`/api/v1/memories/notebooks/spaces/${space.id}/volumes`)
        .set('Cookie', owner.cookie)
        .send({})
        .expect(201);
      return { spaceId: space.id, volumeId: (volume.body as { id: string }).id };
    });
    const volumePath = `/api/v1/memories/notebooks/spaces/${ctx.spaceId}/volumes/${ctx.volumeId}`;

    await withClock(new Date('2029-01-15T00:00:00.000Z'), async () => {
      const detail = await server()
        .get(volumePath)
        .set('Cookie', owner.cookie)
        .expect(200);
      const seal = (detail.body as { seal: { manifestHash: string } }).seal;
      await server()
        .post(`${volumePath}/seal-confirmations`)
        .set('Cookie', owner.cookie)
        .send({ manifestHash: seal.manifestHash })
        .expect(200);

      const revision = (detail.body as { bindingRevision: number }).bindingRevision;
      await server()
        .patch(`${volumePath}/binding`)
        .set('Cookie', partner.cookie)
        .send({ title: '改版后的书名', expectedBindingRevision: revision })
        .expect(200);

      const invalidated = (await list(owner)).items.filter(
        (item) => item.kind === 'VOLUME_SEAL_INVALIDATED',
      );
      expect(invalidated).toHaveLength(1);
      expect(invalidated[0]?.target).toEqual({ type: 'ANNUAL_VOLUME', id: ctx.volumeId });
      // 编辑者本人没有确认票，不收到失效提醒。
      expect(
        (await list(partner)).items.filter((item) => item.kind === 'VOLUME_SEAL_INVALIDATED'),
      ).toHaveLength(0);

      // 再次提交相同书名：manifestHash 不变，不重发。
      const again = await server()
        .get(volumePath)
        .set('Cookie', owner.cookie)
        .expect(200);
      await server()
        .patch(`${volumePath}/binding`)
        .set('Cookie', partner.cookie)
        .send({
          title: '改版后的书名',
          expectedBindingRevision: (again.body as { bindingRevision: number }).bindingRevision,
        })
        .expect(200);
      expect(
        (await list(owner)).items.filter((item) => item.kind === 'VOLUME_SEAL_INVALIDATED'),
      ).toHaveLength(1);
    });

    // 导出接口幂等：同一 (volumeId, userId, invalidationKey) 只写一条。
    const writer = app.get(NotificationWriter);
    const input = {
      userId: owner.id,
      volumeId: ctx.volumeId,
      invalidationKey: 'ffffffffffffffff',
    };
    expect(await writer.createVolumeSealInvalidated(input)).toBe(1);
    expect(await writer.createVolumeSealInvalidated(input)).toBe(0);
  });

  it('双城日记生成通知双方且幂等', async () => {
    const a = await register('日记甲');
    const b = await register('日记乙');
    const city = await cityAt(0);
    await setCity(a, city.id);
    await setCity(b, city.id);
    const seeded = await seedPassage(app, {
      participants: [{ userId: a.id }, { userId: b.id }],
    });

    const draftA = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', a.cookie)
      .send({ body: BODY, passageId: seeded.id })
      .expect(201);
    const sentA = await server()
      .post(`/api/v1/postcards/drafts/${(draftA.body as { id: string }).id}/send`)
      .set('Cookie', a.cookie)
      .set('Idempotency-Key', `diary-a-${(draftA.body as { id: string }).id}`)
      .expect(201);
    const cardA = (sentA.body as { postcardId: string }).postcardId;
    const past = new Date(Date.now() - 60_000);
    await prisma.postcard.update({
      where: { id: cardA },
      data: { sentAt: new Date(past.getTime() - 12 * 60 * 60 * 1000), deliverAt: past },
    });
    await app.get(PostcardDeliveryService).deliverDue();

    const draftB = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', b.cookie)
      .send({ body: BODY, replyToPostcardId: cardA })
      .expect(201);
    const sentB = await server()
      .post(`/api/v1/postcards/drafts/${(draftB.body as { id: string }).id}/send`)
      .set('Cookie', b.cookie)
      .set('Idempotency-Key', `diary-b-${(draftB.body as { id: string }).id}`)
      .expect(201);
    const cardB = (sentB.body as { postcardId: string }).postcardId;

    await prisma.postcard.update({
      where: { id: cardB },
      data: { sentAt: new Date(past.getTime() - 6 * 60 * 60 * 1000), deliverAt: past },
    });
    await app.get(PostcardDeliveryService).deliverDue();

    expect(await app.get(MemoryService).generateDueDiaries()).toBe(1);
    const page = await prisma.diaryPage.findFirstOrThrow();
    for (const account of [a, b]) {
      const created = (await list(account)).items.filter(
        (item) => item.kind === 'DIARY_PAGE_CREATED',
      );
      expect(created).toHaveLength(1);
      expect(created[0]?.target).toEqual({ type: 'DIARY', id: page.id });
    }
    const serialized = JSON.stringify(await list(a));
    expect(serialized).not.toContain(BODY);
    expect(serialized).not.toContain(b.nickname);

    // 重复生成不新增日记，也不新增通知。
    expect(await app.get(MemoryService).generateDueDiaries()).toBe(0);
    expect(
      (await list(a)).items.filter((item) => item.kind === 'DIARY_PAGE_CREATED'),
    ).toHaveLength(1);
  });

  it('故事举报 DISMISS 后举报人收到 REPORT_RESOLVED', async () => {
    const author = await register('举报故事作者');
    const storyId = await publishStory(author);
    const reader = await register('举报读者');
    const report = await server()
      .post('/api/v1/safety/reports')
      .set('Cookie', reader.cookie)
      .send({ targetType: 'STORY', targetId: storyId, reason: 'OTHER' })
      .expect(201);
    const reportId = (report.body as { id: string }).id;
    const { cookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', cookie)
      .send({ action: 'DISMISS' })
      .expect(200);

    const resolved = (await list(reader)).items.filter(
      (item) => item.kind === 'REPORT_RESOLVED',
    );
    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.target).toEqual({ type: 'REPORT', id: reportId });
    expect(JSON.stringify(await list(reader))).not.toContain(author.nickname);
  });

  it('通知写入失败不回滚主业务：邀请仍创建成功', async () => {
    const author = await register('容错作者');
    const storyId = await publishStory(author);
    const inviter = await register('容错发起人');
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "notifications" ADD CONSTRAINT "notifications_async_test_block" CHECK (false) NOT VALID',
    );
    try {
      const invitationId = await createInvitation(inviter, storyId);
      const row = await prisma.passageInvitation.findUniqueOrThrow({
        where: { id: invitationId },
      });
      expect(row.state).toBe('PENDING');
      // 审核结论通知在加约束前已写入；受邀通知必须失败且不影响邀请。
      expect(
        await prisma.notification.count({ where: { kind: 'PASSAGE_INVITATION_RECEIVED' } }),
      ).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "notifications" DROP CONSTRAINT IF EXISTS "notifications_async_test_block"',
      );
    }
  });
});
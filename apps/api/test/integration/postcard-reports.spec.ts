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

interface SendBody {
  postcardId: string;
  status: string;
  sentAt: string;
  deliverAt: string;
}

interface PostcardDetailBody {
  id: string;
  status: string;
  body: string | null;
}

interface ReportBody {
  id: string;
  status: string;
  reason: string;
  details: string | null;
  reporter: { id: string; nickname: string };
  target: {
    type: string;
    story: unknown;
    postcard: {
      id: string;
      status: string;
      evidenceAvailable: boolean;
      evidenceExpiresAt: string | null;
      evidenceViewed: boolean;
    } | null;
  };
}

interface ReportListBody {
  items: ReportBody[];
  limit: number;
  offset: number;
}

interface EvidenceBody {
  reportId: string;
  targetId: string;
  targetStatus: string | null;
  excerpt: string;
  metadata: {
    sentAt: string;
    deliveredAt: string | null;
    fromPassage: boolean;
    reporterBlockedSender: boolean;
  };
  createdAt: string;
  expiresAt: string;
  firstViewedAt: string | null;
  viewCount: number;
}

interface ApiErrorBody {
  code: string;
  details?: string[];
}

interface NotificationBody {
  kind: string;
  target: { type: string; id: string };
}

const LONG_BODY = `雨落在旧书店的玻璃上。${'翻页的声音穿过整条街。'.repeat(30)}`;
const SHORT_BODY = '港口的灯亮起来的时候，我正把这张明信片写完。';
/** 非信友之间只有演示收件人可以被陌生人寄信，测试固定复用这一个账号。 */
const DEMO_RECIPIENT_EMAIL = 'postcard.recipient@example.test';
let sequence = 0;

function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}@example.test`;
}

describe('SAFETY · 私人明信片举报、证据与受限处置（真实 PostgreSQL）', () => {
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

  /** 审核员是独立 admins 账号（CONTENT_MODERATOR），只持有 admin_token。 */
  async function makeModerator(): Promise<Account> {
    const { admin, cookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    return { id: admin.id, nickname: admin.displayName, email: admin.email, cookie };
  }

  /** 超级管理员同样是独立 admins 账号，与 C 端身份无关。 */
  async function makeAdmin(): Promise<Account> {
    const { admin, cookie } = await seedAdminSession(app, { role: 'SUPER_ADMIN' });
    return { id: admin.id, nickname: admin.displayName, email: admin.email, cookie };
  }

  async function cityAt(index: number): Promise<CityBody> {
    const response = await server().get('/api/v1/cities').expect(200);
    const city = (response.body as CityBody[])[index];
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

  async function sendPostcard(
    sender: Account,
    receiver: Account,
    body = SHORT_BODY,
  ): Promise<SendBody> {
    const draft = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', sender.cookie)
      .send({ recipientId: receiver.id, body })
      .expect(201);
    const draftId = (draft.body as { id: string }).id;
    const sent = await server()
      .post(`/api/v1/postcards/drafts/${draftId}/send`)
      .set('Cookie', sender.cookie)
      .set('Idempotency-Key', `report-${draftId}`)
      .expect(201);
    return sent.body as SendBody;
  }

  async function deliver(postcardId: string): Promise<void> {
    const past = new Date(Date.now() - 60_000);
    await prisma.postcard.update({
      where: { id: postcardId },
      data: { sentAt: new Date(past.getTime() - 60 * 60 * 1000), deliverAt: past },
    });
    const delivered = await app.get(PostcardDeliveryService).deliverDue();
    expect(delivered).toBeGreaterThanOrEqual(1);
  }

  /** 一对已送达的笔友：sender 寄出，receiver 收到。 */
  async function deliveredPair(
    body = SHORT_BODY,
  ): Promise<{ sender: Account; receiver: Account; postcardId: string }> {
    const sender = await register('寄件人');
    const receiver = await register('收件人', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(0);
    await setCity(sender, city.id);
    await setCity(receiver, city.id);
    const sent = await sendPostcard(sender, receiver, body);
    await deliver(sent.postcardId);
    return { sender, receiver, postcardId: sent.postcardId };
  }

  function reportPostcard(account: Account, targetId: string) {
    return server()
      .post('/api/v1/safety/reports')
      .set('Cookie', account.cookie)
      .send({ targetType: 'POSTCARD', targetId, reason: 'HARASSMENT' });
  }

  async function openReport(
    account: Account,
    targetId: string,
  ): Promise<string> {
    const created = await reportPostcard(account, targetId).expect(201);
    return (created.body as { id: string }).id;
  }

  async function queue(moderator: Account): Promise<ReportListBody> {
    const response = await server()
      .get('/api/v1/moderation/reports?status=OPEN')
      .set('Cookie', moderator.cookie)
      .expect(200);
    return response.body as ReportListBody;
  }

  it('收件人可举报已送达明信片；队列只给最小摘要，不含正文与身份', async () => {
    const { receiver, postcardId } = await deliveredPair();
    const moderator = await makeModerator();

    const reportId = await openReport(receiver, postcardId);
    const list = await queue(moderator);

    expect(list.items).toHaveLength(1);
    const item = list.items[0]!;
    expect(item.id).toBe(reportId);
    expect(item.target.type).toBe('POSTCARD');
    expect(item.target.story).toBeNull();
    expect(item.target.postcard).toMatchObject({
      id: postcardId,
      status: 'DELIVERED',
      evidenceAvailable: true,
      evidenceViewed: false,
    });

    const serialized = JSON.stringify(list);
    expect(serialized).not.toContain(SHORT_BODY);
    expect(serialized).not.toContain('@example.test');
  });

  it('非收件人、发件人、在途与已受限信件都返回 404', async () => {
    const { sender, receiver, postcardId } = await deliveredPair();
    const stranger = await register('路人');

    await reportPostcard(stranger, postcardId).expect(404);
    await reportPostcard(sender, postcardId).expect(404);

    const transit = await sendPostcard(sender, receiver);
    expect(transit.status).toBe('IN_TRANSIT');
    await reportPostcard(receiver, transit.postcardId).expect(404);

    await prisma.postcard.update({
      where: { id: postcardId },
      data: { status: 'RESTRICTED' },
    });
    await reportPostcard(receiver, postcardId).expect(404);
  });

  it('重复举报与非法目标返回稳定错误码', async () => {
    const { receiver, postcardId } = await deliveredPair();
    await openReport(receiver, postcardId);

    const duplicate = await reportPostcard(receiver, postcardId).expect(409);
    expect((duplicate.body as ApiErrorBody).code).toBe('REPORT_ALREADY_OPEN');

    const invalid = await server()
      .post('/api/v1/safety/reports')
      .set('Cookie', receiver.cookie)
      .send({ targetType: 'MEMORY', targetId: postcardId, reason: 'OTHER' })
      .expect(422);
    expect((invalid.body as ApiErrorBody).code).toBe('VALIDATION_ERROR');

    await server()
      .post('/api/v1/safety/reports')
      .set('Cookie', receiver.cookie)
      .send({ targetType: 'POSTCARD', targetId: 'not-a-uuid', reason: 'OTHER' })
      .expect(422);
  });

  it('证据只保留前 300 字与白名单元数据，读取写审计且按账号计数', async () => {
    const { receiver, postcardId } = await deliveredPair(LONG_BODY);
    const moderator = await makeModerator();
    const admin = await makeAdmin();
    const reportId = await openReport(receiver, postcardId);

    const first = await server()
      .get(`/api/v1/moderation/reports/${reportId}/evidence`)
      .set('Cookie', moderator.cookie)
      .expect(200);
    const evidence = first.body as EvidenceBody;
    expect(Array.from(evidence.excerpt)).toHaveLength(300);
    expect(LONG_BODY.startsWith(evidence.excerpt)).toBe(true);
    expect(evidence.metadata).toMatchObject({ fromPassage: false, reporterBlockedSender: false });
    expect(evidence.metadata).toHaveProperty('sentAt');
    expect(evidence.targetStatus).toBe('DELIVERED');
    expect(evidence.viewCount).toBe(1);
    expect(evidence.firstViewedAt).not.toBeNull();

    const serialized = JSON.stringify(evidence);
    for (const forbidden of ['@example.test', receiver.id, 'senderId', 'password', 'session']) {
      expect(serialized).not.toContain(forbidden);
    }

    await server()
      .get(`/api/v1/moderation/reports/${reportId}/evidence`)
      .set('Cookie', admin.cookie)
      .expect(200);

    expect(await prisma.reportEvidenceAccess.count()).toBe(2);
    const actors = await prisma.reportEvidenceAccess.findMany({ select: { actorId: true } });
    expect(new Set(actors.map((row) => row.actorId))).toEqual(
      new Set([moderator.id, admin.id]),
    );
  });

  it('普通用户看不到证据；证据过期返回 410 且不再返回片段', async () => {
    const { receiver, postcardId } = await deliveredPair();
    const moderator = await makeModerator();
    const user = await register('普通用户');
    const reportId = await openReport(receiver, postcardId);

    const denied = await server()
      .get(`/api/v1/moderation/reports/${reportId}/evidence`)
      .set('Cookie', user.cookie)
      .expect(401);
    expect((denied.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
    await server()
      .get(`/api/v1/moderation/reports/${randomUUID()}/evidence`)
      .set('Cookie', moderator.cookie)
      .expect(404);

    await prisma.reportEvidence.updateMany({
      where: { reportId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const expired = await server()
      .get(`/api/v1/moderation/reports/${reportId}/evidence`)
      .set('Cookie', moderator.cookie)
      .expect(410);
    expect((expired.body as ApiErrorBody).code).toBe('EVIDENCE_EXPIRED');
    expect(JSON.stringify(expired.body)).not.toContain(SHORT_BODY);
  });

  it('RESTRICT_POSTCARD 让双方都读不到正文；发件人收脱敏通知，举报人收裁决结果', async () => {
    const { sender, receiver, postcardId } = await deliveredPair();
    const moderator = await makeModerator();
    const reportId = await openReport(receiver, postcardId);

    const decided = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'RESTRICT_POSTCARD' })
      .expect(200);
    expect(decided.body).toMatchObject({ status: 'ACTIONED', resolution: 'RESTRICT_POSTCARD' });

    const stored = await prisma.postcard.findUniqueOrThrow({ where: { id: postcardId } });
    expect(stored.status).toBe('RESTRICTED');

    for (const account of [sender, receiver]) {
      const detail = await server()
        .get(`/api/v1/postcards/${postcardId}`)
        .set('Cookie', account.cookie)
        .expect(200);
      const body = detail.body as PostcardDetailBody;
      expect(body.status).toBe('RESTRICTED');
      expect(body.body).toBeNull();
    }

    // 测试环境延迟窗口为 0/0：通知立即可见，但完全脱敏（SYSTEM + 随机 UUID）。
    const senderNotifications = await server()
      .get('/api/v1/notifications')
      .set('Cookie', sender.cookie)
      .expect(200);
    const senderText = JSON.stringify(senderNotifications.body);
    const senderItems = (senderNotifications.body as { items: NotificationBody[] }).items;
    expect(senderItems).toHaveLength(1);
    expect(senderItems[0]?.kind).toBe('POSTCARD_RESTRICTED');
    expect(senderItems[0]?.target.type).toBe('SYSTEM');
    expect(senderItems[0]?.target.id).not.toBe(postcardId);
    expect(senderText).not.toContain(postcardId);
    expect(senderText).not.toContain(receiver.id);
    expect(senderText).not.toContain(reportId);

    // 库内行：createdAt 与 deliverAfter 同为延迟释放时间，不暴露裁决瞬时时间。
    const restrictedRow = await prisma.notification.findFirstOrThrow({
      where: { userId: sender.id, kind: 'POSTCARD_RESTRICTED' },
    });
    expect(restrictedRow.targetId).not.toBe(postcardId);
    expect(restrictedRow.deliverAfter).not.toBeNull();
    expect(restrictedRow.createdAt.toISOString()).toBe(
      restrictedRow.deliverAfter?.toISOString(),
    );

    // 举报人只收到 REPORT_RESOLVED，绝不收到受限通知。
    const receiverNotifications = await server()
      .get('/api/v1/notifications')
      .set('Cookie', receiver.cookie)
      .expect(200);
    const receiverItems = (receiverNotifications.body as { items: NotificationBody[] }).items;
    expect(receiverItems).toHaveLength(1);
    expect(receiverItems[0]?.kind).toBe('REPORT_RESOLVED');
    expect(receiverItems[0]?.target).toEqual({ type: 'REPORT', id: reportId });

    const again = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'RESTRICT_POSTCARD' })
      .expect(409);
    expect((again.body as ApiErrorBody).code).toBe('REPORT_STATE_CONFLICT');
    expect(await prisma.notification.count()).toBe(2);
  });

  it('DISMISS 不改动明信片；举报人只收到一条裁决结果通知', async () => {
    const { receiver, postcardId } = await deliveredPair();
    const moderator = await makeModerator();
    const reportId = await openReport(receiver, postcardId);

    await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'DISMISS' })
      .expect(200);

    const stored = await prisma.postcard.findUniqueOrThrow({ where: { id: postcardId } });
    expect(stored.status).toBe('DELIVERED');
    const notices = await prisma.notification.findMany();
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      userId: receiver.id,
      kind: 'REPORT_RESOLVED',
      targetType: 'REPORT',
      targetId: reportId,
    });

    const detail = await server()
      .get(`/api/v1/postcards/${postcardId}`)
      .set('Cookie', receiver.cookie)
      .expect(200);
    expect((detail.body as PostcardDetailBody).body).toBe(SHORT_BODY);
  });

  it('当事人的 C 端凭据无裁决权（401），动作必须匹配目标类型', async () => {
    const sender = await register('当事寄件人');
    const reporter = await register('收件人二号', DEMO_RECIPIENT_EMAIL);
    const city = await cityAt(2);
    await setCity(sender, city.id);
    await setCity(reporter, city.id);
    const sent = await sendPostcard(sender, reporter);
    await deliver(sent.postcardId);

    // 管理员没有 C 端账号，不可能参与明信片往来；
    // 保留回归意图：当事发件人的 user_token 访问后台裁决接口一律 401。
    const reportId = await openReport(reporter, sent.postcardId);
    const conflict = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', sender.cookie)
      .send({ action: 'RESTRICT_POSTCARD' })
      .expect(401);
    expect((conflict.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    const moderator = await makeModerator();
    const wrongAction = await server()
      .post(`/api/v1/moderation/reports/${reportId}/decision`)
      .set('Cookie', moderator.cookie)
      .send({ action: 'REMOVE_STORY' })
      .expect(422);
    expect((wrongAction.body as ApiErrorBody).details).toContain('action:invalid');

    // 反向：故事举报不接受 RESTRICT_POSTCARD
    const author = await register('故事作者');
    const authorCity = await cityAt(3);
    await setCity(author, authorCity.id);
    const story = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({ cityId: authorCity.id, title: '一次举报类型校验', body: SHORT_BODY, topicTags: ['城市日常'] })
      .expect(201);
    const storyId = (story.body as { id: string }).id;
    await server().post(`/api/v1/stories/${storyId}/submit`).set('Cookie', author.cookie).expect(200);
    const admin = await makeAdmin();
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action: 'APPROVE' })
      .expect(200);

    const reader = await register('故事读者');
    const storyReport = await server()
      .post('/api/v1/safety/reports')
      .set('Cookie', reader.cookie)
      .send({ targetType: 'STORY', targetId: storyId, reason: 'OTHER' })
      .expect(201);
    const storyReportId = (storyReport.body as { id: string }).id;

    const storyWrong = await server()
      .post(`/api/v1/moderation/reports/${storyReportId}/decision`)
      .set('Cookie', admin.cookie)
      .send({ action: 'RESTRICT_POSTCARD' })
      .expect(422);
    expect((storyWrong.body as ApiErrorBody).details).toContain('action:invalid');
  });
});

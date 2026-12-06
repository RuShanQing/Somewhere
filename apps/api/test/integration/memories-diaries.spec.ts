import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryService } from '../../src/modules/memory/memory.service';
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

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

interface DraftBody {
  id: string;
  recipient: { id: string; nickname: string } | null;
  body: string;
  passageId: string | null;
  replyToPostcardId: string | null;
}

interface SendBody {
  postcardId: string;
  status: string;
  sentAt: string;
  deliverAt: string;
}

interface DiarySummaryBody {
  id: string;
  passageId: string;
  topic: string;
  leftCity: CityBody;
  rightCity: CityBody;
  leftSentAt: string;
  rightSentAt: string;
  createdAt: string;
}

interface DiaryPostcardBody {
  id: string;
  senderNickname: string;
  body: string;
  sentAt: string;
  deliveredAt: string | null;
  city: CityBody;
}

interface DiaryDetailBody {
  id: string;
  passageId: string;
  topic: string;
  createdAt: string;
  left: DiaryPostcardBody;
  right: DiaryPostcardBody;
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

describe('MEMORY-02/03 · 双城日记生成、列表与只读双页（真实 PostgreSQL）', () => {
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

  async function createDraft(
    account: Account,
    payload: Record<string, unknown>,
  ): Promise<DraftBody> {
    const response = await server()
      .post('/api/v1/postcards/drafts')
      .set('Cookie', account.cookie)
      .send(payload)
      .expect(201);
    return response.body as DraftBody;
  }

  async function sendDraft(account: Account, draftId: string): Promise<SendBody> {
    const response = await server()
      .post(`/api/v1/postcards/drafts/${draftId}/send`)
      .set('Cookie', account.cookie)
      .set('Idempotency-Key', `diary-${draftId}`)
      .expect(201);
    return response.body as SendBody;
  }

  async function deliver(postcardId: string): Promise<void> {
    const past = new Date(Date.now() - 60_000);
    await prisma.postcard.update({
      where: { id: postcardId },
      data: {
        sentAt: new Date(past.getTime() - 12 * 60 * 60 * 1000),
        deliverAt: past,
      },
    });
    const delivered = await app.get(PostcardDeliveryService).deliverDue();
    expect(delivered).toBeGreaterThanOrEqual(1);
  }

  async function createPassagePair(
    kind: 'ONE_OFF' | 'ONGOING' = 'ONE_OFF',
  ): Promise<{
    a: Account;
    b: Account;
    passageId: string;
    city: CityBody;
  }> {
    const a = await register('甲');
    const b = await register('乙');
    const city = await cityAt(0);
    await setCity(a, city.id);
    await setCity(b, city.id);
    const seeded = await seedPassage(app, {
      topic: '雨夜的东京',
      kind,
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    return { a, b, passageId: seeded.id, city };
  }

  async function sendPassageCard(
    sender: Account,
    passageId: string,
    body: string,
  ): Promise<SendBody> {
    const draft = await createDraft(sender, { body, passageId });
    return sendDraft(sender, draft.id);
  }

  async function sendReply(
    receiver: Account,
    targetId: string,
    body: string,
  ): Promise<SendBody> {
    const draft = await createDraft(receiver, {
      body,
      replyToPostcardId: targetId,
    });
    return sendDraft(receiver, draft.id);
  }

  async function generate(): Promise<number> {
    return app.get(MemoryService).generateDueDiaries();
  }

  async function listDiaries(
    account: Account,
    query = '',
  ): Promise<DiarySummaryBody[]> {
    const response = await server()
      .get(`/api/v1/memories/diaries${query}`)
      .set('Cookie', account.cookie)
      .expect(200);
    return (response.body as { items: DiarySummaryBody[] }).items;
  }

  async function completeExchange(
    a: Account,
    b: Account,
    passageId: string,
  ): Promise<{ originalId: string; replyId: string }> {
    const original = await sendPassageCard(a, passageId, '这是慢慢寄出的原信。');
    await deliver(original.postcardId);
    const reply = await sendReply(b, original.postcardId, '这是慢慢抵达的回信。');
    await deliver(reply.postcardId);
    return { originalId: original.postcardId, replyId: reply.postcardId };
  }

  it('AC-01 两封均送达后生成一页，重复生成不重复', async () => {
    const { a, b, passageId } = await createPassagePair();
    const original = await sendPassageCard(a, passageId, '原信。');
    await deliver(original.postcardId);

    expect(await generate()).toBe(0);
    expect(await listDiaries(a)).toEqual([]);

    const reply = await sendReply(b, original.postcardId, '回信。');
    expect(await generate()).toBe(0);
    expect(await listDiaries(a)).toEqual([]);

    await deliver(reply.postcardId);
    expect(await generate()).toBe(1);
    expect(await generate()).toBe(0);

    const pages = await prisma.diaryPage.findMany();
    expect(pages).toHaveLength(1);
    expect(pages[0]?.passageId).toBe(passageId);
    expect(pages[0]?.postcardLeftId).toBe(original.postcardId);
    expect(pages[0]?.postcardRightId).toBe(reply.postcardId);
  });

  it('AC-02 列表只返回参与者与元数据，不含正文', async () => {
    const { a, b, passageId } = await createPassagePair();
    const outsider = await register('局外');
    await completeExchange(a, b, passageId);
    await generate();

    const items = await listDiaries(a);
    expect(items).toHaveLength(1);
    expect(Object.keys(items[0]!).sort()).toEqual([
      'createdAt',
      'id',
      'leftCity',
      'leftSentAt',
      'passageId',
      'rightCity',
      'rightSentAt',
      'topic',
    ]);
    expect(items[0]?.topic).toBe('雨夜的东京');
    expect(items[0]?.leftCity.id).toBe(items[0]?.rightCity.id);

    const text = JSON.stringify(items);
    expect(text).not.toContain('这是慢慢寄出的原信。');
    expect(text).not.toContain('这是慢慢抵达的回信。');
    expect(text).not.toContain('@example.test');
    expect(text).not.toMatch(/userId|ownerId|centroidLat|centroidLon/);

    expect(await listDiaries(b)).toHaveLength(1);
    expect(await listDiaries(outsider)).toEqual([]);

    // 管理台凭据访问 C 端日记列表一律 401
    const { cookie: adminCookie } = await seedAdminSession(app);
    const adminList = await server()
      .get('/api/v1/memories/diaries')
      .set('Cookie', adminCookie)
      .expect(401);
    expect((adminList.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');
  });

  it('AC-03 只有双方可读详情，第三人与非法 ID 统一 404，管理台凭据 401', async () => {
    const { a, b, passageId } = await createPassagePair();
    const outsider = await register('局外');
    await completeExchange(a, b, passageId);
    await generate();
    const pageId = (await listDiaries(a))[0]?.id;
    expect(pageId).toBeTruthy();

    const forA = await server()
      .get(`/api/v1/memories/diaries/${pageId}`)
      .set('Cookie', a.cookie)
      .expect(200);
    const detailA = forA.body as DiaryDetailBody;
    expect(detailA.left.body).toBe('这是慢慢寄出的原信。');
    expect(detailA.right.body).toBe('这是慢慢抵达的回信。');
    expect(Object.keys(detailA).sort()).toEqual([
      'createdAt',
      'id',
      'left',
      'passageId',
      'right',
      'topic',
    ]);
    expect(Object.keys(detailA.left).sort()).toEqual([
      'body',
      'city',
      'deliveredAt',
      'id',
      'senderNickname',
      'sentAt',
    ]);
    expect(JSON.stringify(detailA)).not.toMatch(/userId|ownerId|email|centroidLat/);

    await server()
      .get(`/api/v1/memories/diaries/${pageId}`)
      .set('Cookie', b.cookie)
      .expect(200);

    const outsiderResponse = await server()
      .get(`/api/v1/memories/diaries/${pageId}`)
      .set('Cookie', outsider.cookie)
      .expect(404);
    expect((outsiderResponse.body as ApiErrorBody).code).toBe('RESOURCE_NOT_ACCESSIBLE');

    // 管理台凭据访问 C 端日记详情一律 401
    const { cookie: adminCookie } = await seedAdminSession(app);
    const adminDetail = await server()
      .get(`/api/v1/memories/diaries/${pageId}`)
      .set('Cookie', adminCookie)
      .expect(401);
    expect((adminDetail.body as ApiErrorBody).code).toBe('AUTH_REQUIRED');

    await server()
      .get(`/api/v1/memories/diaries/${randomUUID()}`)
      .set('Cookie', a.cookie)
      .expect(404);
    await server()
      .get('/api/v1/memories/diaries/not-a-uuid')
      .set('Cookie', a.cookie)
      .expect(404);
    await server().get('/api/v1/memories/diaries').expect(401);
  });

  it('AC-04 受限页面隐藏；停泊、完成与归档不删除历史', async () => {
    const { a, b, passageId } = await createPassagePair();
    const original = await sendPassageCard(a, passageId, '这是慢慢寄出的原信。');
    await deliver(original.postcardId);
    const reply = await sendReply(b, original.postcardId, '这是慢慢抵达的回信。');

    // 回信已寄出但尚未送达时停泊；完成判定不依赖 consent_state。
    await server()
      .post(`/api/v1/passages/${passageId}/pause`)
      .set('Cookie', a.cookie)
      .expect(200);

    await deliver(reply.postcardId);
    await generate();

    const passage = await server()
      .get(`/api/v1/passages/${passageId}`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect((passage.body as { progressStatus: string }).progressStatus).toBe('COMPLETED');
    expect((passage.body as { me: { consentState: string } }).me.consentState).toBe('PAUSED');

    const pageId = (await listDiaries(a))[0]?.id;
    expect(pageId).toBeTruthy();
    expect(await listDiaries(a)).toHaveLength(1);
    await server()
      .get(`/api/v1/memories/diaries/${pageId}`)
      .set('Cookie', a.cookie)
      .expect(200);

    await server()
      .post(`/api/v1/passages/${passageId}/archive`)
      .set('Cookie', a.cookie)
      .expect(200);

    expect(await listDiaries(a)).toHaveLength(1);
    await server()
      .get(`/api/v1/memories/diaries/${pageId}`)
      .set('Cookie', a.cookie)
      .expect(200);

    await prisma.postcard.update({
      where: { id: reply.postcardId },
      data: { status: 'RESTRICTED' },
    });
    expect(await listDiaries(a)).toEqual([]);
    await server()
      .get(`/api/v1/memories/diaries/${pageId}`)
      .set('Cookie', a.cookie)
      .expect(404);
  });

  it('AC-05 数据库拒绝自指与重复页面', async () => {
    const { a, b, passageId } = await createPassagePair();
    const exchange = await completeExchange(a, b, passageId);
    await generate();

    await expect(
      prisma.diaryPage.create({
        data: {
          passageId,
          postcardLeftId: exchange.originalId,
          postcardRightId: exchange.originalId,
        },
      }),
    ).rejects.toBeTruthy();

    await expect(
      prisma.diaryPage.create({
        data: {
          passageId,
          postcardLeftId: exchange.originalId,
          postcardRightId: exchange.replyId,
        },
      }),
    ).rejects.toBeTruthy();
  });

  it('AC-02 分页与同共途多页', async () => {
    const { a, b, passageId } = await createPassagePair('ONGOING');
    await completeExchange(a, b, passageId);
    await generate();

    const secondOriginal = await sendPassageCard(a, passageId, '第二轮原信。');
    await deliver(secondOriginal.postcardId);
    const secondReply = await sendReply(b, secondOriginal.postcardId, '第二轮回信。');
    await deliver(secondReply.postcardId);
    expect(await generate()).toBe(1);

    const all = await listDiaries(a);
    expect(all).toHaveLength(2);
    expect(new Set(all.map((item) => item.id)).size).toBe(2);

    const firstPage = await listDiaries(a, '?limit=1&offset=0');
    const secondPage = await listDiaries(a, '?limit=1&offset=1');
    expect(firstPage).toHaveLength(1);
    expect(secondPage).toHaveLength(1);
    expect(firstPage[0]?.id).not.toBe(secondPage[0]?.id);

    await server()
      .get('/api/v1/memories/diaries?limit=0')
      .set('Cookie', a.cookie)
      .expect(422);
    await server()
      .get('/api/v1/memories/diaries?limit=51')
      .set('Cookie', a.cookie)
      .expect(422);
  });

  it('PASS3-02 错身未引用双向已送达信按时间兜底配成双城日记，RESTRICTED 拒绝读取且约束防重', async () => {
    const { a, b, passageId } = await createPassagePair('ONGOING');

    // A 与 B 各自独立寄出未引用明信片（先 A 后 B），模拟错身互寄
    const cardA = await sendPassageCard(a, passageId, '甲先寄出的错身信。');
    const cardB = await sendPassageCard(b, passageId, '乙随后寄出的错身信。');
    await deliver(cardA.postcardId);
    expect(await generate()).toBe(0);

    await deliver(cardB.postcardId);
    expect(await generate()).toBe(1);
    expect(await generate()).toBe(0);

    const pages = await prisma.diaryPage.findMany({ where: { passageId } });
    expect(pages).toHaveLength(1);
    expect(pages[0]?.postcardLeftId).toBe(cardA.postcardId);
    expect(pages[0]?.postcardRightId).toBe(cardB.postcardId);

    // 双方均可通过列表与详情读取错身日记页
    const listA = await listDiaries(a);
    expect(listA).toHaveLength(1);
    const detailB = await server()
      .get(`/api/v1/memories/diaries/${listA[0]!.id}`)
      .set('Cookie', b.cookie)
      .expect(200);
    expect((detailB.body as DiaryDetailBody).left.body).toBe('甲先寄出的错身信。');
    expect((detailB.body as DiaryDetailBody).right.body).toBe('乙随后寄出的错身信。');

    // 单方额外再寄出两封未引用信，不会自配；另一方未引用信到达后按时间序配成第二页
    const cardA2 = await sendPassageCard(a, passageId, '甲第二轮第一封。');
    const cardA3 = await sendPassageCard(a, passageId, '甲第二轮第二封。');
    await deliver(cardA2.postcardId);
    await deliver(cardA3.postcardId);
    expect(await generate()).toBe(0);

    const cardB2 = await sendPassageCard(b, passageId, '乙第二轮来信。');
    await deliver(cardB2.postcardId);
    expect(await generate()).toBe(1);
    expect(await listDiaries(a)).toHaveLength(2);

    // 任一封转为 RESTRICTED 后立即不可读
    await prisma.postcard.update({
      where: { id: cardA.postcardId },
      data: { status: 'RESTRICTED' },
    });
    expect(await listDiaries(a)).toHaveLength(1);
    await server()
      .get(`/api/v1/memories/diaries/${listA[0]!.id}`)
      .set('Cookie', a.cookie)
      .expect(404);

    // 数据库 UNIQUE(postcard_left_id) / UNIQUE(postcard_right_id) 阻止重复充当左页或右页
    await expect(
      prisma.diaryPage.create({
        data: {
          passageId,
          postcardLeftId: cardA.postcardId,
          postcardRightId: cardA3.postcardId,
        },
      }),
    ).rejects.toBeTruthy();
    await expect(
      prisma.diaryPage.create({
        data: {
          passageId,
          postcardLeftId: cardA3.postcardId,
          postcardRightId: cardB.postcardId,
        },
      }),
    ).rejects.toBeTruthy();
  });

  it('PASS3-02 显式回信优先配对且保留回合链 P1<-P2 与 P2<-P3 共享能力', async () => {
    const { a, b, passageId } = await createPassagePair('ONGOING');
    const p1 = await sendPassageCard(a, passageId, '第一封 P1。');
    await deliver(p1.postcardId);
    const p2 = await sendReply(b, p1.postcardId, '回信 P2。');
    await deliver(p2.postcardId);
    expect(await generate()).toBe(1);

    // P3 回复 P2：P2 既是上一页右页，也是本页左页
    const p3 = await sendReply(a, p2.postcardId, '再回 P3。');
    await deliver(p3.postcardId);
    expect(await generate()).toBe(1);

    // 若之后 B 寄一封未引用 P4，P1 已在 diary_pages 中，不能被错身兜底再拿去与 P4 配对
    const p4 = await sendPassageCard(b, passageId, '新的未引用信 P4。');
    await deliver(p4.postcardId);
    expect(await generate()).toBe(0);
    expect(await listDiaries(a)).toHaveLength(2);
  });
});

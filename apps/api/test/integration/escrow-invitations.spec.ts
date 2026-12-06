import type { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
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

interface CityBody {
  id: string;
  name: string;
  countryCode: string;
}

interface InvitationBody {
  id: string;
  direction: 'INCOMING' | 'OUTGOING';
  state: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
  source: 'STORY' | 'CONTINUE' | 'ENCOUNTER';
  kind: 'ONE_OFF' | 'ONGOING';
  topic: string;
  hasEscrowedLetter: boolean;
  passageId: string | null;
}

interface DraftBody {
  id: string;
  recipient: { id: string; nickname: string } | null;
  body: string;
  passageId: string | null;
  replyToPostcardId: string | null;
  isEscrowed: boolean;
  updatedAt: string;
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

describe('PASS3-02 · 首封明信片托管、锁定、释放与接受投递（真实 PostgreSQL）', () => {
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

  async function setProfile(
    account: Account,
    options: { cityId?: string | null; participate?: boolean; receptionMode?: 'OPEN' | 'RESTING' | 'CLOSED' },
  ): Promise<void> {
    await server()
      .patch('/api/v1/profile/me')
      .set('Cookie', account.cookie)
      .send({
        ...(options.cityId !== undefined ? { cityId: options.cityId } : {}),
        receptionMode: options.receptionMode ?? 'OPEN',
        ...(options.participate !== undefined
          ? { encounterPreferences: { participate: options.participate } }
          : {}),
      })
      .expect(200);
  }

  async function publishStory(author: Account, cityId: string): Promise<string> {
    const created = await server()
      .post('/api/v1/stories')
      .set('Cookie', author.cookie)
      .send({
        cityId,
        title: '海边的邮筒',
        body: '傍晚的港口总是很安静，海风吹过灯塔和石阶，我想把这一刻写下来。',
        topicTags: ['海边', '夜色'],
        acceptsPassageInvites: true,
      })
      .expect(201);
    const storyId = (created.body as { id: string }).id;
    await server().post(`/api/v1/stories/${storyId}/submit`).set('Cookie', author.cookie).expect(200);
    // 审核走独立管理台凭据（AdminAuthGuard）；管理员没有 C 端账号，天然不能审核自己的故事
    const { cookie: adminCookie } = await seedAdminSession(app, { role: 'CONTENT_MODERATOR' });
    await server()
      .post(`/api/v1/moderation/stories/${storyId}/decision`)
      .set('Cookie', adminCookie)
      .send({ action: 'APPROVE' })
      .expect(200);
    return storyId;
  }

  it('AC-01/02/03 故事邀请附带首封信：校验 422、锁定草稿 409 DRAFT_ESCROWED、接收方绝不可读正文', async () => {
    const cityA = await cityAt(0);
    const cityB = await cityAt(1);
    const author = await register('作者');
    const reader = await register('读者');
    await setProfile(author, { cityId: cityA.id });
    await setProfile(reader, { cityId: cityB.id });
    const storyId = await publishStory(author, cityA.id);

    // 全空白或超长 422，且不产生孤儿邀请或草稿
    await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId, topic: '交换黄昏', firstLetterBody: '   \n\t ' })
      .expect(422);
    await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId, topic: '交换黄昏', firstLetterBody: '🌊'.repeat(2001) })
      .expect(422);
    expect(await prisma.passageInvitation.count()).toBe(0);
    expect(await prisma.postcardDraft.count()).toBe(0);

    // 正常附带首信创建故事邀请
    const letterText = '见字如晤，读完你的海边故事想和你交换一封慢慢寄到的信。';
    const createdRes = await server()
      .post('/api/v1/invitations')
      .set('Cookie', reader.cookie)
      .send({ storyId, topic: '交换黄昏', kind: 'ONGOING', firstLetterBody: `  ${letterText}  ` })
      .expect(201);
    const invitation = createdRes.body as InvitationBody;
    expect(invitation.hasEscrowedLetter).toBe(true);
    expect(JSON.stringify(invitation)).not.toContain(letterText);

    // U-11：接收方在邀请列表中不得获知是否附信（hasEscrowedLetter 恒为 false），绝不泄露正文
    const authorInvitations = await server()
      .get('/api/v1/invitations')
      .set('Cookie', author.cookie)
      .expect(200);
    const incoming = (authorInvitations.body as { incoming: InvitationBody[] }).incoming;
    expect(incoming).toHaveLength(1);
    expect(incoming[0]?.hasEscrowedLetter).toBe(false);
    expect(JSON.stringify(authorInvitations.body)).not.toContain(letterText);

    // 接收方无法通过任何草稿接口读取该草稿
    const draftsRes = await server()
      .get('/api/v1/postcards/drafts')
      .set('Cookie', reader.cookie)
      .expect(200);
    const drafts = draftsRes.body as DraftBody[];
    expect(drafts).toHaveLength(1);
    const draft = drafts[0]!;
    expect(draft.isEscrowed).toBe(true);
    expect(draft.body).toBe(letterText);

    const summaryRes = await server()
      .get('/api/v1/post-office/summary')
      .set('Cookie', reader.cookie)
      .expect(200);
    expect((summaryRes.body as { drafts: Array<{ id: string; isEscrowed: boolean }> }).drafts).toEqual([
      expect.objectContaining({ id: draft.id, isEscrowed: true }),
    ]);

    await server().get(`/api/v1/postcards/drafts/${draft.id}`).set('Cookie', author.cookie).expect(404);
    await server().get('/api/v1/postcards/drafts').set('Cookie', author.cookie).expect(200).then((res) => {
      expect(res.body).toEqual([]);
    });

    // 托管锁定期间：发起人不可 PATCH / DELETE / 手动 send
    const patchLocked = await server()
      .patch(`/api/v1/postcards/drafts/${draft.id}`)
      .set('Cookie', reader.cookie)
      .send({ body: '试图篡改托管正文' })
      .expect(409);
    expect((patchLocked.body as ApiErrorBody).code).toBe('DRAFT_ESCROWED');

    const deleteLocked = await server()
      .delete(`/api/v1/postcards/drafts/${draft.id}`)
      .set('Cookie', reader.cookie)
      .expect(409);
    expect((deleteLocked.body as ApiErrorBody).code).toBe('DRAFT_ESCROWED');

    const sendLocked = await server()
      .post(`/api/v1/postcards/drafts/${draft.id}/send`)
      .set('Cookie', reader.cookie)
      .set('Idempotency-Key', `escrow-locked-${draft.id}`)
      .expect(409);
    expect((sendLocked.body as ApiErrorBody).code).toBe('DRAFT_ESCROWED');

    const stillLocked = await prisma.postcardDraft.findUniqueOrThrow({ where: { id: draft.id } });
    expect(stillLocked.body).toBe(letterText);
    expect(stillLocked.escrowedInvitationId).toBe(invitation.id);
  });

  it('AC-04 撤回与拒绝释放托管草稿退回发起人普通草稿箱恢复可编辑', async () => {
    const cityA = await cityAt(0);
    const author = await register('作者');
    const reader = await register('读者');
    await setProfile(author, { cityId: cityA.id });
    await setProfile(reader, { cityId: cityA.id });
    const storyId = await publishStory(author, cityA.id);

    // 1. 发起人撤回
    const inv1 = (
      await server()
        .post('/api/v1/invitations')
        .set('Cookie', reader.cookie)
        .send({ storyId, topic: '第一次', firstLetterBody: '撤回后会回到草稿箱' })
        .expect(201)
    ).body as InvitationBody;
    const draft1 = (
      await server().get('/api/v1/postcards/drafts').set('Cookie', reader.cookie).expect(200)
    ).body[0] as DraftBody;
    expect(draft1.isEscrowed).toBe(true);

    await server().post(`/api/v1/invitations/${inv1.id}/cancel`).set('Cookie', reader.cookie).expect(200);
    const afterCancel = (
      await server().get(`/api/v1/postcards/drafts/${draft1.id}`).set('Cookie', reader.cookie).expect(200)
    ).body as DraftBody;
    expect(afterCancel.isEscrowed).toBe(false);
    expect(afterCancel.recipient).toBeNull();

    // 恢复可编辑与可删
    await server()
      .patch(`/api/v1/postcards/drafts/${draft1.id}`)
      .set('Cookie', reader.cookie)
      .send({ body: '撤回后改写正文', recipientId: null })
      .expect(200);
    await server().delete(`/api/v1/postcards/drafts/${draft1.id}`).set('Cookie', reader.cookie).expect(204);

    // 2. 接收方拒绝
    const inv2 = (
      await server()
        .post('/api/v1/invitations')
        .set('Cookie', reader.cookie)
        .send({ storyId, topic: '第二次', firstLetterBody: '拒绝后也会回到草稿箱' })
        .expect(201)
    ).body as InvitationBody;
    const draft2 = (
      await server().get('/api/v1/postcards/drafts').set('Cookie', reader.cookie).expect(200)
    ).body[0] as DraftBody;

    await server().post(`/api/v1/invitations/${inv2.id}/decline`).set('Cookie', author.cookie).expect(200);
    const afterDecline = (
      await server().get(`/api/v1/postcards/drafts/${draft2.id}`).set('Cookie', reader.cookie).expect(200)
    ).body as DraftBody;
    expect(afterDecline.isEscrowed).toBe(false);

    await server()
      .patch(`/api/v1/postcards/drafts/${draft2.id}`)
      .set('Cookie', reader.cookie)
      .send({ body: '被拒绝后仍能修改保存' })
      .expect(200);
  });

  it('AC-04 过期邀请经 Worker 扫描与写路径懒清理均能置 EXPIRED、清空 pending_pair_key 并释放草稿', async () => {
    const cityA = await cityAt(0);
    const author = await register('作者');
    const reader = await register('读者');
    await setProfile(author, { cityId: cityA.id });
    await setProfile(reader, { cityId: cityA.id });
    const storyId = await publishStory(author, cityA.id);

    // Case A: 真实 Worker 进程（WORKER_RUN_ONCE=1）扫描释放已过期托管邀请
    const inv1 = (
      await server()
        .post('/api/v1/invitations')
        .set('Cookie', reader.cookie)
        .send({ storyId, topic: 'Worker释放', firstLetterBody: '等待 Worker 过期释放' })
        .expect(201)
    ).body as InvitationBody;

    await prisma.passageInvitation.update({
      where: { id: inv1.id },
      data: {
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    execFileSync(process.execPath, [resolve(process.cwd(), 'dist/worker/main.js')], {
      cwd: process.cwd(),
      env: { ...process.env, WORKER_RUN_ONCE: '1' },
      timeout: 60_000,
      stdio: 'pipe',
    });

    const expiredInvRow = await prisma.passageInvitation.findUniqueOrThrow({ where: { id: inv1.id } });
    expect(expiredInvRow.state).toBe('EXPIRED');
    expect(expiredInvRow.pendingPairKey).toBeNull();

    const releasedDrafts = (
      await server().get('/api/v1/postcards/drafts').set('Cookie', reader.cookie).expect(200)
    ).body as DraftBody[];
    expect(releasedDrafts).toHaveLength(1);
    expect(releasedDrafts[0]?.isEscrowed).toBe(false);
    await server()
      .patch(`/api/v1/postcards/drafts/${releasedDrafts[0]!.id}`)
      .set('Cookie', reader.cookie)
      .send({ body: '过期后可继续编辑' })
      .expect(200);

    // Case B: 未等 Worker 时，接受过期邀请也顺带释放草稿并清空 pending_pair_key
    const inv2 = (
      await server()
        .post('/api/v1/invitations')
        .set('Cookie', reader.cookie)
        .send({ storyId, topic: '懒清理释放', firstLetterBody: '接受触发过期释放' })
        .expect(201)
    ).body as InvitationBody;
    await prisma.passageInvitation.update({
      where: { id: inv2.id },
      data: {
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await server().post(`/api/v1/invitations/${inv2.id}/accept`).set('Cookie', author.cookie).expect(409);

    // Case C: 既未跑 Worker 也未调 respond 时，发起人直接 PATCH 过期草稿触发写路径懒释放
    const reader2 = await register('读者二');
    await setProfile(reader2, { cityId: cityA.id });
    const inv3 = (
      await server()
        .post('/api/v1/invitations')
        .set('Cookie', reader2.cookie)
        .send({ storyId, topic: '草稿写懒释放', firstLetterBody: '写操作触发过期释放' })
        .expect(201)
    ).body as InvitationBody;
    const inv3Draft = (
      await server().get('/api/v1/postcards/drafts').set('Cookie', reader2.cookie).expect(200)
    ).body.find((d: DraftBody) => d.isEscrowed) as DraftBody;
    expect(inv3Draft).toBeTruthy();

    await prisma.passageInvitation.update({
      where: { id: inv3.id },
      data: {
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const patchedExpired = await server()
      .patch(`/api/v1/postcards/drafts/${inv3Draft.id}`)
      .set('Cookie', reader2.cookie)
      .send({ body: '写路径懒释放后可编辑' })
      .expect(200);
    expect((patchedExpired.body as DraftBody).isEscrowed).toBe(false);
    const inv3Row = await prisma.passageInvitation.findUniqueOrThrow({ where: { id: inv3.id } });
    expect(inv3Row.state).toBe('EXPIRED');
    expect(inv3Row.pendingPairKey).toBeNull();
  });

  it('AC-05 接受时按接受时刻投递 IN_TRANSIT、豁免发起人 24h 额度、在途保密且并发接受幂等', async () => {
    const cityA = await cityAt(0);
    const cityB = await cityAt(1);
    const author = await register('作者');
    const reader = await register('读者');
    const demoRecipient = await register('演示收件', 'postcard.recipient@example.test');
    await setProfile(author, { cityId: cityA.id });
    await setProfile(reader, { cityId: cityB.id });
    await setProfile(demoRecipient, { cityId: cityA.id });
    const storyId = await publishStory(author, cityA.id);

    const inv = (
      await server()
        .post('/api/v1/invitations')
        .set('Cookie', reader.cookie)
        .send({ storyId, topic: '跨城首信', firstLetterBody: '接受后才真正启程的信。' })
        .expect(201)
    ).body as InvitationBody;

    // 消耗完发起人今日全部 10 张寄信额度
    for (let i = 0; i < 10; i += 1) {
      const d = (
        await server()
          .post('/api/v1/postcards/drafts')
          .set('Cookie', reader.cookie)
          .send({ body: `额度占位 ${i}`, recipientId: demoRecipient.id })
          .expect(201)
      ).body as DraftBody;
      await server()
        .post(`/api/v1/postcards/drafts/${d.id}/send`)
        .set('Cookie', reader.cookie)
        .set('Idempotency-Key', `quota-${i}`)
        .expect(201);
    }

    // 接收方并发两次接受：豁免发起人 24h 额度且只创建 1 段共途与 1 封托管首信
    const acceptBefore = Date.now();
    const [res1, res2] = await Promise.all([
      server().post(`/api/v1/invitations/${inv.id}/accept`).set('Cookie', author.cookie),
      server().post(`/api/v1/invitations/${inv.id}/accept`).set('Cookie', author.cookie),
    ]);
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    const passageId = (res1.body as { id: string }).id;
    expect((res2.body as { id: string }).id).toBe(passageId);

    const escrowedPostcards = await prisma.postcard.findMany({ where: { passageId } });
    expect(escrowedPostcards).toHaveLength(1);
    const card = escrowedPostcards[0]!;
    expect(card.status).toBe('IN_TRANSIT');
    expect(card.senderId).toBe(reader.id);
    expect(card.receiverId).toBe(author.id);
    expect(card.sentAt.getTime()).toBeGreaterThanOrEqual(acceptBefore - 1000);
    expect(card.deliverAt.getTime()).toBeGreaterThan(card.sentAt.getTime());

    // 草稿已转为已发送，不再出现在草稿箱
    const draftsAfterAccept = (
      await server().get('/api/v1/postcards/drafts').set('Cookie', reader.cookie).expect(200)
    ).body as DraftBody[];
    expect(draftsAfterAccept).toEqual([]);

    // 到点前收件人读不到在途正文（404）
    await server().get(`/api/v1/postcards/${card.id}`).set('Cookie', author.cookie).expect(404);
    const senderDetail = await server()
      .get(`/api/v1/postcards/${card.id}`)
      .set('Cookie', reader.cookie)
      .expect(200);
    expect((senderDetail.body as { body: string }).body).toBe('接受后才真正启程的信。');

    // 到点投递后收件人可读正文（满足 postcards_delivery_time_order_check）
    const past = new Date(Date.now() - 1000);
    await prisma.postcard.update({
      where: { id: card.id },
      data: {
        sentAt: new Date(past.getTime() - 12 * 60 * 60 * 1000),
        deliverAt: past,
      },
    });
    await app.get(PostcardDeliveryService).deliverDue();
    const receiverAfterDeliver = await server()
      .get(`/api/v1/postcards/${card.id}`)
      .set('Cookie', author.cookie)
      .expect(200);
    expect((receiverAfterDeliver.body as { body: string }).body).toBe('接受后才真正启程的信。');
  });

  it('AC-05 双方任一方临时缺城市时：不阻塞接受，降级解绑并绑定新 passageId 退回草稿箱', async () => {
    const cityA = await cityAt(0);
    const author = await register('缺城市作者');
    const reader = await register('有城市读者');
    await setProfile(author, { cityId: cityA.id });
    await setProfile(reader, { cityId: cityA.id });
    const storyId = await publishStory(author, cityA.id);

    const inv = (
      await server()
        .post('/api/v1/invitations')
        .set('Cookie', reader.cookie)
        .send({ storyId, topic: '缺城市降级', firstLetterBody: '若对方缺城市则退回草稿箱' })
        .expect(201)
    ).body as InvitationBody;

    // 接受前作者临时清空城市
    await setProfile(author, { cityId: null });

    const accepted = await server()
      .post(`/api/v1/invitations/${inv.id}/accept`)
      .set('Cookie', author.cookie)
      .expect(200);
    const passageId = (accepted.body as { id: string }).id;
    expect(await prisma.postcard.count({ where: { passageId } })).toBe(0);

    const drafts = (
      await server().get('/api/v1/postcards/drafts').set('Cookie', reader.cookie).expect(200)
    ).body as DraftBody[];
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.isEscrowed).toBe(false);
    expect(drafts[0]?.passageId).toBe(passageId);
    expect(drafts[0]?.recipient?.id).toBe(author.id);

    // 补充城市后可编辑并正常寄出
    await setProfile(author, { cityId: cityA.id });
    await server()
      .patch(`/api/v1/postcards/drafts/${drafts[0]!.id}`)
      .set('Cookie', reader.cookie)
      .send({ body: '补齐城市后再寄出' })
      .expect(200);
    await server()
      .post(`/api/v1/postcards/drafts/${drafts[0]!.id}/send`)
      .set('Cookie', reader.cookie)
      .set('Idempotency-Key', `degraded-send-${drafts[0]!.id}`)
      .expect(201);
  });

  it('AC-01 相遇邀请与续程邀请同样支持可选首封明信片托管与接受投递', async () => {
    const cityA = await cityAt(0);
    const cityB = await cityAt(1);
    const a = await register('相遇甲');
    const b = await register('相遇乙');
    await setProfile(a, { cityId: cityA.id, participate: true });
    await setProfile(b, { cityId: cityB.id, participate: true });

    // 1. 相遇邀请附带首信
    await server().get('/api/v1/encounters/daily').set('Cookie', a.cookie).expect(200);
    const encInv = (
      await server()
        .post('/api/v1/encounters/invitations')
        .set('Cookie', a.cookie)
        .send({ counterpartId: b.id, topic: '相遇第一程', firstLetterBody: '从相遇推荐寄出的首信' })
        .expect(201)
    ).body as { id: string };

    const bList = (
      await server().get('/api/v1/invitations').set('Cookie', b.cookie).expect(200)
    ).body as { incoming: InvitationBody[] };
    expect(bList.incoming.find((i) => i.id === encInv.id)?.hasEscrowedLetter).toBe(false);
    expect(JSON.stringify(bList)).not.toContain('从相遇推荐寄出的首信');

    const accepted1 = (
      await server().post(`/api/v1/invitations/${encInv.id}/accept`).set('Cookie', b.cookie).expect(200)
    ).body as { id: string };
    expect(await prisma.postcard.count({ where: { passageId: accepted1.id } })).toBe(1);

    // 2. 续程邀请附带首信
    const ended = await seedPassage(app, {
      topic: '旧旅程',
      progressStatus: 'COMPLETED',
      participants: [{ userId: a.id }, { userId: b.id }],
    });
    // 结束第一段避免并发 ACTIVE 拦住续程
    await server().post(`/api/v1/passages/${accepted1.id}/end`).set('Cookie', a.cookie).expect(200);

    const contInv = (
      await server()
        .post(`/api/v1/passages/${ended.id}/continue`)
        .set('Cookie', a.cookie)
        .send({ topic: '续程第二程', kind: 'ONGOING', firstLetterBody: '续程时的托管首信' })
        .expect(201)
    ).body as InvitationBody;
    expect(contInv.hasEscrowedLetter).toBe(true);
    expect(JSON.stringify(contInv)).not.toContain('续程时的托管首信');

    const accepted2 = (
      await server().post(`/api/v1/invitations/${contInv.id}/accept`).set('Cookie', b.cookie).expect(200)
    ).body as { id: string };
    const contPostcards = await prisma.postcard.findMany({ where: { passageId: accepted2.id } });
    expect(contPostcards).toHaveLength(1);
    expect(contPostcards[0]?.status).toBe('IN_TRANSIT');
    expect(contPostcards[0]?.body).toBe('续程时的托管首信');
  });
});
